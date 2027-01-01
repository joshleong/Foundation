//! Grids on this server (2026-12-14): the boards people share, synced live, so the team can work on one grid before
//! a Foundation server of its own is up (docs/hosting.md, "On Vercel").
//!
//! The wire is Foundation's own (`apps/server/src/boards.ts`, `apps/client/src/sync/board.ts`): y-protocols over a
//! socket at `/sync/:board`, the same routes for the list, a grid's epoch and who may edit it. So the app talks to
//! this server as it does to any Foundation server. The server advertises live huddles and council rosters
//! separately from running agents in `GET /api/capabilities`.
//!
//! - **A grid is a Yjs document** kept in Postgres: one merged copy (`grid_boards.doc`) and a short log of the
//!   updates since (`grid_updates`). A function holds nothing between requests, so each question is answered from
//!   those rows: what a client lacks is the document's difference from the state vector it sent.
//! - **Live across instances**: an update is a row, announced with `pg_notify` (hub.rs); every instance with a socket
//!   on that grid reads the rows it hasn't sent and passes them on. Yjs takes an update twice without harm, so the
//!   reading overlaps a few seconds rather than risk a gap. Cursors (awareness) ride the notification itself.
//! - **A socket closes at the function's time limit**; the app reconnects and the handshake sends each side what the
//!   other lacks, as after any drop.
//! - **Rules kept**: a viewer's socket gets the grid and sends presence, and its updates are dropped; a copy of a
//!   grid this server has since made again is refused (the epoch); a socket from another origin takes a one-time
//!   ticket; bringing a grid in needs an admin's own session, a `request_id`, and never writes over a grid that
//!   exists. Nothing is deleted: a grid is archived.

use std::{
    collections::{HashMap, HashSet, VecDeque},
    sync::{Arc, Mutex},
};

use axum::{
    Json,
    extract::{
        Path, Query, State,
        ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderMap, StatusCode},
    response::Response,
};
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::mpsc;
use yrs::types::ToJson;
use yrs::{
    Any, Doc, Map, Out, ReadTxn, StateVector, Transact, Update,
    updates::{decoder::Decode, encoder::Encode},
};

use crate::{
    St,
    auth::{User, require_user, spend_ticket},
    error::{Result, bad, forbidden, http, not_found},
    hub,
    util::{new_id, now_ms},
};

#[path = "grid_history.rs"]
pub mod history;
#[path = "huddles.rs"]
pub mod huddles;
#[path = "grid_card.rs"]
pub mod card;
#[path = "active_grids.rs"]
pub mod active_grids;
#[path = "council.rs"]
pub mod council;

const MSG_SYNC: u64 = 0;
const MSG_AWARENESS: u64 = 1;
const SYNC_STEP1: u64 = 0;
const SYNC_STEP2: u64 = 1;
const SYNC_UPDATE: u64 = 2;
/// the socket's close codes, as Foundation's (sync/board.ts): a role changed, the grid was made again
const CLOSE_ROLE: u16 = 4001;
const CLOSE_RESET: u16 = 4002;
/// the server could not read the grid or keep a change (the WebSocket "internal error" code): the app comes back
const CLOSE_FAILED: u16 = 1011;
/// log rows are folded into the merged copy once this many are older than `SETTLED_MS`
const COMPACT_AFTER: usize = 48;
/// …and only rows this old are folded, so an instance still passing them on finds them
const SETTLED_MS: i64 = 30_000;
/// each look at the log reads again what arrived in the last few seconds (a row can commit after a later one)
const OVERLAP_MS: i64 = 8_000;
/// one update from a socket (Vercel's own limit on a message is far below this)
const UPDATE_MAX: usize = 16 * 1024 * 1024;
/// a grid brought in over HTTP: under Vercel's 4.5 MB body limit once it is base64
pub const IMPORT_MAX: usize = 3 * 1024 * 1024;
/// a cursor's notification must fit Postgres's 8000-byte payload once it is base64 in JSON
const AWARENESS_MAX: usize = 5_000;
const KINDS: [&str; 3] = ["grid", "deck", "note"];

// ---------- lib0's wire: variable-length integers and byte strings ----------

fn write_var(out: &mut Vec<u8>, mut n: u64) {
    while n > 0x7f {
        out.push(0x80 | (n & 0x7f) as u8);
        n >>= 7;
    }
    out.push(n as u8);
}
fn write_bytes(out: &mut Vec<u8>, b: &[u8]) {
    write_var(out, b.len() as u64);
    out.extend_from_slice(b);
}
fn read_var(b: &[u8], at: &mut usize) -> Option<u64> {
    let mut n = 0u64;
    let mut shift = 0;
    loop {
        let byte = *b.get(*at)?;
        *at += 1;
        n |= ((byte & 0x7f) as u64) << shift;
        if byte < 0x80 {
            return Some(n);
        }
        shift += 7;
        if shift > 63 {
            return None;
        }
    }
}
fn read_bytes<'a>(b: &'a [u8], at: &mut usize) -> Option<&'a [u8]> {
    let len = read_var(b, at)? as usize;
    let end = at.checked_add(len)?;
    let s = b.get(*at..end)?;
    *at = end;
    Some(s)
}
fn timeline_message(now: i64) -> Vec<u8> {
    let mut msg = vec![2];
    write_var(&mut msg, now as u64);
    msg
}

fn sync_message(kind: u64, body: &[u8]) -> Vec<u8> {
    let mut m = Vec::with_capacity(body.len() + 8);
    write_var(&mut m, MSG_SYNC);
    write_var(&mut m, kind);
    write_bytes(&mut m, body);
    m
}
fn awareness_message(update: &[u8]) -> Vec<u8> {
    let mut m = Vec::with_capacity(update.len() + 4);
    write_var(&mut m, MSG_AWARENESS);
    write_bytes(&mut m, update);
    m
}

/// one client's entry in an awareness update: its id, its clock and its state as JSON ("null": it left)
fn awareness_entries(update: &[u8]) -> Option<Vec<(u64, u64, String)>> {
    let mut at = 0;
    let n = read_var(update, &mut at)?;
    if n > 4096 {
        return None;
    }
    let mut out = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let id = read_var(update, &mut at)?;
        let clock = read_var(update, &mut at)?;
        let state = std::str::from_utf8(read_bytes(update, &mut at)?).ok()?.to_string();
        out.push((id, clock, state));
    }
    Some(out)
}
fn awareness_update(entries: &[(u64, u64, String)]) -> Vec<u8> {
    let mut out = Vec::new();
    write_var(&mut out, entries.len() as u64);
    for (id, clock, state) in entries {
        write_var(&mut out, *id);
        write_var(&mut out, *clock);
        write_bytes(&mut out, state.as_bytes());
    }
    out
}

// ---------- the document ----------

/// a document from its merged copy and the log's rows; a row that isn't a Yjs update costs only itself
fn doc_from(base: &[u8], rows: &[Vec<u8>]) -> Doc {
    let doc = Doc::new();
    {
        let mut txn = doc.transact_mut();
        for bytes in std::iter::once(base).chain(rows.iter().map(|r| r.as_slice())) {
            if bytes.is_empty() {
                continue;
            }
            if let Ok(u) = Update::decode_v1(bytes) {
                let _ = txn.apply_update(u);
            }
        }
    }
    doc
}
fn whole(doc: &Doc) -> Vec<u8> {
    doc.transact().encode_state_as_update_v1(&StateVector::default())
}
/// which grid this is, across a reset: Foundation keeps it in the document itself (`meta.epoch`)
fn epoch_of(doc: &Doc) -> Option<String> {
    let meta = doc.get_or_insert_map("meta");
    match meta.get(&doc.transact(), "epoch") {
        Some(Out::Any(Any::String(s))) if !s.is_empty() => Some(s.to_string()),
        _ => None,
    }
}
/// a new grid's document: nothing on it but its epoch (the first window to open it lays the first section)
/// A new grid's document, laid as Foundation's server lays one (index.ts, protocol appendSection): its epoch, the
/// schema, and its first section (a presentation's three slides). The server lays it so that no window ever does:
/// the app fills a grid that has no section from what it has on screen, which must never be another grid.
fn fresh_doc(kind: &str) -> (Vec<u8>, String) {
    const SCHEMA: f64 = 7.0; // packages/protocol BOARD_SCHEMA
    const COL_W: f64 = 1560.0;
    const ROW_H: f64 = 1160.0;
    let doc = Doc::new();
    let epoch = new_id("ep");
    // a note page has no sections: its board holds one note, and that note's words (packages/protocol NOTE_BODY)
    let names: &[&str] = match kind {
        "deck" => &["Title", "Slide 2", "Slide 3"],
        "note" => &[],
        _ => &["Section 1"],
    };
    if kind == "note" {
        let objects = doc.get_or_insert_map("objects");
        let words = doc.get_or_insert_map("noteText");
        let mut txn = doc.transact_mut();
        let body: HashMap<String, Any> = HashMap::from([
            ("id".to_string(), Any::from(NOTE_BODY)),
            ("kind".to_string(), Any::from("note")),
            ("sectionId".to_string(), Any::from("")),
            ("name".to_string(), Any::from("")),
            ("x".to_string(), Any::from(0.0)),
            ("y".to_string(), Any::from(0.0)),
            ("float".to_string(), Any::from(false)),
            ("bornAt".to_string(), Any::from(now_ms() as f64)),
            ("w".to_string(), Any::from(760.0)),
            ("h".to_string(), Any::from(900.0)),
        ]);
        objects.insert(&mut txn, NOTE_BODY, Any::from(body));
        words.insert(&mut txn, NOTE_BODY, yrs::TextPrelim::new(""));
    }
    {
        let meta = doc.get_or_insert_map("meta");
        let grid = doc.get_or_insert_map("grid");
        let sections = doc.get_or_insert_map("sections");
        let mut txn = doc.transact_mut();
        meta.insert(&mut txn, "epoch", epoch.as_str());
        meta.insert(&mut txn, "schema", SCHEMA);
        if names.len() > 1 {
            let tracks: HashMap<String, Any> = HashMap::from([
                ("cols".to_string(), Any::from(names.iter().map(|_| Any::from(COL_W)).collect::<Vec<_>>())),
                ("rows".to_string(), Any::from(vec![Any::from(ROW_H)])),
            ]);
            grid.insert(&mut txn, "tracks", Any::from(tracks));
        }
        for (i, name) in names.iter().enumerate() {
            let id = new_id("sec");
            let sec: HashMap<String, Any> = HashMap::from([
                ("id".to_string(), Any::from(id.as_str())),
                ("name".to_string(), Any::from(*name)),
                ("c0".to_string(), Any::from(i as f64)),
                ("r0".to_string(), Any::from(0.0)),
                ("c1".to_string(), Any::from(i as f64)),
                ("r1".to_string(), Any::from(0.0)),
            ]);
            sections.insert(&mut txn, id.as_str(), Any::from(sec));
        }
    }
    (whole(&doc), epoch)
}
/// the one note of a note page's board
const NOTE_BODY: &str = "body";
/// how many sections a grid's document has
fn section_count(doc: &Doc) -> u32 {
    let sections = doc.get_or_insert_map("sections");
    sections.len(&doc.transact())
}
/// is this a Yjs update at all (what a socket sends is stored only if it is)
fn is_update(bytes: &[u8]) -> bool {
    Update::decode_v1(bytes).is_ok()
}

/// The grid's merged copy and every row of its log, read in ONE statement, so both come from one moment: read apart,
/// a fold between the two reads (the rows gone from the log, into a copy already read) left a grid short of them.
/// Also how many rows have settled. `None` for no such grid, or an archived one.
async fn read_grid<'e, E: sqlx::PgExecutor<'e>>(ex: E, board: &str) -> Result<Option<(Doc, usize)>> {
    let row: Option<(Vec<u8>, Vec<Vec<u8>>, i64)> = sqlx::query_as(
        "select b.doc, coalesce((select array_agg(u.data order by u.seq) from grid_updates u where u.board_id = b.id), '{}'::bytea[]), \
         (select count(*) from grid_updates u where u.board_id = b.id and u.at < $2) from grid_boards b where b.id = $1 and b.archived_at is null",
    )
    .bind(board)
    .bind(now_ms() - SETTLED_MS)
    .fetch_optional(ex)
    .await?;
    Ok(row.map(|(base, rows, settled)| (doc_from(&base, &rows), settled as usize)))
}

/// the grid as it stands: its merged copy with every row of the log applied (and the log folded in when it is long)
async fn load(st: &St, board: &str) -> Result<Option<Doc>> {
    let Some((doc, settled)) = read_grid(&st.db, board).await? else { return Ok(None) };
    if settled >= COMPACT_AFTER
        && let Err(e) = compact(st, board).await {
            eprintln!("compact {board}: {e}");
        }
    Ok(Some(doc))
}

/// Maps only a server writes (boards.ts SERVER_MAPS: who is in a huddle, what an agent asked to run, who put each
/// card on the grid, and the rest). The Yjs wire has no per-map permissions, so a change to one that came from a
/// socket is put back the way it was, and everyone, the sender included, gets the correction. The live roster
/// (huddles.rs) is written through this same log, under the same board lock.
const SERVER_MAPS: [&str; 17] = ["huddles", "machineAsks", "slack", "characters", "agents", "collections", "desktopLeave", "uploaders", "local", "localWatch", "flows", "workers", "toolRuns", "reviews", "checklists", "cities", "placed"];

/// Apply a socket's update to the grid as it stands and say what puts the server's maps (and the grid's epoch, which
/// says which grid this is) back as they were: `None` when the update left them alone. The update's own bytes are
/// kept either way; the correction follows it.
fn guard(doc: &Doc, update: &[u8]) -> Option<Vec<u8>> {
    let maps: Vec<yrs::MapRef> = SERVER_MAPS.iter().map(|n| doc.get_or_insert_map(*n)).collect();
    let meta = doc.get_or_insert_map("meta");
    let (before, epoch): (Vec<Any>, Option<Out>) = {
        let t = doc.transact();
        (maps.iter().map(|m| m.to_json(&t)).collect(), meta.get(&t, "epoch"))
    };
    let u = Update::decode_v1(update).ok()?;
    {
        let mut t = doc.transact_mut();
        let _ = t.apply_update(u);
    }
    let sv = doc.transact().state_vector();
    let mut changed = false;
    {
        let mut t = doc.transact_mut();
        for (m, was) in maps.iter().zip(&before) {
            let now = m.to_json(&t);
            if now == *was {
                continue;
            }
            changed = true;
            let (Any::Map(was), Any::Map(now)) = (was, &now) else { continue };
            for k in now.keys().filter(|k| !was.contains_key(*k)) {
                m.remove(&mut t, k);
            }
            for (k, v) in was.iter().filter(|(k, v)| now.get(*k) != Some(*v)) {
                m.insert(&mut t, k.as_str(), v.clone());
            }
        }
        let same = match (&epoch, meta.get(&t, "epoch")) {
            (Some(Out::Any(a)), Some(Out::Any(b))) => *a == b,
            (None, None) => true,
            _ => false,
        };
        if !same {
            changed = true;
            match &epoch {
                Some(Out::Any(a)) => {
                    meta.insert(&mut t, "epoch", a.clone());
                }
                _ => {
                    meta.remove(&mut t, "epoch");
                }
            }
        }
    }
    changed.then(|| doc.transact().encode_diff_v1(&sv))
}

/// fold the settled rows of the log into the merged copy, in one transaction, removing exactly the rows folded
async fn compact(st: &St, board: &str) -> Result<()> {
    let mut tx = st.db.begin().await?;
    let Some((base,)): Option<(Vec<u8>,)> = sqlx::query_as("select doc from grid_boards where id = $1 for update").bind(board).fetch_optional(&mut *tx).await? else {
        return Ok(());
    };
    let rows: Vec<(i64, Vec<u8>)> = sqlx::query_as("select seq, data from grid_updates where board_id = $1 and at < $2 order by seq").bind(board).bind(now_ms() - SETTLED_MS).fetch_all(&mut *tx).await?;
    if rows.is_empty() {
        return Ok(());
    }
    let merged = whole(&doc_from(&base, &rows.iter().map(|r| r.1.clone()).collect::<Vec<_>>()));
    let seqs: Vec<i64> = rows.iter().map(|r| r.0).collect();
    sqlx::query("update grid_boards set doc = $2 where id = $1").bind(board).bind(merged).execute(&mut *tx).await?;
    sqlx::query("delete from grid_updates where seq = any($1)").bind(&seqs).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}

// ---------- who may ----------

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Role {
    Admin,
    Member,
    Viewer,
}
impl Role {
    fn word(self) -> &'static str {
        match self {
            Role::Admin => "admin",
            Role::Member => "member",
            Role::Viewer => "viewer",
        }
    }
}
fn account_role(role: &str) -> Role {
    match role {
        "admin" => Role::Admin,
        "member" => Role::Member,
        _ => Role::Viewer,
    }
}
/// a person's role on a grid: the one an admin set for that grid, or else their account's (roles.ts)
pub async fn board_role(st: &St, user: &User, board: &str) -> Result<Role> {
    role_on(&st.db, user, board).await
}
async fn role_on<'e>(ex: impl sqlx::PgExecutor<'e>, user: &User, board: &str) -> Result<Role> {
    let account = account_role(&user.role);
    if account == Role::Admin {
        return Ok(Role::Admin);
    }
    let (set, imported_viewer): (Option<String>, bool) = sqlx::query_as(
        "select (select role from grid_roles where board_id = $1 and user_id = $2),
                exists(select 1 from grid_email_roles where board_id = $1 and email = $3 and role = 'viewer')",
    ).bind(board).bind(&user.id).bind(user.email.to_lowercase()).fetch_one(ex).await?;
    Ok(match set.as_deref() {
        Some("member") => Role::Member,
        Some("viewer") => Role::Viewer,
        // no setting made here: what the person was on this grid where it came from (a viewer there reads only here)
        _ if imported_viewer => Role::Viewer,
        _ => account,
    })
}

/// May this person see this grid (members.ts canSeeBoard): a grid with a member list is restricted to the people
/// on it, by the address they sign in with, and to admins; a grid without one is open to everyone signed in.
/// Restricted is the grid's own mark (not "has members"), so taking the last person off never opens it.
pub async fn can_see(st: &St, user: &User, board: &str) -> Result<bool> {
    visible_on(&st.db, user, board).await
}
async fn visible_on<'e>(ex: impl sqlx::PgExecutor<'e>, user: &User, board: &str) -> Result<bool> {
    if user.role == "admin" {
        return Ok(true);
    }
    let row: Option<(bool,)> = sqlx::query_as("select not b.restricted or exists (select 1 from grid_members m where m.board_id = b.id and m.email = $2) from grid_boards b where b.id = $1").bind(board).bind(user.email.to_lowercase()).fetch_optional(ex).await?;
    Ok(row.is_some_and(|r| r.0))
}

/// the grid, for someone who may see it; a restricted grid answers an outsider as a missing one does
async fn seen_board(st: &St, user: &User, id: &str) -> Result<BoardRow> {
    let b = board_row(st, id).await?;
    if !can_see(st, user, id).await? {
        return Err(not_found("No such grid"));
    }
    Ok(b)
}

/// is this grid here, and may this person see it (files.rs asks before a grid's file is opened)
pub async fn sees(st: &St, user: &User, board: &str) -> Result<bool> {
    let there: Option<(String,)> = sqlx::query_as("select id from grid_boards where id = $1 and archived_at is null").bind(board).fetch_optional(&st.db).await?;
    Ok(there.is_some() && can_see(st, user, board).await?)
}

/// may this person change this grid: `None` when there is no such grid for them (files.rs asks before a file goes on it)
pub async fn may_write(st: &St, user: &User, board: &str) -> Result<Option<bool>> {
    if board == "company" {
        ensure_company(st).await?;
    }
    if !sees(st, user, board).await? {
        return Ok(None);
    }
    Ok(Some(board_role(st, user, board).await? != Role::Viewer))
}

/// the company's grid is always there (as on Foundation's own server)
async fn ensure_company(st: &St) -> Result<()> {
    let there: Option<(String,)> = sqlx::query_as("select id from grid_boards where id = 'company'").fetch_optional(&st.db).await?;
    if there.is_none() {
        let (doc, epoch) = fresh_doc("grid");
        let now = now_ms();
        sqlx::query("with made as (insert into grid_boards (id, name, kind, epoch, doc, created_at, updated_at) values ('company', 'Form Industries', 'grid', $1, $2, $3, $3) on conflict (id) do nothing returning id,epoch,created_at,doc)
        insert into grid_history(board_id,epoch,revision,at,checkpoint) select id,epoch,0,created_at,doc from made").bind(epoch).bind(doc).bind(now).execute(&st.db).await?;
    }
    Ok(())
}

#[derive(sqlx::FromRow)]
struct BoardRow {
    id: String,
    name: String,
    kind: String,
    folder: Option<String>,
    parent: Option<String>,
    theme: Option<String>,
    updated_at: i64,
}
const BOARD_COLS: &str = "id, name, kind, folder, parent, theme, updated_at";
fn board_json(b: &BoardRow) -> Value {
    json!({ "id": b.id, "name": b.name, "updated_at": b.updated_at, "kind": if KINDS.contains(&b.kind.as_str()) { b.kind.as_str() } else { "grid" }, "folder": b.folder, "url": null, "parent": b.parent, "theme": b.theme, "app": null })
}
async fn board_row(st: &St, id: &str) -> Result<BoardRow> {
    if id == "company" {
        ensure_company(st).await?;
    }
    sqlx::query_as::<_, BoardRow>(&format!("select {BOARD_COLS} from grid_boards where id = $1 and archived_at is null")).bind(id).fetch_optional(&st.db).await?.ok_or_else(|| not_found("No such grid"))
}
fn clean_name(v: &Value) -> Option<String> {
    let s: String = v.as_str()?.trim().chars().take(80).collect();
    (!s.is_empty()).then_some(s)
}
/// a project folder, "/"-separated, each part trimmed (boards.ts cleanFolder)
fn clean_folder(v: &Value) -> Option<String> {
    let parts: Vec<String> = v.as_str()?.split('/').map(|p| p.trim().chars().take(60).collect::<String>()).filter(|p| !p.is_empty()).take(6).collect();
    (!parts.is_empty()).then(|| parts.join("/"))
}
fn clean_theme(v: &Value) -> Option<&'static str> {
    match v.as_str() {
        Some("day") => Some("day"),
        Some("night") => Some("night"),
        _ => None,
    }
}
/// note pages nest in note pages, and nothing else (docs/notes.md)
fn notes_hold_notes(kind: &str, into: &str) -> Result<()> {
    match (kind == "note", into == "note") {
        (true, false) => Err(bad("A note goes inside another note")),
        (false, true) => Err(bad("A note holds only notes")),
        _ => Ok(()),
    }
}
fn require_writer(role: Role, what: &str) -> Result<()> {
    if role == Role::Viewer {
        return Err(forbidden(format!("View only: you can read {what} but not change it. An admin can make you a member.")));
    }
    Ok(())
}

// ---------- routes ----------

/// GET /api/capabilities: what of Foundation this server has (lib/capabilities.ts)
pub async fn capabilities(State(st): State<St>) -> Json<Value> {
    let off = ["terminal", "browser", "machines", "vms", "remotes", "t3", "vision", "places", "localDev", "factoryform"];
    let local: serde_json::Map<String, Value> = off.iter().map(|k| (k.to_string(), json!(false))).collect();
    Json(json!({
        "hosted": true,
        "allowHostTools": false,
        "local": local,
        "chat": true,
        "images": { "serverLevels": true, "widths": [64, 256, 512, 1024, 2048] },
        "grids": "sync",
        "gridHuddles": "live",
        "gridHuddleLinks": crate::section_page::huddle_links(&st.cfg),
        "gridHuddleHelpers": true,
        "gridHuddleCouncil": true,
        "gridHuddleCouncilSections": true,
        "gridHuddleHistory": true,
        "activeGrids": true,
        "gridCouncil": "roster",
        "agents": false,
        "search": false,
        "timeline": true,
        "gridImportHistory": true,
        "gridImportMedia": true,
        "fileParts": crate::big_files::said(),
        "tools": false,
    }))
}

/// GET /api/server: which server this is (server/info.ts)
pub async fn server_info(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let mut v = json!({
        "name": "Foundation",
        "version": env!("CARGO_PKG_VERSION"),
        "kind": "hosted",
        "you": "elsewhere",
        "serves": ["grids", "files", "chat"],
        // what a Foundation server of its own has and this one doesn't, for the server panel
        "limits": "This server shares Grids, live Huddles, saved reviews, Council seats, files (256 MB each) and ChatForm. A local companion runs invited Council members. Grid edits have a shared timeline. Search and machines need a full Foundation server.",
        "signIn": { "google": st.cfg.google_ready(), "invite": false, "email": false },
        "secure": st.cfg.public_url.starts_with("https://"),
    });
    if crate::auth::user_from(&st, &headers).await?.is_some() {
        let people: (i64,) = sqlx::query_as("select count(*) from users").fetch_one(&st.db).await?;
        let channels: (i64,) = sqlx::query_as("select count(*) from chat_channels").fetch_one(&st.db).await?;
        v["address"] = json!(st.cfg.public_url);
        v["people"] = json!(people.0);
        v["chat"] = json!({ "channels": channels.0 });
        v["build"] = Value::Null;
    }
    Ok(Json(v))
}

/// GET /api/boards: every grid, with this person's role on each
pub async fn list(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    ensure_company(&st).await?;
    let rows: Vec<BoardRow> = sqlx::query_as(&format!("select {BOARD_COLS} from grid_boards where archived_at is null order by updated_at desc")).fetch_all(&st.db).await?;
    let mut boards = Vec::with_capacity(rows.len());
    for b in &rows {
        if !can_see(&st, &user, &b.id).await? {
            continue;
        }
        let mut v = board_json(b);
        v["role"] = json!(board_role(&st, &user, &b.id).await?.word());
        boards.push(v);
    }
    Ok(Json(json!({ "boards": boards })))
}

/// POST /api/boards { name?, kind?, folder?, parent?, request_id? }: a new grid (or deck, or note page)
pub async fn create(State(st): State<St>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    require_writer(account_role(&user.role), "grids")?;
    let kind = match body["kind"].as_str() {
        None | Some("grid") => "grid",
        Some("deck") => "deck",
        Some("note") => "note",
        Some(k) => return Err(http(StatusCode::NOT_IMPLEMENTED, format!("This server keeps grids, presentations and notes. A {k} needs a Foundation server of its own."))),
    };
    let request_id = body["request_id"].as_str().map(|s| s.chars().take(120).collect::<String>());
    if let Some(r) = &request_id
        && let Some((id,)) = sqlx::query_as::<_, (String,)>("select id from grid_boards where request_id = $1 and created_by = $2").bind(r).bind(&user.id).fetch_optional(&st.db).await? {
            return Ok(Json(json!({ "id": id, "existing": true })));
        }
    let parent = match body["parent"].as_str().filter(|p| !p.is_empty()) {
        Some(p) => {
            let into = seen_board(&st, &user, p).await?;
            require_writer(board_role(&st, &user, p).await?, "that grid")?;
            notes_hold_notes(kind, &into.kind)?;
            Some(p.to_string())
        }
        None => None,
    };
    let name = match clean_name(&body["name"]) {
        Some(n) => n,
        None => {
            // an unnamed grid takes a name nothing else has: "Untitled grid", then "Untitled grid 2"…
            let base = match kind {
                "deck" => "Untitled presentation",
                "note" => "Untitled note",
                _ => "Untitled grid",
            };
            let taken: HashSet<String> = sqlx::query_as::<_, (String,)>("select name from grid_boards where archived_at is null").fetch_all(&st.db).await?.into_iter().map(|r| r.0).collect();
            let mut name = base.to_string();
            let mut n = 2;
            while taken.contains(&name) {
                name = format!("{base} {n}");
                n += 1;
            }
            name
        }
    };
    let id = new_id("b");
    let (doc, epoch) = fresh_doc(kind);
    let now = now_ms();
    sqlx::query("with made as (insert into grid_boards (id, name, kind, folder, parent, epoch, doc, created_by, request_id, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) returning id,epoch,created_at,doc)
        insert into grid_history(board_id,epoch,revision,at,checkpoint) select id,epoch,0,created_at,doc from made")
        .bind(&id)
        .bind(&name)
        .bind(kind)
        .bind(clean_folder(&body["folder"]))
        .bind(parent)
        .bind(epoch)
        .bind(doc)
        .bind(&user.id)
        .bind(request_id)
        .bind(now)
        .execute(&st.db)
        .await?;
    Ok(Json(json!({ "id": id })))
}

/// POST /api/boards/:id { name?, folder?, theme?, parent? }: rename a grid, file it, pin its look
pub async fn update(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let me = seen_board(&st, &user, &id).await?;
    require_writer(board_role(&st, &user, &id).await?, "this grid")?;
    if !body["name"].is_null() {
        let name = clean_name(&body["name"]).ok_or_else(|| bad("A grid needs a name"))?;
        sqlx::query("update grid_boards set name = $2 where id = $1").bind(&id).bind(name).execute(&st.db).await?;
    }
    if body.get("folder").is_some() {
        sqlx::query("update grid_boards set folder = $2 where id = $1").bind(&id).bind(clean_folder(&body["folder"])).execute(&st.db).await?;
    }
    if body.get("theme").is_some() {
        sqlx::query("update grid_boards set theme = $2 where id = $1").bind(&id).bind(clean_theme(&body["theme"])).execute(&st.db).await?;
    }
    if body.get("parent").is_some() {
        let parent = body["parent"].as_str().filter(|p| !p.is_empty());
        if let Some(p) = parent {
            if p == id {
                return Err(bad("A grid can't be inside itself"));
            }
            let into = seen_board(&st, &user, p).await?;
            require_writer(board_role(&st, &user, p).await?, "that grid")?;
            notes_hold_notes(&me.kind, &into.kind)?;
            // never a loop: the grid it goes into is not somewhere inside this one
            let mut up = Some(p.to_string());
            let mut steps = 0;
            while let Some(cur) = up {
                if cur == id {
                    return Err(bad("That grid is inside this one"));
                }
                steps += 1;
                if steps > 64 {
                    break;
                }
                up = sqlx::query_as::<_, (Option<String>,)>("select parent from grid_boards where id = $1").bind(&cur).fetch_optional(&st.db).await?.and_then(|r| r.0);
            }
        }
        sqlx::query("update grid_boards set parent = $2 where id = $1").bind(&id).bind(parent).execute(&st.db).await?;
    }
    sqlx::query("update grid_boards set updated_at = $2 where id = $1").bind(&id).bind(now_ms()).execute(&st.db).await?;
    Ok(Json(json!({ "board": board_json(&board_row(&st, &id).await?) })))
}

/// GET /api/boards/:id/members: who a restricted grid is for (an admin's to read and to set)
pub async fn members(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &id).await?;
    if user.role != "admin" {
        return Err(forbidden("Only an admin can see who a grid is restricted to"));
    }
    members_json(&st, &id).await
}
async fn members_json(st: &St, id: &str) -> Result<Json<Value>> {
    let (restricted,): (bool,) = sqlx::query_as("select restricted from grid_boards where id = $1").bind(id).fetch_one(&st.db).await?;
    let rows: Vec<(String,)> = sqlx::query_as("select email from grid_members where board_id = $1 order by email").bind(id).fetch_all(&st.db).await?;
    Ok(Json(json!({ "restricted": restricted, "members": rows.into_iter().map(|r| r.0).collect::<Vec<_>>() })))
}

/// POST /api/boards/:id/members { restricted?: bool, add?: [email], remove?: [email] }: an admin restricts a grid
/// to its people, opens it again, or puts someone on or takes them off. Whoever can no longer see the grid has
/// their windows on it closed at once, on every instance, and the next one is refused. The company's grid stays
/// open to everyone.
pub async fn set_members(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &id).await?;
    if user.role != "admin" {
        return Err(forbidden("Only an admin can change who a grid is restricted to"));
    }
    let list = |v: &Value, what: &str| -> Result<Vec<String>> {
        match v {
            Value::Null => Ok(vec![]),
            Value::Array(a) => a.iter().map(|m| m.as_str().map(|e| e.trim().to_lowercase()).filter(|e| e.contains('@') && e.len() <= 200).ok_or_else(|| bad(format!("{what}: a list of addresses")))).collect(),
            _ => Err(bad(format!("{what}: a list of addresses"))),
        }
    };
    let add = list(&body["add"], "add")?;
    let remove = list(&body["remove"], "remove")?;
    let restricted = match &body["restricted"] {
        Value::Null => None,
        Value::Bool(b) => Some(*b),
        _ => return Err(bad("restricted: true or false")),
    };
    if id == "company" && (restricted == Some(true) || !add.is_empty()) {
        return Err(bad("The company's grid is everyone's: it isn't restricted"));
    }
    let now = now_ms();
    let mut tx = st.db.begin().await?;
    if let Some(r) = restricted {
        sqlx::query("update grid_boards set restricted = $2 where id = $1").bind(&id).bind(r).execute(&mut *tx).await?;
    }
    for email in &add {
        sqlx::query("insert into grid_members (board_id, email, added_by, added_at) values ($1, $2, $3, $4) on conflict do nothing").bind(&id).bind(email).bind(&user.id).bind(now).execute(&mut *tx).await?;
    }
    for email in &remove {
        sqlx::query("delete from grid_members where board_id = $1 and email = $2").bind(&id).bind(email).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    // every window on it is asked again who it is for: those who may no longer see it are closed
    hub::publish(&st, json!({ "t": "grid-members", "board": id })).await;
    members_json(&st, &id).await
}

/// GET /api/boards/:id/export: the grid as one Yjs update, for someone who can see it (what its socket hands them
/// anyway). It is how a grid goes back to a Foundation server of its own with everything written here: applied to
/// the copy it came from, the two merge as any two windows do. Reads only.
pub async fn export(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let b = seen_board(&st, &user, &id).await?;
    let doc = load(&st, &id).await?.ok_or_else(|| not_found("No such grid"))?;
    Ok(Json(json!({ "id": id, "name": b.name, "kind": b.kind, "epoch": epoch_of(&doc), "update": base64::engine::general_purpose::STANDARD.encode(whole(&doc)) })))
}

/// POST /api/boards/:id/archive { confirm: true }: a grid out of every list, never deleted (gridarchive.ts). Its
/// row, its document and its files are kept, the grids inside it go up to where it was, and its sockets close.
/// Someone who can write it; the company's grid stays.
pub async fn archive(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let b = seen_board(&st, &user, &id).await?;
    require_writer(board_role(&st, &user, &id).await?, "this grid")?;
    if id == "company" {
        return Err(bad(format!("{} is the company's own grid: it isn't archived", b.name)));
    }
    if body["confirm"].as_bool() != Some(true) {
        return Err(bad("confirm: true required to archive a grid"));
    }
    let mut tx = st.db.begin().await?;
    sqlx::query("update grid_boards set parent = $2 where parent = $1 and archived_at is null").bind(&id).bind(&b.parent).execute(&mut *tx).await?;
    sqlx::query("update grid_boards set archived_at = $2 where id = $1").bind(&id).bind(now_ms()).execute(&mut *tx).await?;
    tx.commit().await?;
    // its windows close as for a change of who it is for (4001), never as a reset (4002): a reset tells the app to
    // delete the device's copy, and an archived grid comes back the same grid, with what that copy still holds
    hub::publish(&st, json!({ "t": "grid-members", "board": id })).await;
    Ok(Json(json!({ "archived": true })))
}

/// POST /api/boards/:id/restore: an archived grid back where it was, or at the top when that grid has gone
pub async fn restore(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let row: Option<(Option<String>,)> = sqlx::query_as("select parent from grid_boards where id = $1 and archived_at is not null").bind(&id).fetch_optional(&st.db).await?;
    let Some((parent,)) = row else { return Err(not_found("No such archived grid")) };
    if !can_see(&st, &user, &id).await? {
        return Err(not_found("No such archived grid"));
    }
    require_writer(board_role(&st, &user, &id).await?, "this grid")?;
    let parent = match parent {
        Some(p) => sqlx::query_as::<_, (String,)>("select id from grid_boards where id = $1 and archived_at is null").bind(&p).fetch_optional(&st.db).await?.map(|r| r.0),
        None => None,
    };
    sqlx::query("update grid_boards set archived_at = null, parent = $2, updated_at = $3 where id = $1").bind(&id).bind(parent).bind(now_ms()).execute(&st.db).await?;
    Ok(Json(json!({ "restored": true })))
}

/// GET /api/grids/archived: the archived grids this person can see, newest first, for Restore
pub async fn archived(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let rows: Vec<(String, String, String, i64)> = sqlx::query_as("select id, name, kind, archived_at from grid_boards where archived_at is not null order by archived_at desc limit 200").fetch_all(&st.db).await?;
    let mut grids = Vec::new();
    for (id, name, kind, at) in rows {
        if can_see(&st, &user, &id).await? {
            grids.push(json!({ "id": id, "name": name, "kind": kind, "archivedAt": at }));
        }
    }
    Ok(Json(json!({ "grids": grids })))
}

/// GET /api/boards/:id/epoch: which grid this is, so a device's copy only joins the grid it came from
pub async fn epoch(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &id).await?;
    let (epoch,): (String,) = sqlx::query_as("select epoch from grid_boards where id = $1").bind(&id).fetch_one(&st.db).await?;
    Ok(Json(json!({ "epoch": epoch })))
}

async fn people_of(st: &St, board: &str) -> Result<Value> {
    let set: HashMap<String, String> = sqlx::query_as::<_, (String, String)>("select user_id, role from grid_roles where board_id = $1").bind(board).fetch_all(&st.db).await?.into_iter().collect();
    let users: Vec<User> = sqlx::query_as("select id, email, name, color, role from users order by name").fetch_all(&st.db).await?;
    let mut people = Vec::with_capacity(users.len());
    for u in &users {
        let account = account_role(&u.role);
        let role = if account == Role::Admin { Role::Admin } else { set.get(&u.id).map(|r| account_role(r)).filter(|r| *r != Role::Admin).unwrap_or(account) };
        if !can_see(st, u, board).await? {
            continue;
        }
        people.push(json!({ "id": u.id, "name": u.name, "email": u.email, "color": u.color, "role": role.word(), "account": account.word(), "onBoard": set.contains_key(&u.id) }));
    }
    Ok(json!(people))
}

/// GET /api/boards/:id/people: everyone who can sign in, with their role on this grid
pub async fn people(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &id).await?;
    Ok(Json(json!({ "people": people_of(&st, &id).await? })))
}

/// POST /api/boards/:id/people { userId, role: member | viewer | null }: an admin sets (or clears) a person's role here
pub async fn set_role(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let by = require_user(&st, &headers).await?;
    board_row(&st, &id).await?;
    if by.role != "admin" {
        return Err(forbidden("Only an admin can change who may edit a board"));
    }
    let user_id = body["userId"].as_str().ok_or_else(|| bad("userId and role (member, viewer or null) required"))?;
    let role = match &body["role"] {
        Value::Null => None,
        Value::String(s) if s == "member" || s == "viewer" => Some(s.as_str()),
        _ => return Err(bad("userId and role (member, viewer or null) required")),
    };
    if sqlx::query_as::<_, (String,)>("select id from users where id = $1").bind(user_id).fetch_optional(&st.db).await?.is_none() {
        return Err(not_found("no such person"));
    }
    match role {
        None => {
            sqlx::query("delete from grid_roles where board_id = $1 and user_id = $2").bind(&id).bind(user_id).execute(&st.db).await?;
        }
        Some(r) => {
            sqlx::query("insert into grid_roles (board_id, user_id, role, set_by, set_at) values ($1, $2, $3, $4, $5) on conflict (board_id, user_id) do update set role = excluded.role, set_by = excluded.set_by, set_at = excluded.set_at")
                .bind(&id)
                .bind(user_id)
                .bind(r)
                .bind(&by.id)
                .bind(now_ms())
                .execute(&st.db)
                .await?;
        }
    }
    // their sockets on this grid close, on every instance, and come back under the new role
    hub::publish(&st, json!({ "t": "grid-role", "board": id, "user": user_id })).await;
    Ok(Json(json!({ "people": people_of(&st, &id).await? })))
}

/// GET /api/boards/:id/presence: who has this grid open now, by account
pub async fn presence(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &id).await?;
    let rows: Vec<(String, String, String)> = sqlx::query_as("select distinct u.id, u.name, u.color from grid_online o join users u on u.id = o.user_id where o.board_id = $1 and o.seen_at > $2 order by u.name").bind(&id).bind(now_ms() - hub::ONLINE_MS).fetch_all(&st.db).await?;
    Ok(Json(json!({ "people": rows.iter().map(|r| json!({ "id": r.0, "name": r.1, "color": r.2 })).collect::<Vec<_>>() })))
}

/// POST /api/boards/import { name, update (base64 of a Yjs update), id?, request_id }: an admin brings a grid in
/// from a Foundation server (scripts/seed-chatserver.mjs). It makes a grid; it never writes over one that exists.
pub async fn import(State(st): State<St>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    if user.role != "admin" {
        return Err(forbidden("Only an admin can bring a grid in"));
    }
    let request_id: String = body["request_id"].as_str().filter(|r| !r.is_empty()).ok_or_else(|| bad("request_id required"))?.chars().take(120).collect();
    if let Some((id,)) = sqlx::query_as::<_, (String,)>("select id from grid_boards where request_id = $1 and created_by = $2").bind(&request_id).bind(&user.id).fetch_optional(&st.db).await? {
        return Ok(Json(json!({ "id": id, "existing": true })));
    }
    let name = clean_name(&body["name"]).ok_or_else(|| bad("name required"))?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(body["update"].as_str().unwrap_or("")).map_err(|_| bad("update: the grid as a base64 Yjs update"))?;
    if bytes.is_empty() || bytes.len() > IMPORT_MAX {
        return Err(http(StatusCode::PAYLOAD_TOO_LARGE, format!("A grid brought in this way is at most {} MB.", IMPORT_MAX / 1024 / 1024)));
    }
    // read as untrusted: it must be a Yjs update, and what is kept is this server's own encoding of it
    let update = Update::decode_v1(&bytes).map_err(|_| bad("update: not a grid (a Yjs update was expected)"))?;
    let doc = Doc::new();
    doc.transact_mut().apply_update(update).map_err(|_| bad("update: not a grid (it could not be read)"))?;
    // the grid keeps its own epoch, so the devices that held it go on with it; one without gets a new one
    let epoch = match epoch_of(&doc) {
        Some(e) => e,
        None => {
            let e = new_id("ep");
            let meta = doc.get_or_insert_map("meta");
            meta.insert(&mut doc.transact_mut(), "epoch", e.as_str());
            e
        }
    };
    // a grid with no section is never taken: the first window to open it would fill it from its own screen
    if section_count(&doc) == 0 {
        return Err(bad("update: a grid with no sections can't be brought in"));
    }
    let media = crate::grid_media::References::new(&doc);
    let imported = history::read_import(&doc, &epoch, &body["history"], &media)?;
    if body.get("media").is_some() || body.get("history").is_some() {
        media.validate(&body["media"])?;
    }
    let id = match body["id"].as_str().filter(|s| !s.is_empty()) {
        Some(s) if s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') => s.to_string(),
        Some(_) => return Err(bad("id: letters, digits, _ and - only")),
        None => new_id("b"),
    };
    let now = now_ms();
    let kind = if body["kind"].as_str() == Some("deck") { "deck" } else { "grid" };
    // a grid that was restricted where it came from stays so: `members` are the addresses of the people on it
    // (an empty list with `restricted` leaves it to admins alone); nothing brought in is opened wider than it was
    let emails = |v: &Value, what: &str| -> Result<Vec<String>> {
        match v {
            Value::Null => Ok(vec![]),
            Value::Array(a) => a.iter().map(|m| m.as_str().map(|e| e.trim().to_lowercase()).filter(|e| e.contains('@') && e.len() <= 200).ok_or_else(|| bad(format!("{what}: a list of addresses")))).collect(),
            _ => Err(bad(format!("{what}: a list of addresses"))),
        }
    };
    let members = emails(&body["members"], "members")?;
    // the people who could only read it where it came from read only here too, by the same addresses
    let viewers = emails(&body["viewers"], "viewers")?;
    let restricted = body["restricted"].as_bool().unwrap_or(false) || !members.is_empty();
    // the company's grid is made empty the first time anyone looks: one nobody has written to gives way to the one
    // brought in; any other grid that exists is never written over
    let mut tx = st.db.begin().await?;
    /// who made it, when it was first written to, when it was archived, how many updates wait in its log
    type There = (Option<String>, Option<i64>, Option<i64>, i64, String);
    let there: Option<There> =
        sqlx::query_as("select created_by, written_at, archived_at, (select count(*) from grid_updates where board_id = $1), epoch from grid_boards where id = $1 for update").bind(&id).fetch_optional(&mut *tx).await?;
    if let Some((made_by, written, archived, log, original_epoch)) = there {
        // only the company's own grid, as this server made it and with nothing ever written to it, gives way
        let untouched = id == "company" && made_by.is_none() && written.is_none() && archived.is_none() && log == 0 && original_epoch != epoch;
        if !untouched {
            return Err(http(StatusCode::CONFLICT, "That grid is already on this server. Bringing a grid in never writes over one."));
        }
        sqlx::query("update grid_boards set name = $2, kind = $3, epoch = $4, doc = $5, created_by = $6, request_id = $7, updated_at = $8, restricted = $9 where id = $1").bind(&id).bind(&name).bind(kind).bind(&epoch).bind(whole(&doc)).bind(&user.id).bind(&request_id).bind(now).bind(restricted).execute(&mut *tx).await?;
    } else {
        sqlx::query("insert into grid_boards (id, name, kind, folder, epoch, doc, created_by, request_id, created_at, updated_at, restricted) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10)").bind(&id).bind(&name).bind(kind).bind(clean_folder(&body["folder"])).bind(&epoch).bind(whole(&doc)).bind(&user.id).bind(&request_id).bind(now).bind(restricted).execute(&mut *tx).await?;
    }
    if restricted {
        // the admin who brought it in is on it; with nobody else named it is theirs and the other admins' alone
        for email in members.iter().chain(std::iter::once(&user.email.to_lowercase())) {
            sqlx::query("insert into grid_members (board_id, email, added_by, added_at) values ($1, $2, $3, $4) on conflict do nothing").bind(&id).bind(email).bind(&user.id).bind(now).execute(&mut *tx).await?;
        }
    }
    for email in &viewers {
        sqlx::query("insert into grid_email_roles (board_id, email, role) values ($1, $2, 'viewer') on conflict (board_id, email) do update set role = 'viewer'").bind(&id).bind(email).execute(&mut *tx).await?;
    }
    crate::grid_media::attach(&mut tx, &user, &id, &request_id, &body["media"]).await?;
    history::install(&mut tx, &id, &epoch, imported).await?;
    tx.commit().await?;
    // a window already on the grid that gave way holds the old one: it closes and opens the one brought in
    hub::publish(&st, json!({ "t": "grid-reset", "board": id })).await;
    Ok(Json(json!({ "id": id, "epoch": epoch, "restricted": restricted })))
}

// ---------- the socket ----------

enum Out_ {
    Bin(Vec<u8>),
    Close(u16, &'static str),
}

struct GridConn {
    user_id: String,
    /// the session this socket was opened with (its hash)
    session: Option<String>,
    tx: mpsc::UnboundedSender<Out_>,
    /// asked to check again now (events may have been missed): its `run` hears this
    ask: Arc<tokio::sync::Notify>,
}

#[derive(Default)]
struct BoardLive {
    conns: HashMap<String, GridConn>,
    /// the last row of the log passed on, and the rows passed on lately (each look overlaps the one before)
    cursor: i64,
    seen: VecDeque<(i64, i64)>,
    /// each window's cursor and name as last heard: client id → (clock, state, the socket it came through)
    awareness: HashMap<u64, (u64, String, String)>,
    reading: Arc<tokio::sync::Mutex<()>>,
}

/// the sockets this instance holds, grid by grid
#[derive(Default)]
pub struct Live {
    boards: Mutex<HashMap<String, BoardLive>>,
    huddles: huddles::Sockets,
}
impl Live {
    pub fn count(&self) -> usize {
        self.boards.lock().expect("grids").values().map(|b| b.conns.len()).sum()
    }
}

#[derive(Deserialize)]
pub struct SyncQuery {
    ticket: Option<String>,
    epoch: Option<String>,
}

/// what a sync socket may do (boards.ts syncAccess): a copy of a grid made again since is refused; a client that
/// doesn't say which grid it holds, or a viewer, reads
fn sync_access(said: Option<&str>, epoch: &str, writer: bool) -> Option<bool> {
    match said {
        Some(s) if !s.is_empty() && s != epoch => None,
        None => Some(false),
        _ => Some(writer),
    }
}

/// GET /sync/:board (upgrade): the grid's live socket
pub async fn upgrade(State(st): State<St>, headers: HeaderMap, Path(board): Path<String>, Query(q): Query<SyncQuery>, ws: WebSocketUpgrade) -> Result<Response> {
    let (user, session) = match &q.ticket {
        Some(t) => spend_ticket(&st, t, &format!("/sync/{board}")).await?.ok_or_else(|| http(StatusCode::UNAUTHORIZED, "This socket's ticket is used or expired."))?,
        None => (require_user(&st, &headers).await?, crate::auth::session_hash(&headers)),
    };
    seen_board(&st, &user, &board).await?;
    let role = board_role(&st, &user, &board).await?;
    let (epoch,): (String,) = sqlx::query_as("select epoch from grid_boards where id = $1").bind(&board).fetch_one(&st.db).await?;
    let access = sync_access(q.epoch.as_deref(), &epoch, role != Role::Viewer);
    huddles::reap(&st, &board).await?;
    Ok(ws.max_message_size(UPDATE_MAX).max_frame_size(UPDATE_MAX).on_upgrade(move |socket| run(st, user, session, board, epoch, access, socket)))
}

/// how often a socket's person is asked for again as it lives
const RECHECK: std::time::Duration = std::time::Duration::from_secs(25);

/// what a socket is found to be when it is asked again
#[derive(PartialEq, Debug)]
enum Standing {
    /// as when it opened
    Good,
    /// its session ended, the grid is no longer its person's to see, or (a writer) to write: close 4001
    Gone,
    /// the grid was made again since it opened (one brought in): close 4002
    Reset,
    /// the database did not answer
    Unknown,
}

/// Is this socket still what it was when it opened: its session not ended, the grid the same grid (its epoch), still
/// visible to its person, and (for a writer) still theirs to write.
async fn standing(st: &St, user: &User, session: Option<&str>, board: &str, epoch: &str, writer: bool) -> Standing {
    let now = match crate::auth::still_signed_in(st, &user.id, session).await {
        Ok(Some(u)) => u,
        Ok(None) => return Standing::Gone,
        Err(_) => return Standing::Unknown,
    };
    match sqlx::query_as::<_, (String,)>("select epoch from grid_boards where id = $1").bind(board).fetch_optional(&st.db).await {
        Ok(Some((e,))) if e == epoch => {}
        Ok(Some(_)) => return Standing::Reset,
        Ok(None) => return Standing::Gone,
        Err(_) => return Standing::Unknown,
    }
    match seen_board(st, &now, board).await {
        Ok(_) => {}
        Err(crate::error::Error::Db(_)) => return Standing::Unknown,
        Err(_) => return Standing::Gone,
    }
    if !writer {
        return Standing::Good;
    }
    match board_role(st, &now, board).await {
        Ok(Role::Viewer) => Standing::Gone,
        Ok(_) => Standing::Good,
        Err(_) => Standing::Unknown,
    }
}

async fn run(st: St, user: User, session: Option<String>, board: String, epoch: String, access: Option<bool>, socket: WebSocket) {
    let (mut sink, mut stream) = socket.split();
    let Some(writer) = access else {
        let _ = sink.send(Message::Close(Some(CloseFrame { code: CLOSE_RESET, reason: "this board was reset".into() }))).await;
        return;
    };
    let conn_id = new_id("gc");
    let (tx, mut rx) = mpsc::unbounded_channel::<Out_>();
    let ask = Arc::new(tokio::sync::Notify::new());
    // join the grid's sockets first, so nothing written from here on is missed; then say where the grid stands
    let known: Vec<(u64, u64, String)> = {
        let top: i64 = sqlx::query_as::<_, (Option<i64>,)>("select max(seq) from grid_updates where board_id = $1").bind(&board).fetch_one(&st.db).await.ok().and_then(|r| r.0).unwrap_or(0);
        let mut boards = st.grids.boards.lock().expect("grids");
        let live = boards.entry(board.clone()).or_default();
        if live.conns.is_empty() {
            live.cursor = top;
        }
        live.conns.insert(conn_id.clone(), GridConn { user_id: user.id.clone(), session: session.clone(), tx: tx.clone(), ask: ask.clone() });
        live.awareness.iter().filter(|(_, v)| v.1 != "null").map(|(id, v)| (*id, v.0, v.1.clone())).collect()
    };
    let _ = sqlx::query("insert into grid_online (conn_id, board_id, user_id, seen_at) values ($1, $2, $3, $4) on conflict (conn_id) do update set seen_at = excluded.seen_at").bind(&conn_id).bind(&board).bind(&user.id).bind(now_ms()).execute(&st.db).await;
    match load(&st, &board).await {
        Ok(Some(doc)) => {
            let sv = doc.transact().state_vector().encode_v1();
            let _ = tx.send(Out_::Bin(sync_message(SYNC_STEP1, &sv)));
        }
        _ => {
            let _ = tx.send(Out_::Close(CLOSE_FAILED, "the grid could not be read"));
        }
    }
    if !known.is_empty() {
        let _ = tx.send(Out_::Bin(awareness_message(&awareness_update(&known))));
    }

    let writer_task = tokio::spawn(async move {
        while let Some(out) = rx.recv().await {
            match out {
                Out_::Bin(b) => {
                    if sink.send(Message::Binary(b.into())).await.is_err() {
                        break;
                    }
                }
                Out_::Close(code, reason) => {
                    let _ = sink.send(Message::Close(Some(CloseFrame { code, reason: reason.into() }))).await;
                    break;
                }
            }
        }
    });

    // The socket is asked again every 25 s whether it hears from the window or not (it used to be asked only when
    // the window sent something, so a window that only read was never asked): in case the event that closes it was
    // missed, someone whose session ended, who may no longer see the grid, or no longer write it, does not go on
    // with what they had when it opened.
    // It is also asked at once when this instance may have missed events (`ask`: hub.rs caught_up), and a change it
    // sends is checked as it is kept (below). Not knowing is not a yes for long: asked twice running without an
    // answer, the socket closes (1011) and the app comes back through the door.
    let mut recheck = tokio::time::interval_at(tokio::time::Instant::now() + RECHECK, RECHECK);
    let mut unknown = 0;
    loop {
        let msg = tokio::select! {
            m = stream.next() => match m { Some(Ok(m)) => m, _ => break },
            _ = async { tokio::select! { _ = recheck.tick() => {}, _ = ask.notified() => {} } } => {
                let _ = sqlx::query("update grid_online set seen_at = $2 where conn_id = $1").bind(&conn_id).bind(now_ms()).execute(&st.db).await;
                match standing(&st, &user, session.as_deref(), &board, &epoch, writer).await {
                    Standing::Good => unknown = 0,
                    Standing::Gone => {
                        let _ = tx.send(Out_::Close(CLOSE_ROLE, "role changed"));
                        break;
                    }
                    Standing::Reset => {
                        let _ = tx.send(Out_::Close(CLOSE_RESET, "this board was reset"));
                        break;
                    }
                    Standing::Unknown => {
                        unknown += 1;
                        if unknown >= 2 {
                            let _ = tx.send(Out_::Close(CLOSE_FAILED, "could not be checked"));
                            break;
                        }
                    }
                }
                continue;
            }
        };
        let data = match msg {
            Message::Binary(b) => b,
            Message::Close(_) => break,
            _ => continue,
        };
        let mut at = 0;
        match read_var(&data, &mut at) {
            Some(MSG_SYNC) => {
                let Some(kind) = read_var(&data, &mut at) else { continue };
                let Some(body) = read_bytes(&data, &mut at) else { continue };
                match kind {
                    // what this window lacks: the grid's difference from what it says it has
                    SYNC_STEP1 => {
                        let Ok(sv) = StateVector::decode_v1(body) else { continue };
                        // a grid that can't be read is never answered with silence: the window would wait as
                        // "connecting" for good. It closes and comes back.
                        let Ok(Some(doc)) = load(&st, &board).await else {
                            let _ = tx.send(Out_::Close(CLOSE_FAILED, "the grid could not be read"));
                            break;
                        };
                        let diff = doc.transact().encode_diff_v1(&sv);
                        let _ = tx.send(Out_::Bin(sync_message(SYNC_STEP2, &diff)));
                    }
                    // a change (or, answering our step 1, everything we lacked): a viewer's is dropped
                    SYNC_STEP2 | SYNC_UPDATE if writer => {
                        // an update with nothing in it is two zero bytes: nothing to keep
                        if body.len() <= 2 || !is_update(body) {
                            continue;
                        }
                        // a change that wasn't kept is never passed over: the window would go on saying "live"
                        // with an edit the server doesn't have. The socket closes (1011), the app shows the grid
                        // as not connected with changes waiting, and its next handshake sends what is missing.
                        // A change is kept only from a socket that is, now, what it was when it opened: asked as the
                        // change arrives, not on the strength of what was true at the last look. One whose person
                        // was taken off the grid or made view-only, or whose session ended, keeps nothing (4001);
                        // one that holds the grid as it was before another was brought in over it keeps nothing
                        // in the new one (4002: its copy is set aside, as at the door).
                        match standing(&st, &user, session.as_deref(), &board, &epoch, true).await {
                            Standing::Good => {}
                            Standing::Gone => {
                                let _ = tx.send(Out_::Close(CLOSE_ROLE, "role changed"));
                                break;
                            }
                            Standing::Reset => {
                                let _ = tx.send(Out_::Close(CLOSE_RESET, "this board was reset"));
                                break;
                            }
                            Standing::Unknown => {
                                let _ = tx.send(Out_::Close(CLOSE_FAILED, "the change could not be kept"));
                                break;
                            }
                        }
                        match store(&st, &board, &epoch, &conn_id, &user.id, body).await {
                            Ok(true) => {}
                            // the grid was made again between the look and the write
                            Ok(false) => {
                                let _ = tx.send(Out_::Close(CLOSE_RESET, "this board was reset"));
                                break;
                            }
                            Err(e) => {
                                eprintln!("grid update {board}: {e}");
                                let _ = tx.send(Out_::Close(CLOSE_FAILED, "the change could not be kept"));
                                break;
                            }
                        }
                    }
                    _ => {}
                }
            }
            Some(MSG_AWARENESS) => {
                let Some(update) = read_bytes(&data, &mut at) else { continue };
                if update.len() > AWARENESS_MAX || awareness_entries(update).is_none() {
                    continue;
                }
                let d = base64::engine::general_purpose::STANDARD.encode(update);
                hub::publish(&st, json!({ "t": "grid-aw", "board": board, "conn": conn_id, "d": d })).await;
            }
            _ => {}
        }
    }

    // gone: its cursors leave with it, here and on every instance
    let left: Vec<(u64, u64, String)> = {
        let mut boards = st.grids.boards.lock().expect("grids");
        let mut left = Vec::new();
        if let Some(live) = boards.get_mut(&board) {
            live.conns.remove(&conn_id);
            for (id, v) in live.awareness.iter() {
                if v.2 == conn_id && v.1 != "null" {
                    left.push((*id, v.0 + 1, "null".to_string()));
                }
            }
            if live.conns.is_empty() {
                boards.remove(&board);
            }
        }
        left
    };
    // what is still queued for this window goes out first (the close frame that says why it is closing, above all):
    // cut off here, the app saw a dropped line where it should have read a code
    drop(tx);
    let mut writer_task = writer_task;
    if tokio::time::timeout(std::time::Duration::from_secs(2), &mut writer_task).await.is_err() {
        writer_task.abort();
    }
    let _ = sqlx::query("delete from grid_online where conn_id = $1").bind(&conn_id).execute(&st.db).await;
    if !left.is_empty() {
        let d = base64::engine::general_purpose::STANDARD.encode(awareness_update(&left));
        hub::publish(&st, json!({ "t": "grid-aw", "board": board, "conn": conn_id, "d": d })).await;
    }
}

/// Keep one update in the grid's log and tell every instance. One writer at a time per grid (the grid's row is
/// locked), so the update is checked against the grid exactly as it stands: a change to a map only the server writes
/// is followed, in the same transaction, by what puts it back. Nothing is written into an archived grid.
/// `epoch` is the grid the socket opened: under the row's lock, a grid that has been made again since (one brought
/// in over it) takes nothing from it, and `false` is returned.
async fn store(st: &St, board: &str, epoch: &str, conn: &str, user: &str, update: &[u8]) -> Result<bool> {
    let now = now_ms();
    let mut tx = st.db.begin().await?;
    let held: Option<(String,)> = sqlx::query_as("select epoch from grid_boards where id = $1 and archived_at is null for update").bind(board).fetch_optional(&mut *tx).await?;
    match held {
        None => return Err(not_found("No such grid")),
        Some((now_epoch,)) if now_epoch != epoch => return Ok(false),
        Some(_) => {}
    }
    let Some((doc, _)) = read_grid(&mut *tx, board).await? else { return Err(not_found("No such grid")) };
    let capture = history::Capture::begin(&mut tx, board, &doc).await?;
    let back = guard(&doc, update);
    let closed = huddles::invalid_rooms(&doc);
    let (seq,): (i64,) = sqlx::query_as("insert into grid_updates (board_id, conn_id, user_id, data, at) values ($1, $2, $3, $4, $5) returning seq").bind(board).bind(conn).bind(user).bind(update).bind(now).fetch_one(&mut *tx).await?;
    let mut seqs = vec![seq];
    if let Some(back) = back {
        // the server's own row (no socket, no person): it reaches every window, the sender's too
        let (seq,): (i64,) = sqlx::query_as("insert into grid_updates (board_id, conn_id, user_id, data, at) values ($1, '', null, $2, $3) returning seq").bind(board).bind(back).bind(now).fetch_one(&mut *tx).await?;
        seqs.push(seq);
        eprintln!("grid {board}: a change to a server-kept map from a socket was put back");
    }
    for portal in &closed {
        sqlx::query("delete from grid_huddles where board_id=$1 and epoch=$2 and portal=$3")
            .bind(board).bind(epoch).bind(portal).execute(&mut *tx).await?;
        if let Some(bytes) = huddles::clear(&doc, portal, now) {
            let seq = sqlx::query_scalar("insert into grid_updates(board_id,conn_id,user_id,data,at) values ($1,'',null,$2,$3) returning seq")
                .bind(board).bind(bytes).bind(now).fetch_one(&mut *tx).await?;
            seqs.push(seq);
        }
    }
    capture.commit(&mut tx, board, &doc, Some(user)).await?;
    sqlx::query("update grid_boards set written_at = $2 where id = $1 and written_at is null").bind(board).bind(now).execute(&mut *tx).await?;
    sqlx::query("update grid_boards set updated_at = $2 where id = $1 and updated_at < $2 - 5000").bind(board).bind(now).execute(&mut *tx).await?;
    tx.commit().await?;
    for portal in closed {
        hub::publish(st, json!({"t":"huddle","room":format!("{board}/{portal}/{epoch}"),"body":{"t":"room-closed"}})).await;
    }
    for seq in seqs {
        hub::publish(st, json!({ "t": "grid", "board": board, "seq": seq })).await;
    }
    Ok(true)
}

/// This instance may have missed events (its line to the database dropped, or has only now come up). Every grid
/// with a socket here is sent whole, as one update: rows written during the gap may already be folded into the
/// grid and gone from the log, so the log alone cannot say what was missed (a Yjs update a window already has
/// changes nothing in it). And every socket is asked again where it stands, since the event that would have closed
/// it (taken off the grid, signed out, the grid made again) may be among those lost.
pub async fn resync(st: &St) {
    let boards: Vec<String> = st.grids.boards.lock().expect("grids").keys().cloned().collect();
    for board in boards {
        let reading = {
            let boards = st.grids.boards.lock().expect("grids");
            let Some(live) = boards.get(&board) else { continue };
            live.reading.clone()
        };
        let _guard = reading.lock().await;
        // the grid and the newest row of its log, as one moment
        let read = async {
            let mut tx = st.db.begin().await?;
            sqlx::query("set transaction isolation level repeatable read").execute(&mut *tx).await?;
            let top: (Option<i64>,) = sqlx::query_as("select max(seq) from grid_updates where board_id = $1").bind(&board).fetch_one(&mut *tx).await?;
            let grid = read_grid(&mut *tx, &board).await?;
            Ok::<_, crate::error::Error>((top.0.unwrap_or(0), grid))
        };
        let read = read.await;
        let mut boards = st.grids.boards.lock().expect("grids");
        let Some(live) = boards.get_mut(&board) else { continue };
        match read {
            Ok((top, Some((doc, _)))) => {
                let msg = sync_message(SYNC_UPDATE, &whole(&doc));
                live.cursor = live.cursor.max(top);
                for c in live.conns.values() {
                    let _ = c.tx.send(Out_::Bin(msg.clone()));
                    let _ = c.tx.send(Out_::Bin(timeline_message(now_ms())));
                    c.ask.notify_one();
                }
            }
            // unreadable, or gone: its windows come back through the door
            _ => {
                for c in live.conns.values() {
                    let _ = c.tx.send(Out_::Close(CLOSE_FAILED, "the grid could not be read"));
                }
            }
        }
    }
}

/// a session ended: the grid sockets it opened here close (the app comes back, and is asked to sign in)
pub fn session_ended(st: &St, session: &str) {
    let boards = st.grids.boards.lock().expect("grids");
    for live in boards.values() {
        for c in live.conns.values().filter(|c| c.session.as_deref() == Some(session)) {
            let _ = c.tx.send(Out_::Close(CLOSE_ROLE, "signed out"));
        }
    }
}

/// an event about a grid, on this instance: pass on what its sockets haven't had (hub.rs calls this)
pub async fn deliver(st: &St, v: &Value) -> Result<()> {
    let Some(board) = v["board"].as_str() else { return Ok(()) };
    match v["t"].as_str() {
        Some("grid") => {
            let reading = {
                let boards = st.grids.boards.lock().expect("grids");
                let Some(live) = boards.get(board) else { return Ok(()) };
                live.reading.clone()
            };
            // one reader at a time per grid, so rows leave in order
            let _guard = reading.lock().await;
            let now = now_ms();
            let cursor = {
                let boards = st.grids.boards.lock().expect("grids");
                let Some(live) = boards.get(board) else { return Ok(()) };
                live.cursor
            };
            let rows: Vec<(i64, String, Vec<u8>)> = sqlx::query_as("select seq, conn_id, data from grid_updates where board_id = $1 and (seq > $2 or at > $3) order by seq").bind(board).bind(cursor).bind(now - OVERLAP_MS).fetch_all(&st.db).await?;
            let mut boards = st.grids.boards.lock().expect("grids");
            let Some(live) = boards.get_mut(board) else { return Ok(()) };
            while live.seen.front().is_some_and(|s| s.1 < now - 2 * OVERLAP_MS) {
                live.seen.pop_front();
            }
            let mut changed = false;
            for (seq, from, data) in rows {
                if live.seen.iter().any(|s| s.0 == seq) {
                    continue;
                }
                live.seen.push_back((seq, now));
                changed = true;
                live.cursor = live.cursor.max(seq);
                let msg = sync_message(SYNC_UPDATE, &data);
                for (id, c) in live.conns.iter() {
                    if *id != from {
                        let _ = c.tx.send(Out_::Bin(msg.clone()));
                    }
                }
            }
            if changed {
                let nudge = timeline_message(now);
                for c in live.conns.values() {
                    let _ = c.tx.send(Out_::Bin(nudge.clone()));
                }
            }
        }
        Some("grid-aw") => {
            let Ok(update) = base64::engine::general_purpose::STANDARD.decode(v["d"].as_str().unwrap_or("")) else { return Ok(()) };
            let Some(entries) = awareness_entries(&update) else { return Ok(()) };
            let from = v["conn"].as_str().unwrap_or("");
            let mut boards = st.grids.boards.lock().expect("grids");
            let Some(live) = boards.get_mut(board) else { return Ok(()) };
            for (id, clock, state) in entries {
                let newer = live.awareness.get(&id).is_none_or(|old| clock >= old.0);
                if newer {
                    live.awareness.insert(id, (clock, state, from.to_string()));
                }
            }
            let msg = awareness_message(&update);
            for (id, c) in live.conns.iter() {
                if id != from {
                    let _ = c.tx.send(Out_::Bin(msg.clone()));
                }
            }
        }
        // a role changed: that person's sockets here close and come back under it
        Some("grid-role") => {
            let user = v["user"].as_str().unwrap_or("");
            let boards = st.grids.boards.lock().expect("grids");
            if let Some(live) = boards.get(board) {
                for c in live.conns.values().filter(|c| c.user_id == user) {
                    let _ = c.tx.send(Out_::Close(CLOSE_ROLE, "role changed"));
                }
            }
        }
        // who the grid is for changed: every window on it comes back and is asked again (an outsider's is refused)
        Some("grid-members") => {
            let boards = st.grids.boards.lock().expect("grids");
            if let Some(live) = boards.get(board) {
                for c in live.conns.values() {
                    let _ = c.tx.send(Out_::Close(CLOSE_ROLE, "role changed"));
                }
            }
        }
        // the grid was made again (one brought in): every socket on the old one closes
        Some("grid-reset") => {
            let boards = st.grids.boards.lock().expect("grids");
            if let Some(live) = boards.get(board) {
                for c in live.conns.values() {
                    let _ = c.tx.send(Out_::Close(CLOSE_RESET, "this board was reset"));
                }
            }
        }
        _ => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn varints_round_trip() {
        for n in [0u64, 1, 127, 128, 300, 16_384, u32::MAX as u64, u64::MAX] {
            let mut b = Vec::new();
            write_var(&mut b, n);
            let mut at = 0;
            assert_eq!(read_var(&b, &mut at), Some(n));
            assert_eq!(at, b.len());
        }
        // cut short, or longer than a u64: nothing, never a panic
        assert_eq!(read_var(&[0x80], &mut 0), None);
        assert_eq!(read_var(&[0xff; 12], &mut 0), None);
        assert_eq!(read_bytes(&[5, 1, 2], &mut 0), None);
    }

    #[test]
    fn awareness_round_trips_and_refuses_nonsense() {
        let e = vec![(7u64, 3u64, "{\"name\":\"Ada\"}".to_string()), (9, 1, "null".to_string())];
        assert_eq!(awareness_entries(&awareness_update(&e)), Some(e));
        assert_eq!(awareness_entries(&[2, 1]), None);
    }

    #[test]
    fn a_copy_of_a_grid_made_again_is_refused() {
        assert_eq!(sync_access(Some("ep_a"), "ep_a", true), Some(true));
        assert_eq!(sync_access(Some("ep_a"), "ep_a", false), Some(false));
        assert_eq!(sync_access(Some(""), "ep_a", true), Some(true));
        assert_eq!(sync_access(None, "ep_a", true), Some(false));
        assert_eq!(sync_access(Some("ep_old"), "ep_a", true), None);
    }

    #[test]
    fn a_fresh_grid_carries_its_epoch_and_a_bad_row_costs_only_itself() {
        let (doc, epoch) = fresh_doc("grid");
        assert_eq!(section_count(&doc_from(&doc, &[])), 1, "a new grid has its first section, laid by the server");
        assert_eq!(section_count(&doc_from(&fresh_doc("deck").0, &[])), 3);
        let again = doc_from(&doc, &[vec![9, 9, 9, 9], Vec::new()]);
        assert_eq!(epoch_of(&again), Some(epoch));
        assert!(is_update(&doc));
        assert!(!is_update(&[9, 9, 9, 9]));
    }
}
