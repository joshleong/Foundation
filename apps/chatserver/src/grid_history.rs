//! The short socket log is disposable. A Grid's timeline is a base and ordered
//! Yjs changes in the same transaction as each write, scoped to its epoch.
//! No endpoint accepts a timeline event, a speaker or a recording.

use super::*;
use crate::error::Error;
use axum::response::IntoResponse;
use base64::engine::general_purpose::STANDARD;
use sqlx::{Postgres, Transaction};
use std::{
    collections::{BTreeMap, HashSet},
    sync::{Arc, Mutex},
};
use yrs::{
    DeepObservable, Snapshot,
    types::{EntryChange, Event, PathSegment},
};

type Tx<'t> = Transaction<'t, Postgres>;
const CHECKPOINT: i64 = 256;
const MAX_REPLAY: usize = 4 * 1024 * 1024;
const MAX_MARKS: usize = 64;

#[derive(Default)]
struct Observed {
    marks: BTreeMap<(String, String), Value>,
    updates: Vec<Vec<u8>>,
}

fn field<'a>(v: &'a Out, k: &str) -> Option<&'a str> {
    let Out::Any(Any::Map(m)) = v else { return None };
    let Some(Any::String(s)) = m.get(k) else { return None };
    Some(s)
}

fn mark(m: &mut Observed, map: &str, id: &str, change: Option<&EntryChange>) {
    if id.len() > 128 || id.contains('\0') || m.marks.len() >= MAX_MARKS {
        return;
    }
    let (prev, next) = match change {
        Some(EntryChange::Inserted(n)) => (None, Some(n)),
        Some(EntryChange::Removed(p)) => (Some(p), None),
        Some(EntryChange::Updated(p, n)) => (Some(p), Some(n)),
        None => (None, None),
    };
    let subject = match map {
        "sections" => "section",
        "links" => "wire",
        _ => "card",
    };
    let key = (subject.to_owned(), id.to_owned());
    if map == "cells" || map == "noteText" {
        m.marks
            .entry(key)
            .or_insert_with(|| json!({"object":id,"kind":"card.edit","text":"Edited a card"}));
        return;
    }
    let op = match (prev, next) {
        (None, _) => "add",
        (_, None) => "remove",
        (Some(a), Some(b)) if field(a, "name") != field(b, "name") => "rename",
        (Some(a), Some(b)) if field(a, "sectionId") != field(b, "sectionId") => "move",
        _ => "edit",
    };
    let verb = match op {
        "add" => "Added",
        "remove" => "Removed",
        "rename" => "Renamed",
        "move" => "Moved",
        _ => "Edited",
    };
    let item = next.or(prev);
    let name: String = item
        .and_then(|v| field(v, "name"))
        .unwrap_or(subject)
        .chars()
        .filter(|c| !c.is_control())
        .take(100)
        .collect();
    let section = if map == "sections" {
        Some(id)
    } else {
        item.and_then(|v| field(v, "sectionId"))
            .filter(|s| s.len() <= 128 && !s.contains('\0'))
    };
    let mut event = json!({"object":id,"kind":format!("{subject}.{op}"),"section":section,"text":format!("{verb} {name}")});
    if subject == "card" {
        let kind = item
            .and_then(|v| field(v, "panel").or_else(|| field(v, "kind")))
            .filter(|s| s.len() <= 64 && !s.contains('\0'));
        event["data"] = json!({"card":kind,"name":name});
    }
    m.marks.insert(key, event);
}

fn observe(doc: &Doc, live: bool) -> Result<Arc<Mutex<Observed>>> {
    let observed = Arc::new(Mutex::new(Observed::default()));
    if live {
        let o = observed.clone();
        doc.observe_update_v1("grid-history", move |_, e| {
            o.lock().unwrap().updates.push(e.update.clone());
        })
        .map_err(|_| Error::Other("Cannot observe Grid changes".into()))?;
    }
    for map in ["sections", "objects", "links", "noteText", "cells"] {
        let o = observed.clone();
        doc.get_or_insert_map(map).observe_deep("grid-history", move |tx, events| {
            let mut state = o.lock().unwrap();
            for event in events.iter() {
                if let Some(PathSegment::Key(id)) = event.path().front() {
                    mark(&mut state, map, id, None);
                } else if let Event::Map(e) = event {
                    for (id, change) in e.keys(tx) {
                        mark(&mut state, map, id, Some(change));
                    }
                }
            }
        });
    }
    Ok(observed)
}

impl Observed {
    fn finish(&mut self, doc: &Doc) -> Value {
        let txn = doc.transact();
        let objects = txn.get_map("objects");
        let mut marks: Vec<Value> = std::mem::take(&mut self.marks).into_values().collect();
        for event in &mut marks {
            if event.get("section").is_none() {
                if let Some(obj) = objects.as_ref().and_then(|m| m.get(&txn, event["object"].as_str()?)) {
                    event["section"] = json!(field(&obj, "sectionId").filter(|s| s.len() <= 128 && !s.contains('\0')));
                }
            }
        }
        if marks.is_empty() {
            marks.push(json!({"kind":"grid.edit","text":"Updated the Grid","section":null}));
        }
        Value::Array(marks)
    }
}

struct Step {
    at: i64,
    data: Vec<u8>,
    marks: Value,
    checkpoint: Option<Vec<u8>>,
}

pub(super) struct History {
    at: i64,
    base: Vec<u8>,
    steps: Vec<Step>,
}

pub(super) struct Capture {
    epoch: String,
    previous: (i64, i64),
    baseline: Option<Vec<u8>>,
    before: Snapshot,
    observed: Arc<Mutex<Observed>>,
}

impl Capture {
    // All callers already hold the Grid row lock. Only a Grid with no prior
    // history needs a baseline, and no read or duplicate handshake writes it.
    pub(super) async fn begin(tx: &mut Tx<'_>, board: &str, doc: &Doc) -> Result<Self> {
        let epoch = epoch_of(doc).ok_or_else(|| bad("Missing Grid version"))?;
        let previous: Option<(i64, i64)> =
            sqlx::query_as("select revision,at from grid_history where board_id=$1 and epoch=$2 order by revision desc limit 1")
                .bind(board)
                .bind(&epoch)
                .fetch_optional(&mut **tx)
                .await?;
        let before = doc.transact().snapshot();
        Ok(Self {
            epoch,
            baseline: previous.is_none().then(|| whole(doc)),
            previous: previous.unwrap_or_else(|| (0, now_ms())),
            before,
            observed: observe(doc, true)?,
        })
    }

    pub(super) async fn commit(self, tx: &mut Tx<'_>, board: &str, doc: &Doc, user: Option<&str>) -> Result<()> {
        if self.before == doc.transact().snapshot() {
            return Ok(());
        }
        let mut changes = std::mem::take(&mut *self.observed.lock().unwrap());
        // Server-only maps and invalidated rooms are repaired before a single
        // replay step is exposed. A seek cannot stop between these changes.
        let delta = match changes.updates.len() {
            0 => return Err(Error::Other("Missing Grid change".into())),
            1 => changes.updates.pop().unwrap(),
            _ => yrs::merge_updates_v1(changes.updates.iter()).map_err(|_| bad("Invalid Grid changes"))?,
        };
        let revision = self.previous.0 + 1;
        let at = now_ms().max(self.previous.1);
        let marks = changes.finish(doc);
        let checkpoint = (revision % CHECKPOINT == 0).then(|| whole(doc));
        if let Some(base) = self.baseline {
            sqlx::query("insert into grid_history(board_id,epoch,revision,at,checkpoint) values ($1,$2,0,$3,$4)")
                .bind(board)
                .bind(&self.epoch)
                .bind(self.previous.1)
                .bind(base)
                .execute(&mut **tx)
                .await?;
        }
        sqlx::query("insert into grid_history(board_id,epoch,revision,at,delta,user_id,marks,checkpoint) values ($1,$2,$3,$4,$5,$6,$7,$8)")
            .bind(board)
            .bind(&self.epoch)
            .bind(revision)
            .bind(at)
            .bind(delta)
            .bind(user)
            .bind(marks)
            .bind(checkpoint)
            .execute(&mut **tx)
            .await?;
        Ok(())
    }
}

fn apply(doc: &Doc, bytes: &[u8]) -> Result<()> {
    let invalid = || bad("This Grid history contains an unreadable change.");
    let change = Update::decode_v1(bytes).map_err(|_| invalid())?;
    doc.transact_mut().apply_update(change).map_err(|_| invalid())?;
    Ok(())
}

// The target accepts history only with a new Grid. Never replay uploaded
// commands or claims about other people. Derive marks from the document itself.
pub(super) fn read_import(doc: &Doc, epoch: &str, value: &Value, media: &crate::grid_media::References) -> Result<History> {
    if value.is_null() {
        return Ok(History {
            at: now_ms(),
            base: whole(doc),
            steps: vec![],
        });
    }
    let invalid = || bad("History must be ordered and end at this exact Grid version.");
    let decode = |s: &Value| STANDARD.decode(s.as_str().ok_or_else(invalid)?).map_err(|_| invalid());
    let rows = value["updates"].as_array().filter(|a| a.len() <= 10000).ok_or_else(invalid)?;
    let at = value["at"]
        .as_i64()
        .filter(|t| *t >= 0 && *t <= now_ms() + 60000)
        .ok_or_else(invalid)?;
    let base = decode(&value["base"])?;
    let replay = Doc::new();
    media.watch(&replay);
    apply(&replay, &base)?;
    if epoch_of(&replay).as_deref() != Some(epoch) {
        return Err(invalid());
    }
    let observed = observe(&replay, false)?;
    let mut last = at;
    let mut steps = Vec::with_capacity(rows.len());
    let mut size = base.len();
    let mut checkpoints = 0;
    for r in rows {
        let stamp = r["at"]
            .as_i64()
            .filter(|t| *t >= last && *t <= now_ms() + 60000)
            .ok_or_else(invalid)?;
        let data = decode(&r["data"])?;
        size += data.len();
        if size > IMPORT_MAX {
            return Err(http(StatusCode::PAYLOAD_TOO_LARGE, "Grid history exceeds the transfer limit."));
        }
        apply(&replay, &data)?;
        if epoch_of(&replay).as_deref() != Some(epoch) {
            return Err(invalid());
        }
        let marks = observed.lock().unwrap().finish(&replay);
        let checkpoint = ((steps.len() + 1) % CHECKPOINT as usize == 0).then(|| whole(&replay));
        checkpoints += checkpoint.as_ref().map_or(0, Vec::len);
        if checkpoints > 32 * 1024 * 1024 {
            return Err(http(StatusCode::PAYLOAD_TOO_LARGE, "Too many large checkpoints for one transfer."));
        }
        steps.push(Step {
            at: stamp,
            data,
            marks,
            checkpoint,
        });
        last = stamp;
    }
    let a = doc.transact();
    let b = replay.transact();
    if a.snapshot() != b.snapshot() {
        return Err(invalid());
    }
    // Equal clocks alone cannot distinguish forged values under the same IDs.
    for (name, _) in a.root_refs() {
        if name == "activity" {
            if a.get_array(name).map(|m| m.to_json(&a)) != b.get_array(name).map(|m| m.to_json(&b)) {
                return Err(invalid());
            }
        } else if a.get_map(name).map(|m| m.to_json(&a)) != b.get_map(name).map(|m| m.to_json(&b)) {
            return Err(invalid());
        }
    }
    Ok(History { at, base, steps })
}

pub(super) async fn install(tx: &mut Tx<'_>, board: &str, epoch: &str, h: History) -> Result<()> {
    sqlx::query("insert into grid_history(board_id,epoch,revision,at,checkpoint) values ($1,$2,0,$3,$4)")
        .bind(board)
        .bind(epoch)
        .bind(h.at)
        .bind(h.base)
        .execute(&mut **tx)
        .await?;
    // Batch rows so a long history takes a bounded number of round trips.
    for (batch, rows) in h.steps.chunks(256).enumerate() {
        let mut sql =
            sqlx::QueryBuilder::<Postgres>::new("insert into grid_history(board_id,epoch,revision,at,delta,marks,checkpoint,imported) ");
        sql.push_values(rows.iter().enumerate(), |mut b, (i, r)| {
            b.push_bind(board)
                .push_bind(epoch)
                .push_bind((batch * 256 + i + 1) as i64)
                .push_bind(r.at)
                .push_bind(&r.data)
                .push_bind(&r.marks)
                .push_bind(&r.checkpoint)
                .push_bind(true);
        });
        sql.build().execute(&mut **tx).await?;
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct Window {
    from: Option<i64>,
    to: Option<i64>,
    limit: Option<i64>,
    section: Option<String>,
}

struct Read {
    tx: Tx<'static>,
    epoch: String,
    now: i64,
    start: i64,
    from: i64,
    to: i64,
}

async fn open(st: &St, headers: &HeaderMap, board: &str, q: &Window) -> Result<Read> {
    let user = require_user(st, headers).await?;
    let mut tx = st.db.begin().await?;
    sqlx::query("set transaction isolation level repeatable read, read only")
        .execute(&mut *tx)
        .await?;
    if !visible_on(&mut *tx, &user, board).await? {
        return Err(not_found("No such grid"));
    }
    let (epoch,start):(String,i64)=sqlx::query_as(
        "select b.epoch, coalesce(h.at,greatest(b.updated_at,(select max(u.at) from grid_updates u where u.board_id=b.id))) from grid_boards b left join grid_history h on h.board_id=b.id and h.epoch=b.epoch and h.revision=0 where b.id=$1 and b.archived_at is null"
    ).bind(board).fetch_optional(&mut *tx).await?.ok_or_else(||not_found("No such grid"))?;
    let now = now_ms();
    let to = q.to.unwrap_or(now).clamp(0, now);
    let from = q.from.unwrap_or(start).max(0);
    if from > to && q.to.is_some() {
        return Err(bad("The start must be before the end."));
    }
    Ok(Read {
        tx,
        epoch,
        now,
        start,
        from: from.min(to),
        to,
    })
}

fn scopes(doc: &Doc, section: &Option<String>) -> (Vec<Value>, Vec<String>) {
    let sections = doc.get_or_insert_map("sections");
    let txn = doc.transact();
    let mut names = Vec::new();
    let mut children: HashMap<String, Vec<String>> = HashMap::new();
    for (id, s) in sections.iter(&txn) {
        if id.len() > 128 || id.contains('\0') {
            continue;
        }
        let name: String = field(&s, "name").unwrap_or("Section").chars().take(100).collect();
        names.push(json!({"id":id,"name":name}));
        if let Some(parent) = field(&s, "parent") {
            children.entry(parent.into()).or_default().push(id.to_string());
        }
    }
    let mut pending: Vec<String> = section.iter().cloned().collect();
    let mut scope = HashSet::new();
    while let Some(id) = pending.pop() {
        if scope.insert(id.clone()) {
            pending.extend(children.remove(&id).unwrap_or_default());
        }
    }
    (names, scope.into_iter().collect())
}

pub async fn timeline(State(st): State<St>, headers: HeaderMap, Path(board): Path<String>, Query(q): Query<Window>) -> Result<Response> {
    let Read {
        mut tx,
        epoch,
        now,
        start,
        from,
        to,
    } = open(&st, &headers, &board, &q).await?;
    let (doc, _) = read_grid(&mut *tx, &board).await?.ok_or_else(|| not_found("No such grid"))?;
    let (sections, scope) = scopes(&doc, &q.section);
    let limit = q.limit.unwrap_or(500).clamp(1, 2000);
    let rows: Vec<(i64, i64, i64, Value, Option<String>, Option<String>, bool)> = sqlx::query_as(
        "select h.revision,h.at,e.pos,e.mark,h.user_id,u.name,h.imported from grid_history h
         cross join lateral jsonb_array_elements(h.marks) with ordinality as e(mark,pos)
         left join users u on u.id=h.user_id
         where h.board_id=$1 and h.epoch=$2 and h.at between $3 and $4 and
           (cardinality($5::text[])=0 or e.mark->>'section'=any($5))
         order by h.revision desc,e.pos desc limit $6",
    )
    .bind(&board)
    .bind(&epoch)
    .bind(from)
    .bind(to)
    .bind(&scope)
    .bind(limit + 1)
    .fetch_all(&mut *tx)
    .await?;
    let bins: Vec<(i64, i64)> = sqlx::query_as(
        "select floor((h.at-$3)::numeric*120/($4-$3+1))::bigint,count(*) from grid_history h
         where h.board_id=$1 and h.epoch=$2 and h.at between $3 and $4 and h.revision>0
          and (cardinality($5::text[])=0 or exists(select 1 from jsonb_array_elements(h.marks) m where m->>'section'=any($5)))
         group by 1",
    )
    .bind(&board)
    .bind(&epoch)
    .bind(from)
    .bind(to)
    .bind(&scope)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let mut density = vec![0i64; 120];
    for (bucket, count) in bins {
        density[bucket.clamp(0, 119) as usize] = count;
    }
    let more = rows.len() > limit as usize;
    let mut events = Vec::new();
    for (rev, at, pos, mut event, id, name, imported) in rows.into_iter().take(limit as usize).rev() {
        event["id"] = json!(format!("g-{rev}-{pos}"));
        event["board"] = json!(board);
        event["at"] = json!(at);
        event["actor"] = match id {
            Some(uid) => json!({"kind":"person","id":uid,"name":name.unwrap_or_else(||"Grid member".to_string())}),
            None => json!({"kind":"system","name":if imported {"Grid import"} else {"Foundation"}}),
        };
        events.push(event);
    }
    Ok(([("Cache-Control","private, no-store")],Json(json!({"board":board,"section":q.section,"from":from,"to":to,"now":now,"start":start,"density":density,"events":events,"sections":sections,"more":more})) ).into_response())
}

fn bytes(out: &mut Vec<u8>, v: &[u8]) {
    out.extend_from_slice(&(v.len() as u32).to_le_bytes());
    out.extend_from_slice(v);
}

fn too_big() -> Error {
    http(
        StatusCode::PAYLOAD_TOO_LARGE,
        "This stretch of Grid history is too large. Choose a shorter range.",
    )
}

/// packages/protocol/src/replay.ts FRT1. Start at the last checkpoint before
/// the requested window, apply its prefix, and send only the timed tail.
pub async fn frames(State(st): State<St>, headers: HeaderMap, Path(board): Path<String>, Query(q): Query<Window>) -> Result<Response> {
    let Read {
        mut tx,
        epoch,
        start,
        from,
        to,
        ..
    } = open(&st, &headers, &board, &q).await?;
    let from = from.max(start);
    if to < start && q.to.is_some() {
        return Err(not_found("No history that early."));
    }
    let checkpoint:Option<(i64,Vec<u8>)>=sqlx::query_as(
        "select revision,checkpoint from grid_history where board_id=$1 and epoch=$2 and checkpoint is not null and at<=$3 order by at desc,revision desc limit 1")
        .bind(&board).bind(&epoch).bind(from).fetch_optional(&mut *tx).await?;
    let (base, tail) = if let Some((rev, blob)) = checkpoint {
        let (count,total):(i64,i64)=sqlx::query_as(
            "select count(*),coalesce(sum(octet_length(delta)),0) from grid_history where board_id=$1 and epoch=$2 and revision>$3 and at<=$4")
            .bind(&board).bind(&epoch).bind(rev).bind(to).fetch_one(&mut *tx).await?;
        if total > 32 * 1024 * 1024 || count > 100000 {
            return Err(too_big());
        }
        let mut rows: Vec<(i64, Vec<u8>)> =
            sqlx::query_as("select at,delta from grid_history where board_id=$1 and epoch=$2 and revision>$3 and at<=$4 order by revision")
                .bind(&board)
                .bind(&epoch)
                .bind(rev)
                .bind(to)
                .fetch_all(&mut *tx)
                .await?;
        let tail = rows.split_off(rows.partition_point(|(at, _)| *at <= from));
        let base = if rows.is_empty() {
            blob
        } else {
            let doc = Doc::new();
            apply(&doc, &blob)?;
            for (_, change) in rows {
                apply(&doc, &change)?;
            }
            whole(&doc)
        };
        (base, tail)
    } else {
        let (doc, _) = read_grid(&mut *tx, &board).await?.ok_or_else(|| not_found("No such grid"))?;
        (whole(&doc), vec![])
    };
    tx.commit().await?;
    if base.len() > MAX_REPLAY {
        return Err(too_big());
    }
    let per = tail.len().div_ceil(600).max(1);
    let count = tail.len().div_ceil(per);
    let head = json!({"id":format!("history-{board}"),"board":board,"section":null,"from":from,"to":to.max(from),"start":start,"updates":count,"thinned":per});
    let mut out = b"FRT1".to_vec();
    bytes(&mut out, head.to_string().as_bytes());
    bytes(&mut out, &base);
    out.extend_from_slice(&(count as u32).to_le_bytes());
    for chunk in tail.chunks(per) {
        let (at, last) = chunk.last().unwrap();
        out.extend_from_slice(&(*at as f64).to_le_bytes());
        if chunk.len() == 1 {
            bytes(&mut out, last);
        } else {
            let merged =
                yrs::merge_updates_v1(chunk.iter().map(|(_, data)| data.as_slice())).map_err(|_| bad("Unreadable Grid history."))?;
            bytes(&mut out, &merged);
        }
        if out.len() + 6 > MAX_REPLAY {
            return Err(too_big());
        }
    }
    bytes(&mut out, b"[]");
    if out.len() > MAX_REPLAY {
        return Err(too_big());
    }
    Ok((
        [("content-type", "application/octet-stream"), ("cache-control", "private, no-store")],
        out,
    )
        .into_response())
}
