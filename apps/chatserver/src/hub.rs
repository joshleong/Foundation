//! Who is connected to this instance, and how an event reaches every instance's sockets.
//!
//! On Vercel many instances run at once and a socket lives on one of them. A write anywhere is announced with
//! `pg_notify('chatform', …)` (a small JSON: what changed and its id, well under Postgres's 8000-byte payload);
//! every instance LISTENs and delivers it to its own sockets, reading what it needs from the database and
//! checking, socket by socket, that its person may see it. If the listener is down, this instance delivers its own
//! writes directly, so one instance alone (a local run) never loses an event.

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::AtomicBool,
    },
    time::Duration,
};

use serde_json::{Value, json};
use sqlx::postgres::PgListener;
use tokio::sync::{mpsc, watch};

use crate::{
    St,
    auth::User,
    chat::{can_see, channel_row, channel_view, is_open, is_viewer, member_ids, message_json},
    error::Result,
    util::now_ms,
};

/// a socket that hasn't said anything for this long is no longer online (the client pings every 25 s)
pub const ONLINE_MS: i64 = 90_000;
pub const CHANNEL: &str = "chatform";

pub struct Conn {
    pub id: String,
    pub user: User,
    tx: mpsc::UnboundedSender<String>,
    /// events on this socket count up by one from its hello (0); a gap tells the client to catch up
    rev: Mutex<u64>,
    pub meeting: Mutex<Option<String>>,
    /// the session this socket was opened with (its hash); the socket ends when it does
    pub session: Option<String>,
    /// told to end (its session ended): ws.rs hears this and closes
    pub end: tokio::sync::Notify,
    /// asked to check again now who its person is (events may have been missed)
    pub ask: tokio::sync::Notify,
}

impl Conn {
    pub fn new(id: String, user: User, tx: mpsc::UnboundedSender<String>) -> Self {
        Self::with_session(id, user, None, tx)
    }
    /// a socket's connection, with the session it was opened with
    pub fn with_session(id: String, user: User, session: Option<String>, tx: mpsc::UnboundedSender<String>) -> Self {
        Self { id, user, tx, rev: Mutex::new(0), meeting: Mutex::new(None), session, end: tokio::sync::Notify::new(), ask: tokio::sync::Notify::new() }
    }
    /// Leave a gap in this socket's revs, then say something harmless so it shows now: the app catches up on a gap
    /// (the list again, and the open channel since it last heard). For when this instance may have missed events.
    pub fn resync(&self, ev: Value) {
        *self.rev.lock().expect("rev") += 1;
        self.send(ev);
    }
    /// stamp the next rev and queue it, under one lock so revs leave in order
    pub fn send(&self, mut ev: Value) {
        let mut rev = self.rev.lock().expect("rev");
        *rev += 1;
        ev["rev"] = json!(*rev);
        let _ = self.tx.send(ev.to_string());
    }
}

#[derive(Default)]
pub struct Hub {
    conns: Mutex<HashMap<String, Arc<Conn>>>,
    listening: watch::Sender<bool>,
    /// who is where as this instance's sockets were last told (whereabouts.rs), and whether a look is already waiting
    pub where_last: Mutex<Option<String>>,
    pub where_pending: AtomicBool,
}

impl Hub {
    pub fn add(&self, c: Arc<Conn>) {
        self.conns.lock().expect("conns").insert(c.id.clone(), c);
    }
    pub fn remove(&self, id: &str) {
        self.conns.lock().expect("conns").remove(id);
    }
    pub fn all(&self) -> Vec<Arc<Conn>> {
        self.conns.lock().expect("conns").values().cloned().collect()
    }
    pub fn listening(&self) -> bool {
        *self.listening.borrow()
    }
    pub(crate) async fn wait_until_listening(&self) {
        // Subscribe before checking. LISTEN can finish between the caller's check and this one.
        let _ = self.listening.subscribe().wait_for(|ready| *ready).await;
    }
    pub fn count(&self) -> usize {
        self.conns.lock().expect("conns").len()
    }
}

/// Tell every instance (this one included) that something changed. The other instances are always told: whether
/// THIS instance's listener is up says nothing about theirs (an instance that has just started, or whose line
/// dropped, used to tell only its own sockets). This instance hears it back through its listener when that is up,
/// and delivers it itself when it is not; if the listener comes up in between, an event can arrive here twice,
/// which is harmless (a grid's rows are passed on once by their number; a chat event is the same message again).
pub async fn publish(st: &St, payload: Value) {
    let heard_here = st.hub.listening();
    let told = match sqlx::query("select pg_notify($1, $2)").bind(CHANNEL).bind(payload.to_string()).execute(&st.db).await {
        Ok(_) => true,
        Err(e) => {
            eprintln!("notify: {e}");
            false
        }
    };
    if !(heard_here && told) {
        deliver(st, payload).await;
    }
}

/// This instance is listening (again): whatever was announced while it was not is gone from the line, so its
/// sockets are brought up to date from the database. Each grid's sockets get the rows they have not had; each chat
/// socket is told to catch up and asked again who it is.
async fn caught_up(st: &St) {
    // A grid's sockets get the grid whole (rows written and already folded into it during the gap are in no log to
    // read back), and each is asked again whether it is still allowed and still on the grid it opened: the event
    // that would have closed it may be among those lost.
    crate::grids::resync(st).await;
    let online = online(st).await.unwrap_or_default();
    for c in st.hub.all() {
        c.resync(json!({ "t": "presence", "online": online }));
        c.ask.notify_one();
    }
}

/// who is online: anyone with a socket on any instance that has spoken in the last 90 seconds
pub async fn online(st: &St) -> Result<Vec<String>> {
    let rows: Vec<(String,)> = sqlx::query_as("select distinct user_id from chat_online where seen_at > $1 order by user_id").bind(now_ms() - ONLINE_MS).fetch_all(&st.db).await?;
    Ok(rows.into_iter().map(|r| r.0).collect())
}

/// listen for every instance's events, for as long as this instance runs (reconnecting if the line drops)
pub fn start_listener(st: St) {
    tokio::spawn(async move {
        let mut wait = Duration::from_millis(500);
        let mut reconnect = false;
        loop {
            match PgListener::connect(&st.cfg.listen_url).await {
                Ok(mut l) => {
                    if let Err(e) = l.listen(CHANNEL).await {
                        eprintln!("listen: {e}");
                    } else {
                        wait = Duration::from_millis(500);
                        if reconnect { crate::grids::huddles::reconnect(&st); }
                        reconnect = true;
                        st.hub.listening.send_replace(true);
                        caught_up(&st).await;
                        // `try_recv`, not `recv`: `recv` mends a dropped line by itself and says nothing, and what
                        // was announced meanwhile is gone. Here a dropped line ends the loop, and the line made
                        // next brings every socket up to date (caught_up) before it listens on.
                        loop {
                            match l.try_recv().await {
                                Ok(Some(n)) => {
                                    if let Ok(v) = serde_json::from_str::<Value>(n.payload()) {
                                        // WebRTC descriptions, candidates and parts of a large offer must stay in order.
                                        if v["t"] == "huddle" {
                                            crate::grids::huddles::deliver(&st, &v);
                                        } else {
                                            let st = st.clone();
                                            tokio::spawn(async move { deliver(&st, v).await });
                                        }
                                    }
                                }
                                Ok(None) => {
                                    eprintln!("listener: the line dropped");
                                    break;
                                }
                                Err(e) => {
                                    eprintln!("listener: {e}");
                                    break;
                                }
                            }
                        }
                        st.hub.listening.send_replace(false);
                    }
                }
                Err(e) => eprintln!("listener connect: {e}"),
            }
            tokio::time::sleep(wait).await;
            wait = (wait * 2).min(Duration::from_secs(30));
        }
    });
}

/// the sockets here whose person may see a channel of this kind with these members
fn visible(conns: &[Arc<Conn>], kind: &str, members: &[String]) -> Vec<Arc<Conn>> {
    conns.iter().filter(|c| (is_open(kind) && !is_viewer(&c.user)) || members.contains(&c.user.id)).cloned().collect()
}

/// deliver one event to this instance's sockets
pub async fn deliver(st: &St, v: Value) {
    if let Err(e) = deliver_inner(st, &v).await {
        eprintln!("deliver {}: {e}", v["t"]);
    }
}

async fn deliver_inner(st: &St, v: &Value) -> Result<()> {
    if matches!(v["t"].as_str(), Some("huddle" | "grid-members" | "grid-reset" | "grid-role" | "session-ended")) {
        crate::grids::huddles::deliver(st, v);
    }
    // a grid's events go to its own sockets (grids.rs), whether or not anyone has ChatForm open here
    if v["t"].as_str().is_some_and(|t| t.starts_with("grid")) {
        return crate::grids::deliver(st, v).await;
    }
    if v["t"] == "session-ended" {
        crate::grids::session_ended(st, v["s"].as_str().unwrap_or(""));
    }
    let conns = st.hub.all();
    if conns.is_empty() {
        return Ok(());
    }
    // a session ended: the chat sockets it opened here close (a grid's are closed in grids.rs, above)
    if v["t"] == "session-ended" {
        for c in conns.iter().filter(|c| c.session.is_some() && c.session.as_deref() == v["s"].as_str()) {
            c.end.notify_one();
        }
        return Ok(());
    }
    let t = v["t"].as_str().unwrap_or("");
    match t {
        "meet" => {
            for c in &conns {
                if v["to"].as_str() == Some(c.user.id.as_str()) && c.meeting.lock().expect("meeting").as_deref() == v["room"].as_str() {
                    c.send(v.clone());
                }
            }
        }
        "message" | "message-changed" => {
            let id = v["id"].as_str().unwrap_or("");
            let Some(message) = message_json(st, id).await? else { return Ok(()) };
            let channel = message["channel"].as_str().unwrap_or("").to_string();
            let Some(c) = channel_row(st, &channel).await? else { return Ok(()) };
            let members = member_ids(st, &c.id).await?;
            let to = visible(&conns, &c.kind, &members);
            let mut ev = json!({ "t": t, "message": message });
            if let Some(r) = v["requestId"].as_str() {
                ev["requestId"] = json!(r);
            }
            for conn in &to {
                conn.send(ev.clone());
            }
            // a reply changes its thread's first message (its count, last reply, repliers)
            if let Some(root) = message["root"].as_str()
                && let Some(rm) = message_json(st, root).await? {
                    for conn in &to {
                        conn.send(json!({ "t": "message-changed", "message": rm }));
                    }
                }
            // and the channel's place in everyone's list
            if t == "message" {
                for conn in &to {
                    conn.send(json!({ "t": "channel", "channel": channel_view(st, &conn.user, &c).await? }));
                }
            }
        }
        "channel" => {
            let id = v["channel"].as_str().unwrap_or("");
            let Some(c) = channel_row(st, id).await? else { return Ok(()) };
            for conn in &conns {
                if can_see(st, &conn.user, &c).await? {
                    conn.send(json!({ "t": "channel", "channel": channel_view(st, &conn.user, &c).await? }));
                }
            }
        }
        "member" => {
            let channel = v["channel"].as_str().unwrap_or("");
            let user = v["user"].as_str().unwrap_or("");
            let Some(c) = channel_row(st, channel).await? else { return Ok(()) };
            let who: Option<(String, String, String)> = sqlx::query_as("select id, name, color from users where id = $1").bind(user).fetch_optional(&st.db).await?;
            let Some((id, name, color)) = who else { return Ok(()) };
            let party = json!({ "kind": "person", "id": id, "name": name, "color": color });
            let members = member_ids(st, &c.id).await?;
            for conn in visible(&conns, &c.kind, &members) {
                conn.send(json!({ "t": "member", "channel": c.id, "party": party, "joined": v["joined"] }));
            }
            // the person who joined or left: the channel as their list shows it now
            for conn in conns.iter().filter(|x| x.user.id == user) {
                if can_see(st, &conn.user, &c).await? {
                    conn.send(json!({ "t": "channel", "channel": channel_view(st, &conn.user, &c).await? }));
                } else {
                    conn.send(json!({ "t": "channel-gone", "channel": c.id }));
                }
            }
        }
        "read" => {
            let user = v["user"].as_str().unwrap_or("");
            for conn in conns.iter().filter(|c| c.user.id == user) {
                conn.send(json!({ "t": "read", "channel": v["channel"], "readSeq": v["readSeq"], "mentions": v["mentions"] }));
            }
        }
        "typing" => {
            let channel = v["channel"].as_str().unwrap_or("");
            let Some(c) = channel_row(st, channel).await? else { return Ok(()) };
            let members = member_ids(st, &c.id).await?;
            let from = v["party"]["id"].as_str().unwrap_or("");
            for conn in visible(&conns, &c.kind, &members).into_iter().filter(|c| c.user.id != from) {
                conn.send(json!({ "t": "typing", "channel": c.id, "root": v["root"], "party": v["party"] }));
            }
        }
        // who is where may have changed: looked at once it settles, and told only if the list is different
        "where" => crate::whereabouts::may_have_changed(st),
        "presence" => {
            let list = online(st).await?;
            for conn in &conns {
                conn.send(json!({ "t": "presence", "online": list }));
            }
        }
        _ => {}
    }
    Ok(())
}
