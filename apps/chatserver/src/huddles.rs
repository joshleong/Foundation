//! Native Foundation grid huddles. WebRTC runs between the clients. A live room holds the roster and a
//! bounded transcript for late arrivals. A room's notifications are routed by grid, panel AND epoch, then
//! by socket id for signaling. Neither SDP nor ICE candidates go into a table or the grid document.

use super::*;
use crate::error::Error;
use base64::engine::general_purpose::STANDARD;
use serde::Serialize;
use sqlx::types::Json as DbJson;

#[path = "huddle_agents.rs"]
mod agents;
#[path = "huddle_council.rs"]
mod council_turn;
#[path = "huddle_history.rs"]
pub mod history;
#[path = "huddle_restore.rs"]
pub mod restore;
pub(super) use restore::restore_offer;

const MAX_FRAME: usize = 128 * 1024;
pub(super) const EXPIRED_MS: i64 = 75_000;
const MAX_PEERS: usize = 64;
const ROTATE_AFTER_MS: u64 = 235_000;
// Allow 20s of jitter after the 25s check and 30s for handoff before the 75s seat expiry.
const LEASE_AFTER_MS: u64 = 45_000;
const REJOIN_GRACE: std::time::Duration = std::time::Duration::from_secs(8);
const REMOVED: &str = "This huddle was removed.";
const PRIVATE: &str = "Open this meeting on its original Foundation server.";
const READ_ONLY: &str = "You need edit access to join this Grid huddle.";

fn id_ok(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

pub fn ticket_path(path: &str) -> bool {
    path.strip_prefix("/huddle/")
        .and_then(|p| p.split_once('/'))
        .is_some_and(|(board, portal)| id_ok(board) && id_ok(portal))
}

#[derive(Clone)]
struct Room {
    board: String,
    portal: String,
    epoch: String,
}

impl Room {
    fn key(&self) -> String {
        format!("{}/{}/{}", self.board, self.portal, self.epoch)
    }
    fn packet(&self, body: Value, skip: Option<&str>) -> Value {
        json!({"t":"huddle","room":self.key(),"skip":skip,"body":body})
    }
}

// Private invitations and ChatForm membership are checked on the server where that meeting lives.
// Never turn an imported private card, a channel mirror or a transcript into a second public room.
fn panel(doc: &Doc, portal: &str) -> Result<Value> {
    let objects = doc.get_or_insert_map("objects");
    let t = doc.transact();
    let obj = objects.get(&t, portal).ok_or_else(|| not_found(REMOVED))?;
    let v = serde_json::to_value(obj.to_json(&t)).map_err(|_| not_found(REMOVED))?;
    if v["kind"] != "panel" || v["panel"] != "huddle" || v.get("transcriptOf").is_some() {
        return Err(not_found(REMOVED));
    }
    if v["home"] == "chat" || v["meeting"]["private"] == true || v["meeting"]["teamSection"] == true {
        return Err(forbidden(PRIVATE));
    }
    Ok(v)
}

/// the name of a huddle on a grid this person can see, or None when there is none there for them (reach.rs)
pub async fn named(st: &St, user: &User, board: &str, portal: &str) -> Result<Option<String>> {
    if !id_ok(board) || !id_ok(portal) || !super::sees(st, user, board).await? {
        return Ok(None);
    }
    let Some(doc) = super::load(st, board).await? else { return Ok(None) };
    Ok(panel(&doc, portal).ok().map(|v| v["name"].as_str().filter(|n| !n.is_empty()).unwrap_or("a huddle").to_string()))
}

#[derive(Serialize, Deserialize)]
struct Peer {
    wire: Value, // only the public properties of a welcome peer
    // A socket is a short lease on a peer. Neither field travels to clients.
    #[serde(default)]
    owner: String,
    binding: Option<String>,
    // Private, per review peer. Absent before the owner's request, true until renewal,
    // false if another sender joined in the meantime and retired this request.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    restore_review: Option<bool>,
    seen: i64,
    position: Option<Value>,
    share: Option<String>,
}

impl Peer {
    fn id(&self) -> &str {
        self.wire["id"].as_str().unwrap_or("")
    }
    fn owner(&self) -> &str {
        // A row from a deployment before handoff support.
        if self.owner.is_empty() { self.id() } else { &self.owner }
    }
    fn sending(&self) -> bool {
        self.wire["sending"] == true
    }
    fn sharing(&self) -> Option<Value> {
        self.share
            .as_ref()
            .map(|stream| json!({"t":"sharing","id":self.id(),"by":self.wire["name"],"stream":stream}))
    }
    fn event(&self, kind: &str) -> Value {
        let mut msg = self.wire.clone();
        msg["t"] = json!(kind);
        msg
    }
}

#[derive(sqlx::FromRow, Default)]
struct Roster {
    peers: DbJson<Vec<Peer>>,
    started_at: Option<i64>,
    session_id: Option<String>,
}

impl Roster {
    /// Atomically transfer the seat. In particular, do not start a session, reset the portal or tell
    /// the remote ends to establish new WebRTC connections when only the signaling socket rotated.
    fn take_over(&mut self, arriving: &Peer) -> Option<(String, String)> {
        let binding = arriving.binding.as_deref()?;
        let previous = self.peers.iter_mut().find(|p| p.binding.as_deref() == Some(binding))?;
        let old_owner = previous.owner().to_owned();
        previous.owner = arriving.owner.clone();
        previous.seen = arriving.seen;
        Some((old_owner, previous.id().to_owned()))
    }

    fn state(&self) -> Value {
        let mut people = Vec::new();
        for p in self.peers.iter().filter(|p| p.sending()) {
            if !people.contains(&p.wire["name"]) {
                people.push(p.wire["name"].clone());
            }
        }
        if people.is_empty() {
            json!({"people":[],"recording":null})
        } else {
            json!({"people":people,"liveSince":self.started_at,"recording":null})
        }
    }
}

#[derive(Deserialize)]
pub struct DetailsQuery {
    board: String,
}

pub async fn details(State(st): State<St>, headers: HeaderMap, Path(portal): Path<String>, Query(q): Query<DetailsQuery>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &q.board).await?;
    let doc = load(&st, &q.board).await?.ok_or_else(|| not_found(REMOVED))?;
    let card = panel(&doc, &portal)?;
    let row: Option<(DbJson<Vec<Peer>>, Option<i64>, Option<String>, Value)> =
        sqlx::query_as("select peers, started_at, session_id, lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3")
            .bind(&q.board)
            .bind(epoch_of(&doc))
            .bind(&portal)
            .fetch_optional(&st.db)
            .await?;
    let mut state = json!({"people":[]});
    let mut sessions = Vec::new();
    if let Some((mut peers, Some(start), Some(id), lines)) = row {
        peers.retain(|p| p.seen > now_ms() - EXPIRED_MS);
        if peers.iter().any(Peer::sending) {
            let roster = Roster {
                peers,
                started_at: Some(start),
                session_id: Some(id.clone()),
            };
            state = roster.state();
            sessions.push(json!({"id":id,"huddle_id":portal,"board_id":q.board,"started_at":start,
                "ended_at":null,"home":"board","people":state["people"],"lines":lines,"media":[],"events":[]}));
        }
    }
    Ok(Json(
        json!({"huddle":{"id":portal,"name":card["name"],"channel":card["channel"],"state":state},"sessions":sessions}),
    ))
}

// The listener calls deliver synchronously so an ICE candidate never overtakes the offer preceding it.
// Limit the queue per socket. A slow or interrupted consumer rejoins with a fresh welcome.
pub(super) type Sockets = Mutex<HashMap<String, Socket>>;
pub(super) struct Socket {
    peer: String,
    room: String,
    board: String,
    user: String,
    session: Option<String>,
    tx: mpsc::Sender<Arc<Value>>,
}

pub fn deliver(st: &St, v: &Value) {
    let mut sockets = st.grids.huddles.lock().expect("huddles");
    if sockets.is_empty() {
        return;
    }
    let event = Arc::new(v.clone());
    sockets.retain(|id, c| {
        let send = match v["t"].as_str() {
            Some("session-ended") => c.session.is_some() && c.session.as_deref() == v["s"].as_str(),
            Some("grid-role") => v["board"] == c.board && v["user"] == c.user,
            Some("grid-members" | "grid-reset") => v["board"] == c.board,
            Some("huddle") => {
                v["room"] == c.room && v["skip"] != c.peer && (v["to"].is_null() || v["to"] == c.peer) && (v["owner"].is_null() || v["owner"] == *id)
            }
            _ => false,
        };
        !send || c.tx.try_send(event.clone()).is_ok()
    });
}

// Postgres NOTIFY carries fewer than 8,000 bytes. A video offer can be much larger. Send its pieces
// in one SQL statement, in order and in one transaction, never by spawning one task per packet.
fn packets(v: &Value) -> Vec<String> {
    let text = v.to_string();
    if text.len() < 7600 {
        return vec![text];
    }
    let mut packet = v.clone();
    let bytes = packet["body"].take().to_string();
    let group = new_id("frag");
    let chunks = bytes.as_bytes().chunks(4500);
    let count = chunks.len();
    chunks
        .enumerate()
        .map(|(i, chunk)| {
            packet["part"] = json!({"id":group,"index":i,"last":i+1==count,"data":STANDARD.encode(chunk)});
            packet.to_string()
        })
        .collect()
}

async fn notify(ex: &mut sqlx::PgConnection, parts: &[String]) -> Result<()> {
    if !parts.is_empty() {
        sqlx::query("select pg_notify($1, packet) from unnest($2::text[]) with ordinality as x(packet, n) order by n")
            .bind(hub::CHANNEL)
            .bind(parts)
            .execute(ex)
            .await?;
    }
    Ok(())
}

/// A handoff must not come between saving an accepted change and broadcasting it to the room.
async fn commit_events(st: &St, mut tx: sqlx::Transaction<'_, sqlx::Postgres>, events: Vec<Value>) -> Result<()> {
    let local = !st.hub.listening();
    notify(&mut tx, &events.iter().flat_map(packets).collect::<Vec<_>>()).await?;
    tx.commit().await?;
    if local {
        for event in events {
            deliver(st, &event);
        }
    }
    Ok(())
}

fn replaced() -> Error {
    http(StatusCode::CONFLICT, "Reconnected on another socket.")
}

async fn announce(st: &St, seat: &Seat, v: Value) -> Result<()> {
    let local = !st.hub.listening();
    // The old socket might still be running on another instance. Fence even transient offers and
    // captions against the handoff, in the same statement that sends the notification.
    let accepted = sqlx::query(
        "with current_seat as (
          select 1 from grid_huddles where board_id=$3 and epoch=$4 and portal=$5
          and peers @> jsonb_build_array(jsonb_build_object('owner',$6::text)) for share
        )
        select pg_notify($1, packet) from current_seat cross join unnest($2::text[]) with ordinality as x(packet, n) order by n",
    )
    .bind(hub::CHANNEL)
    .bind(packets(&v))
    .bind(&seat.room.board)
    .bind(&seat.room.epoch)
    .bind(&seat.room.portal)
    .bind(&seat.owner)
    .execute(&st.db)
    .await?;
    if accepted.rows_affected() == 0 {
        return Err(replaced());
    }
    if local {
        deliver(st, &v);
    }
    Ok(())
}

#[derive(Default)]
struct Parts {
    group: String,
    next: u64,
    bytes: Vec<u8>,
}

impl Parts {
    fn receive(&mut self, v: &Value) -> Option<Value> {
        let Some(part) = v.get("part") else { return Some(v["body"].clone()) };
        let id = part["id"].as_str()?;
        let index = part["index"].as_u64()?;
        if index == 0 {
            self.group = id.to_string();
            self.bytes.clear();
            self.next = 0;
        }
        if self.group != id || self.next != index || self.bytes.len() > MAX_FRAME + 1024 {
            return None;
        }
        self.bytes.extend(STANDARD.decode(part["data"].as_str()?).ok()?);
        self.next += 1;
        if part["last"] != true {
            return None;
        }
        serde_json::from_slice(&self.bytes).ok()
    }
}

/// A Grid edit removed the live panel, changed its type, or marked the meeting private.
pub(super) fn invalid_rooms(doc: &Doc) -> Vec<String> {
    let map = doc.get_or_insert_map("huddles");
    let ids: Vec<String> = {
        let t = doc.transact();
        map.iter(&t)
            .filter_map(|(id, state)| match state {
                Out::Any(Any::Map(m)) if m.contains_key("liveSince") => Some(id.to_string()),
                _ => None,
            })
            .collect()
    };
    ids.into_iter().filter(|id| panel(doc, id).is_err()).collect()
}

pub(super) fn clear(doc: &Doc, id: &str, now: i64) -> Option<Vec<u8>> {
    grid_update(doc, id, json!({"people":[],"recording":null}), now)
}

/// Unlike a Grid update, a missed negotiation cannot be replayed. Rejoin with fresh peer ids.
pub fn reconnect(st: &St) {
    st.grids.huddles.lock().expect("huddles").clear();
}

// Keep the Grid's server-owned huddles map in the same update log as every other Grid change.
fn grid_update(doc: &Doc, portal: &str, mut state: Value, now: i64) -> Option<Vec<u8>> {
    let huddles = doc.get_or_insert_map("huddles");
    let mut t = doc.transact_mut();
    let old = huddles.get(&t, portal).map(|o| o.to_json(&t));
    if state["liveSince"].is_null() {
        let prev = serde_json::to_value(old.as_ref()?).ok()?;
        if prev["liveSince"].is_null() && prev["people"] == json!([]) {
            return None;
        }
        state["lastEndedAt"] = json!(now);
    }
    let value = Any::from_json(&state.to_string()).ok()?;
    if old.as_ref() == Some(&value) {
        return None;
    }
    huddles.insert(&mut t, portal, value);
    Some(t.encode_update_v1())
}

enum Change {
    Join(Peer, User),
    State { sending: bool, muted: bool, cam_off: bool },
    Share(Option<String>),
    OptOut(bool),
    Leave,
    Tick,
    Reap,
}

fn sharing_off() -> Value {
    json!({"t":"sharing","id":null,"by":null})
}

/// Serialize membership changes against joins on *other* functions, and against Grid edits. Commit the
/// peer announcement with the new roster, so a new peer can't send its offer before others know its id.
async fn change(st: &St, room: &Room, owner: &str, op: Change) -> Result<Roster> {
    let mut tx = st.db.begin().await?;
    let epoch: Option<String> = sqlx::query_scalar("select epoch from grid_boards where id=$1 and archived_at is null for update")
        .bind(&room.board)
        .fetch_optional(&mut *tx)
        .await?;
    if epoch.as_deref() != Some(&room.epoch) {
        if matches!(op, Change::Leave | Change::Reap) {
            sqlx::query("delete from grid_huddles where board_id=$1 and epoch=$2 and portal=$3")
                .bind(&room.board)
                .bind(&room.epoch)
                .bind(&room.portal)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
        }
        return Err(not_found(REMOVED));
    }
    let mut roster: Roster =
        sqlx::query_as("select peers,started_at,session_id from grid_huddles where board_id=$1 and epoch=$2 and portal=$3 for update")
            .bind(&room.board)
            .bind(&room.epoch)
            .bind(&room.portal)
            .fetch_optional(&mut *tx)
            .await?
            .unwrap_or_default();
    let now = now_ms();
    let mut events = vec![];
    let peers = &mut roster.peers;
    let old_size = peers.len();
    peers.retain(|p| {
        if p.seen > now - EXPIRED_MS && !(matches!(op, Change::Leave) && p.owner() == owner) {
            return true;
        }
        if p.share.is_some() {
            events.push(room.packet(sharing_off(), None));
        }
        events.push(room.packet(json!({"t":"peer-left","id":p.id()}), Some(p.id())));
        false
    });
    if matches!(op, Change::Leave | Change::Reap) && old_size == peers.len() {
        return Ok(roster);
    }
    if !peers.iter().any(Peer::sending) {
        roster.session_id = None;
        roster.started_at = None;
    }
    let closing = matches!(op, Change::Leave | Change::Reap);
    match op {
        Change::Join(peer, user) => {
            if let Some((old_owner, id)) = roster.take_over(&peer) {
                let mut replace = room.packet(json!({"t":"replaced"}), None);
                replace["owner"] = json!(old_owner);
                replace["to"] = json!(id);
                events.push(replace);
                let restored = peer.wire["reviewHost"] == true &&
                    restore::renew(&mut tx, room, &mut roster, &peer, &user, &mut events).await?;
                if let Some(socket) = st.grids.huddles.lock().expect("huddles").get_mut(owner) {
                    socket.peer = if restored { peer.id().to_owned() } else { id };
                }
            } else {
                if roster.peers.len() >= MAX_PEERS {
                    return Err(forbidden("This huddle is full."));
                }
                events.push(room.packet(peer.event("peer-joined"), Some(peer.id())));
                roster.peers.push(peer);
            }
        }
        Change::Leave | Change::Reap => {}
        _ => {
            let sharing = peers.iter().filter(|p| p.owner() != owner).find_map(Peer::sharing);
            let peer = peers.iter_mut().find(|p| p.owner() == owner).ok_or_else(replaced)?;
            peer.seen = now;
            match op {
                Change::State { sending, muted, cam_off } => {
                    peer.wire["sending"] = json!(sending);
                    peer.wire["muted"] = json!(muted);
                    peer.wire["camOff"] = json!(cam_off);
                    if !sending {
                        peer.position = None;
                        if peer.share.take().is_some() {
                            events.push(room.packet(sharing_off(), None));
                        }
                    }
                    events.push(room.packet(peer.event("peer-state"), Some(peer.id())));
                }
                Change::OptOut(on) => {
                    peer.wire["noRec"] = json!(on);
                    events.push(room.packet(peer.event("peer-state"), None));
                }
                Change::Share(stream) => {
                    if let Some(active) = sharing {
                        let mut msg = room.packet(active, None);
                        msg["to"] = json!(peer.id());
                        events.push(msg);
                    } else {
                        peer.share = stream;
                        events.push(room.packet(peer.sharing().unwrap_or_else(sharing_off), None));
                    }
                }
                _ => {}
            }
        }
    }
    if roster.peers.iter().filter(|p| p.sending()).nth(1).is_some() {
        for peer in &mut roster.peers.0 {
            if peer.restore_review == Some(true) {
                peer.restore_review = Some(false);
            }
        }
    }
    if roster.peers.iter().any(Peer::sending) {
        roster.session_id.get_or_insert_with(|| new_id("hs"));
        roster.started_at.get_or_insert(now);
    } else {
        roster.session_id = None;
        roster.started_at = None;
    }
    let (doc, _) = read_grid(&mut *tx, &room.board).await?.ok_or_else(|| not_found(REMOVED))?;
    if !closing {
        panel(&doc, &room.portal)?;
    }
    let capture = crate::grids::history::Capture::begin(&mut tx, &room.board, &doc).await?;
    let seq: Option<i64> = if let Some(bytes) = grid_update(&doc, &room.portal, roster.state(), now) {
        capture.commit(&mut tx, &room.board, &doc, None).await?;
        Some(
            sqlx::query_scalar("insert into grid_updates(board_id,conn_id,user_id,data,at) values ($1,'',null,$2,$3) returning seq")
                .bind(&room.board)
                .bind(bytes)
                .bind(now)
                .fetch_one(&mut *tx)
                .await?,
        )
    } else {
        None
    };
    if roster.session_id.is_some() && (old_size > roster.peers.len() || events.iter().any(|e|e["body"]["t"]=="peer-left") || events.iter().any(|e| e["body"]["t"]=="peer-state" && e["body"]["sending"]==false)) {
        let ids: Vec<_> = roster.peers.iter().filter(|p|p.sending()).map(Peer::id).collect();
        let kept: Option<Value> = sqlx::query_scalar("update grid_huddles set helpers=coalesce(
            (select jsonb_agg(h) from jsonb_array_elements(helpers) h where h->>'hostPeer' is null or h->>'hostPeer'=any($4)), '[]'::jsonb)
            where board_id=$1 and epoch=$2 and portal=$3 and exists(
            select 1 from jsonb_array_elements(helpers) h where h->>'hostPeer' <> all($4)) returning helpers")
            .bind(&room.board).bind(&room.epoch).bind(&room.portal).bind(&ids).fetch_optional(&mut *tx).await?;
        if let Some(helpers) = kept { events.push(room.packet(json!({"t":"agents","agents":helpers}),None)); }
    }
    if roster.peers.is_empty() {
        sqlx::query("delete from grid_huddles where board_id=$1 and epoch=$2 and portal=$3")
            .bind(&room.board)
            .bind(&room.epoch)
            .bind(&room.portal)
            .execute(&mut *tx)
            .await?;
    } else {
        sqlx::query(
            "insert into grid_huddles(board_id,epoch,portal,peers,started_at,session_id) values($1,$2,$3,$4,$5,$6)
             on conflict(board_id,epoch,portal) do update set peers=excluded.peers,started_at=excluded.started_at,session_id=excluded.session_id,
             lines=case when grid_huddles.session_id=excluded.session_id then grid_huddles.lines else '[]'::jsonb end,
             helpers=case when grid_huddles.session_id=excluded.session_id then grid_huddles.helpers else '[]'::jsonb end",
        )
        .bind(&room.board)
        .bind(&room.epoch)
        .bind(&room.portal)
        .bind(&roster.peers)
        .bind(roster.started_at)
        .bind(&roster.session_id)
        .execute(&mut *tx)
        .await?;
    }
    commit_events(st, tx, events).await?;
    if let Some(seq) = seq {
        hub::publish(st, json!({"t":"grid","board":room.board,"seq":seq})).await;
    }
    Ok(roster)
}

/// If a function was terminated mid-call with no remaining socket, repair stale cards on the next visit.
pub(super) async fn reap(st: &St, board: &str) -> Result<()> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "select epoch,portal from grid_huddles where board_id=$1
        and exists(select 1 from jsonb_array_elements(peers) p where (p->>'seen')::bigint < $2)",
    )
    .bind(board)
    .bind(now_ms() - EXPIRED_MS)
    .fetch_all(&st.db)
    .await?;
    for (epoch, portal) in rows {
        let _ = change(
            st,
            &Room {
                board: board.to_owned(),
                portal,
                epoch,
            },
            "",
            Change::Reap,
        )
        .await;
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct JoinQuery {
    ticket: Option<String>,
    send: Option<String>,
    review: Option<String>,
    instance: Option<String>,
}

/// A per-HuddleRoom random instance name is public and confers no access. A fresh path-bound ticket
/// or signed-in socket and a current Grid role are still required every time. Only a digest of the
/// complete binding lives in the room row; a second device signing into the same account stays distinct.
fn binding(room: &Room, user: &str, session: Option<&str>, instance: Option<&str>, joined: bool) -> Option<String> {
    let instance = instance.filter(|s| (16..=64).contains(&s.len()) && id_ok(s))?;
    Some(crate::util::hash_token(
        &json!([room.board, room.epoch, room.portal, user, session?, instance, joined]).to_string(),
    ))
}

struct Seat {
    id: String,
    owner: String,
    binding: Option<String>,
    room: Room,
    user: User,
    session: Option<String>,
    joined: bool,
    review: bool,
    sending: bool,
    last_position: i64,
    pinned: bool,
}

pub async fn upgrade(
    State(st): State<St>,
    headers: HeaderMap,
    Path((board, portal)): Path<(String, String)>,
    Query(q): Query<JoinQuery>,
    ws: WebSocketUpgrade,
) -> Result<Response> {
    let path = format!("/huddle/{board}/{portal}");
    if !ticket_path(&path) {
        return Err(not_found(REMOVED));
    }
    let (user, session) = match q.ticket {
        Some(t) => spend_ticket(&st, &t, &path)
            .await?
            .ok_or_else(|| http(StatusCode::UNAUTHORIZED, "This socket's ticket is used or expired."))?,
        None => (require_user(&st, &headers).await?, crate::auth::session_hash(&headers)),
    };
    seen_board(&st, &user, &board).await?;
    let epoch: String = sqlx::query_scalar("select epoch from grid_boards where id=$1 and archived_at is null")
        .bind(&board)
        .fetch_one(&st.db)
        .await?;
    let joined = q.send.as_deref() == Some("1");
    let room = Room { board, portal, epoch };
    let review = joined && q.review.as_deref() == Some("1");
    let binding = binding(&room, &user.id, session.as_deref(), q.instance.as_deref(), joined)
        .map(|value| if review { crate::util::hash_token(&format!("review:{value}")) } else { value });
    let owner = new_id("c");
    let seat = Seat {
        id: owner.clone(),
        owner,
        binding,
        room,
        user,
        session,
        joined,
        review,
        sending: joined,
        last_position: 0,
        pinned: false,
    };
    Ok(ws
        .max_message_size(MAX_FRAME)
        .max_frame_size(MAX_FRAME)
        .on_upgrade(move |ws| run(st, seat, ws)))
}

fn ice_servers() -> Value {
    std::env::var("FOUNDATION_ICE_SERVERS")
        .ok()
        .and_then(|v| serde_json::from_str::<Value>(&v).ok())
        .filter(Value::is_array)
        .unwrap_or_else(|| json!([{"urls":"stun:stun.l.google.com:19302"}]))
}

async fn run(st: St, mut seat: Seat, mut ws: WebSocket) {
    // A new Vercel worker can accept a socket before LISTEN is up. Publishing a seat
    // then can lose the first remote offer or displace a working socket during renewal.
    // Wait outside the roster, without a pool connection. connected rechecks access.
    if st.cfg.on_vercel && !st.hub.listening() {
        let ready = tokio::time::timeout(std::time::Duration::from_secs(2), st.hub.wait_until_listening());
        tokio::pin!(ready);
        loop {
            tokio::select! {
                // A client that left while waiting must never take over its old seat.
                frame = ws.recv() => match frame {
                    Some(Ok(Message::Ping(_) | Message::Pong(_))) => continue,
                    _ => return,
                },
                result = &mut ready => {
                    if result.is_err() {
                        let frame = CloseFrame { code: 1013, reason: "Huddle signaling is starting. Retry shortly.".into() };
                        let _ = ws.send(Message::Close(Some(frame))).await;
                        return;
                    }
                    break;
                }
            }
        }
    }
    let (tx, rx) = mpsc::channel(192);
    st.grids.huddles.lock().expect("huddles").insert(
        seat.owner.clone(),
        Socket {
            peer: seat.id.clone(),
            room: seat.room.key(),
            board: seat.room.board.clone(),
            user: seat.user.id.clone(),
            session: seat.session.clone(),
            tx,
        },
    );
    let result = connected(&st, &mut seat, &mut ws, rx).await;
    st.grids.huddles.lock().expect("huddles").remove(&seat.owner);
    let grace = seat.binding.is_some() && !matches!(result, Err(Error::Http(_, _)) | Ok(true));
    if let Err(e) = result {
        let (code, reason) = match e {
            Error::Http(StatusCode::CONFLICT, reason) => (4411, reason),
            Error::Http(StatusCode::NOT_FOUND, _) => (4404, REMOVED.to_string()),
            Error::Http(StatusCode::FORBIDDEN, reason) => (4403, reason),
            _ => (1011, "Huddle connection interrupted.".to_string()),
        };
        let _ = ws.send(Message::Close(Some(CloseFrame { code, reason: reason.into() }))).await;
    }
    drop(ws);
    // No database lock, connection or socket is held during the grace period. The lease check means
    // late cleanup of an interrupted socket cannot evict the new socket on another instance.
    if grace {
        tokio::time::sleep(REJOIN_GRACE).await;
    }
    let _ = change(&st, &seat.room, &seat.owner, Change::Leave).await;
}

async fn send(ws: &mut WebSocket, v: Value) -> Result<()> {
    ws.send(Message::Text(v.to_string().into()))
        .await
        .map_err(|_| Error::Other("socket closed".into()))
}

async fn check(st: &St, seat: &Seat) -> Result<()> {
    match standing(st, &seat.user, seat.session.as_deref(), &seat.room.board, &seat.room.epoch, seat.joined).await {
        Standing::Good => Ok(()),
        Standing::Gone => Err(forbidden(READ_ONLY)),
        Standing::Reset => Err(not_found(REMOVED)),
        Standing::Unknown => Err(Error::Other("Could not verify Grid access".into())),
    }
}

/// True on an intentional leave. A transport drop may reconnect without disrupting the media.
async fn connected(st: &St, seat: &mut Seat, ws: &mut WebSocket, mut rx: mpsc::Receiver<Arc<Value>>) -> Result<bool> {
    check(st, seat).await?;
    // A newly placed card may still be crossing the separate /sync socket. Do not create a room
    // from a URL: wait briefly for the actual panel to reach the Grid.
    let mut retry = 0;
    let roster = loop {
        let peer = Peer {
            wire: if seat.review {
                json!({"id":seat.id,"userId":seat.user.id,"name":"Council review","color":seat.user.color,
                    "sending":true,"reviewHost":true,"muted":true,"camOff":true})
            } else {
                json!({"id":seat.id,"userId":seat.user.id,"name":seat.user.name,"color":seat.user.color,"sending":seat.joined})
            },
            owner: seat.owner.clone(),
            binding: seat.binding.clone(),
            restore_review: None,
            seen: now_ms(),
            position: None,
            share: None,
        };
        match change(st, &seat.room, &seat.owner, Change::Join(peer, seat.user.clone())).await {
            Err(Error::Http(StatusCode::NOT_FOUND, _)) if retry < 4 => {
                retry += 1;
                tokio::time::sleep(std::time::Duration::from_millis(150)).await;
            }
            result => break result?,
        }
    };
    let me = roster.peers.iter().find(|p| p.owner() == seat.owner).ok_or_else(replaced)?;
    seat.id = me.id().to_owned();
    seat.sending = me.sending();
    seat.pinned = me.position.is_some();
    let others: Vec<_> = roster.peers.iter().filter(|p| p.id() != seat.id).collect();
    let peers: Vec<_> = others.iter().map(|p| &p.wire).collect();
    let mut welcome = json!({"t":"welcome","you":seat.id,"userId":seat.user.id,"peers":peers,"ice":ice_servers()});
    if seat.binding.is_some() {
        welcome["rotateAfterMs"] = json!(ROTATE_AFTER_MS);
        welcome["leaseAfterMs"] = json!(LEASE_AFTER_MS);
        welcome["resumed"] = json!(seat.id != seat.owner);
    }
    send(ws, welcome).await?;
    agents::welcome(st, &seat.room, ws).await?;
    if let Some(share) = me.sharing() {
        send(ws, share).await?;
    }
    for peer in others {
        if let Some(share) = peer.sharing() {
            send(ws, share).await?;
        }
        if seat.joined && peer.position.is_some() {
            send(ws, json!({"t":"portal","id":peer.id(),"position":peer.position})).await?;
        }
    }
    let mut tick = tokio::time::interval(RECHECK);
    tick.tick().await;
    let mut parts = Parts::default();
    let mut budget = 0;
    let mut until = 0;
    loop {
        tokio::select! {
            _ = tick.tick() => {
                check(st,seat).await?;
                change(st,&seat.room,&seat.owner,Change::Tick).await?;
                // Browsers cannot observe Ping. Confirm only this socket's committed lease.
                if seat.binding.is_some() {
                    send(ws, json!({"t":"lease"})).await?;
                }
                if ws.send(Message::Ping(Default::default())).await.is_err() { break; }
            }
            event = rx.recv() => {
                let v = event.ok_or_else(|| Error::Other("Socket queue full".into()))?;
                match v["t"].as_str() {
                    Some("session-ended") => return Err(forbidden("Sign in again to join this huddle.")),
                    Some("grid-role" | "grid-members" | "grid-reset") => check(st,seat).await?,
                    Some("huddle") => {
                        if let Some(body) = parts.receive(&v) {
                            if body["t"] == "portal" && !seat.sending { continue; }
                            if body["t"] == "replaced" { return Err(replaced()); }
                            if body["t"] == "room-closed" { return Err(not_found(REMOVED)); }
                            send(ws,body).await?;
                        }
                    }
                    _=>{}
                }
            }
            incoming = ws.recv() => {
                let Some(Ok(frame))=incoming else {break};
                match frame {
                    Message::Text(raw) => {
                        let now = now_ms();
                        if now >= until { until = now+1000; budget = 256; }
                        budget -= 1 + raw.len() as i32/4096;
                        if budget < 0 { return Err(forbidden("Too many messages in this huddle.")); }
                        if let Ok(m)=serde_json::from_str::<Value>(&raw) {
                            if m["t"] == "leave" { return Ok(true); }
                            receive(st,seat,m,now).await?;
                        }
                    }
                    Message::Close(_) => break,
                    _ => {}
                }
            }
        }
    }
    Ok(false)
}

fn position(v: &Value) -> Option<Value> {
    if v.is_null() {
        return Some(Value::Null);
    }
    if !matches!(v["mode"].as_str(), Some("pin" | "follow")) || v["x"].as_f64()?.abs() > 1e7 || v["y"].as_f64()?.abs() > 1e7 {
        return None;
    }
    let mut p = json!({"mode":v["mode"],"x":v["x"],"y":v["y"]});
    // Match PORTAL_WIDTH in @foundation/protocol. Follow always stays compact.
    if let Some(width) = v.get("width") {
        let w = width.as_f64()?;
        if v["mode"] != "pin" || w.fract() != 0. || !(120.0..=480.0).contains(&w) {
            return None;
        }
        p["width"] = json!(w as u32);
    }
    Some(p)
}

async fn receive(st: &St, seat: &mut Seat, m: Value, now: i64) -> Result<()> {
    let id = &seat.id;
    let room = &seat.room;
    match m["t"].as_str() {
        // Observers must be able to answer an offer. Both endpoints are scoped to this exact room by deliver.
        Some("signal") if !seat.review => {
            let Some(to) = m["to"].as_str().filter(|v| id_ok(v) && *v != id) else {
                return Ok(());
            };
            let mut packet = room.packet(json!({"t":"signal","from":id,"to":to,"data":m["data"]}), None);
            packet["to"] = json!(to);
            announce(st, seat, packet).await?;
        }
        Some("state") if seat.joined && !seat.review => {
            seat.sending = m["sending"] == true;
            change(
                st,
                room,
                &seat.owner,
                Change::State {
                    sending: seat.sending,
                    muted: m["muted"] == true,
                    cam_off: m["camOff"] == true,
                },
            )
            .await?;
        }
        _ if !seat.sending => {}
        Some("invite-council" | "council-answer") => council_turn::turn(st,seat,&m).await?,
        Some("invite-helper" | "dismiss-helper" | "agent-stop") => agents::manage(st, seat, &m).await?,
        Some("caption" | "line") => {
            let Some(raw) = m["text"].as_str() else { return Ok(()) };
            if m["t"] == "caption" {
                let text: String = raw.chars().take(400).collect();
                announce(
                    st,
                    seat,
                    room.packet(json!({"t":"caption","from":id,"name":seat.user.name,"text":text}), Some(id)),
                )
                .await?;
            } else {
                let text: String = raw.trim().chars().filter(|c| *c != '\0').take(2000).collect();
                if text.is_empty() {
                    return Ok(());
                }
                let source = if m["source"] == "speech" { "speech" } else { "typed" };
                let speaker = if seat.review { "Review prompt" } else { &seat.user.name };
                let line = json!({"id":new_id("hl"),"at":now,"speaker":speaker,"peerId":seat.id,"source":source,"text":text});
                let mut tx = st.db.begin().await?;
                let sent = sqlx::query("update grid_huddles set lines=(case when jsonb_array_length(lines)>=120 then lines - 0 else lines end) || jsonb_build_array($4::jsonb)
                    where board_id=$1 and epoch=$2 and portal=$3 and session_id is not null and peers @> jsonb_build_array(jsonb_build_object('owner',$5::text,'wire',jsonb_build_object('sending',true)))")
                    .bind(&room.board).bind(&room.epoch).bind(&room.portal).bind(&line).bind(&seat.owner).execute(&mut *tx).await?;
                if sent.rows_affected() == 0 {
                    return Err(replaced());
                }
                commit_events(st, tx, vec![room.packet(json!({"t":"line","line":line}), None)]).await?;
                agents::respond(st, room, &line).await?;
            }
        }
        Some("portal") => {
            let Some(pos) = m.get("position").and_then(position) else {
                return Ok(());
            };
            if !seat.pinned && pos["mode"] == "follow" && now - seat.last_position < 25 {
                return Ok(());
            }
            seat.last_position = now;
            // Keep a pinned portal for a late arrival. Cursor movement itself stays ephemeral.
            let pinned = if pos["mode"] == "pin" { pos.clone() } else { Value::Null };
            if pinned.is_object() || seat.pinned {
                seat.pinned = pinned.is_object();
                sqlx::query("update grid_huddles set peers=jsonb_set(peers,array[(select (n-1)::text from jsonb_array_elements(peers) with ordinality as a(p,n) where p->>'owner'=$4),'position'],$5)
                    where board_id=$1 and epoch=$2 and portal=$3 and peers @> jsonb_build_array(jsonb_build_object('owner',$4::text))")
                    .bind(&room.board).bind(&room.epoch).bind(&room.portal).bind(&seat.owner).bind(pinned).execute(&st.db).await?;
            }
            announce(st, seat, room.packet(json!({"t":"portal","id":id,"position":pos}), Some(id))).await?;
        }
        Some("share") => {
            let stream = (m["on"] == true).then(|| m["stream"].as_str().unwrap_or("").chars().filter(|c| !c.is_control()).take(100).collect());
            change(st, room, &seat.owner, Change::Share(stream)).await?;
        }
        Some("optout") => {
            change(st, room, &seat.owner, Change::OptOut(m["on"] == true)).await?;
        }
        _ => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_room_instance_is_not_a_credential() {
        let room = Room {
            board: "work".into(),
            epoch: "v1".into(),
            portal: "panel".into(),
        };
        let instance = Some("23024bb7-ccf1-40c6-8903-10473f58a765");
        let session = Some("session-hash-a");
        let original = binding(&room, "person", session, instance, true).unwrap();
        assert!(binding(&room, "person", None, instance, true).is_none());
        assert!(binding(&room, "person", session, None, true).is_none());
        assert!(binding(&room, "person", session, Some("short"), true).is_none());
        let different = [
            binding(&room, "person", Some("session-hash-b"), instance, true),
            binding(&room, "person", session, instance, false),
            binding(&room, "other", session, instance, true),
            binding(
                &Room {
                    board: "other".into(),
                    ..room.clone()
                },
                "person",
                session,
                instance,
                true,
            ),
            binding(
                &Room {
                    portal: "other".into(),
                    ..room.clone()
                },
                "person",
                session,
                instance,
                true,
            ),
            binding(
                &Room {
                    epoch: "v2".into(),
                    ..room.clone()
                },
                "person",
                session,
                instance,
                true,
            ),
            binding(&room, "person", session, Some("23024bb7-ccf1-40c6-8903-10473f58a760"), true),
        ];
        for digest in different {
            assert_ne!(digest.unwrap(), original);
        }
    }

    #[test]
    fn handoff_preserves_one_seat_and_revokes_the_old_socket() {
        let mut roster = Roster::default();
        let fresh = |id: &str, binding: &str| Peer {
            wire: json!({"id":id,"sending":true,"userId":"u1","name":"Kai"}),
            owner: id.to_string(),
            binding: Some(binding.to_string()),
            restore_review: None,
            seen: 25,
            position: None,
            share: None,
        };
        let mut first = fresh("c_a", "digest");
        first.position = Some(json!({"mode":"pin","x":12,"y":10}));
        first.share = Some("screen".into());
        first.wire["muted"] = json!(true);
        roster.peers.push(first);
        roster.session_id = Some("hs_1".into());
        roster.started_at = Some(20);
        let before = roster.state();
        assert!(roster.take_over(&fresh("c_b", "different")).is_none());
        assert_eq!(roster.take_over(&fresh("c_c", "digest")), Some(("c_a".into(), "c_a".into())));
        assert_eq!(roster.take_over(&fresh("c_d", "digest")), Some(("c_c".into(), "c_a".into())));
        assert_eq!(roster.peers.len(), 1);
        assert_eq!(roster.state(), before);
        let me = &roster.peers[0];
        assert_eq!(me.owner(), "c_d");
        assert_eq!(me.id(), "c_a");
        assert_eq!(me.wire["muted"], true);
        assert_eq!(me.sharing().unwrap()["stream"], "screen");
        assert_eq!(me.position.as_ref().unwrap()["x"], 12);
        assert!(me.wire.get("binding").is_none() && me.wire.get("owner").is_none());
    }

    #[test]
    fn ticket_and_portal_boundaries() {
        assert!(ticket_path("/huddle/company/pnl_19-air"));
        for path in ["/huddle//pnl", "/huddle/a/", "/huddle/a/p/q", "/huddle/a/p?send=1", "/huddle/../p"] {
            assert!(!ticket_path(path));
        }
        assert_eq!(position(&Value::Null), Some(Value::Null));
        assert!(position(&json!({"mode":"follow","x":1e9,"y":0})).is_none());
        assert!(position(&json!({"mode":"pin","x":"1","y":0})).is_none());
        for w in [120, 240, 480] {
            let pin = json!({"mode":"pin","x":-4,"y":12,"width":w});
            assert_eq!(position(&pin), Some(pin));
        }
        for w in [json!(119), json!(481), json!(128.5), json!("128"), Value::Null] {
            assert!(position(&json!({"mode":"pin","x":4,"y":8,"width":w})).is_none());
        }
        assert!(position(&json!({"mode":"follow","x":0,"y":0,"width":160})).is_none());
        assert_eq!(
            position(&json!({"mode":"pin","x":-4,"y":12,"id":"other"})),
            Some(json!({"mode":"pin","x":-4,"y":12}))
        );
    }

    #[test]
    fn split_in_the_middle_of_unicode_and_drop_incomplete_offers() {
        let body = json!({"t":"signal","from":"c_1","to":"c_2","data":{"description":{"type":"offer","sdp":"💡ab\n".repeat(6000)}}});
        let messages = packets(&json!({"t":"huddle","room":"a/b/c","to":"c_2","body":body}));
        assert!(messages.len() > 2);
        let mut parts = Parts::default();
        let mut missing = Parts::default();
        for (i, text) in messages.iter().enumerate() {
            assert!(text.len() < 8000);
            let packet = serde_json::from_str(text).unwrap();
            assert_eq!(parts.receive(&packet).as_ref(), (i + 1 == messages.len()).then_some(&body));
            if i != 1 {
                assert!(missing.receive(&packet).is_none());
            }
        }
    }

    #[test]
    fn grid_roster_survives_sync_and_is_cleared_when_card_goes_private() {
        let doc = Doc::new();
        let map = doc.get_or_insert_map("objects");
        let mut card = json!({"kind":"panel","panel":"huddle","id":"p"});
        map.insert(&mut doc.transact_mut(), "p", Any::from_json(&card.to_string()).unwrap());
        let now = 1_800_000_000_123i64;
        let state = json!({"people":["Kai"],"liveSince":now,"recording":null});
        grid_update(&doc, "p", state.clone(), now).unwrap();
        let copy = doc_from(&whole(&doc), &[]);
        assert!(invalid_rooms(&copy).is_empty());
        assert!(
            grid_update(&copy, "p", state, now + 1000).is_none(),
            "a heartbeat writes no new Grid update"
        );
        card["meeting"] = json!({"private":true});
        copy.get_or_insert_map("objects")
            .insert(&mut copy.transact_mut(), "p", Any::from_json(&card.to_string()).unwrap());
        assert_eq!(invalid_rooms(&copy), vec!["p"]);
        assert!(clear(&copy, "p", now + 2000).is_some());
        assert!(invalid_rooms(&copy).is_empty());
        assert!(clear(&copy, "p", now + 3000).is_none());
    }
}
