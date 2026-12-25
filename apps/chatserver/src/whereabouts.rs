//! Who is where, through this server. Teammates on different computers each run their own Foundation server, so a
//! grid's own presence never leaves the computer it is on; this server is where they can see each other.
//!
//! - **A window says** which grid it has open, on the chat socket: `{ t: "where", board: string | null, name:
//!   string | null }` (null when none; `name` is the grid's title, for people who don't have that grid). The board id
//!   is just a string the clients agree on. It is kept per connection (`chat_where`, one row a socket).
//! - **Everyone signed in hears** the protocol's `{ t: "where", rev, boards: Record<string, WhereBoard> }` when the
//!   list itself changes, gathered for a moment first (400 ms), and `GET /api/whereabouts` answers the same
//!   `{ boards }`. A person is there once per grid however many windows they have on it, and is named and coloured
//!   by their account, never by what a window claims. `agents` is always empty here: agents live on Foundation's own
//!   server. A board's `name` rides along beside `people` and `agents`.
//! - **Across instances**: a row carries a heartbeat. The instance holding a socket refreshes its rows every 20 s;
//!   a row not refreshed for 60 s no longer counts, so a dead instance's people fade within about a minute. Every
//!   instance looks again on its own heartbeat and tells its sockets if the picture changed.

use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::atomic::Ordering,
    time::Duration,
};

use axum::{Json, extract::State, http::HeaderMap};
use serde_json::{Map, Value, json};

use crate::{St, auth::User, auth::require_user, error::Result, hub, util::now_ms};

/// a row not refreshed for this long is no longer there
pub const WHERE_MS: i64 = 60_000;
pub const HEARTBEAT: Duration = Duration::from_secs(20);
/// how long changes are gathered before anyone is told (a person arriving opens several sockets in a row)
pub const SETTLE: Duration = Duration::from_millis(400);
const TEXT_MAX: usize = 120;

/// what a window said, tidied: a board id (or none), and the grid's title
pub fn said(m: &Value) -> (Option<String>, Option<String>) {
    let clean = |v: &Value| v.as_str().map(|s| s.trim().chars().filter(|c| !c.is_control()).take(TEXT_MAX).collect::<String>()).filter(|s| !s.is_empty());
    let board = clean(&m["board"]);
    let name = if board.is_some() { clean(&m["name"]) } else { None };
    (board, name)
}

/// one socket's row: (board, the grid's title, user id, account name, account colour)
pub type Row = (String, Option<String>, String, String, String);
/// a grid being gathered: its title, and its people as (id, name, colour)
type Grid<'a> = (Option<&'a str>, Vec<(&'a str, &'a str, &'a str)>);

/// One row per connection → the picture: per grid, each person once (by account), sorted by name.
pub fn picture_of(rows: &[Row]) -> Value {
    let mut boards: BTreeMap<&str, Grid> = BTreeMap::new();
    for (board, title, id, name, color) in rows {
        let b = boards.entry(board.as_str()).or_default();
        // one title a grid, the same whichever row is read first
        if let Some(t) = title.as_deref()
            && b.0.is_none_or(|cur| t < cur)
        {
            b.0 = Some(t);
        }
        if !b.1.iter().any(|p| p.0 == id) {
            b.1.push((id, name, color));
        }
    }
    let mut out = Map::new();
    for (board, (title, mut people)) in boards {
        people.sort_by(|a, b| a.1.to_lowercase().cmp(&b.1.to_lowercase()).then(a.0.cmp(b.0)));
        let mut v = json!({
            "people": people.iter().map(|(id, name, color)| json!({ "id": id, "name": name, "color": color })).collect::<Vec<_>>(),
            "agents": [],
        });
        if let Some(t) = title {
            v["name"] = json!(t);
        }
        out.insert(board.to_string(), v);
    }
    Value::Object(out)
}

/// A socket's row with whose it is: the row, that person's address (lowercase) and their account's role
pub type Said = (Row, String, String);
/// the restricted grids on this server, each with the addresses it is for
pub type Restricted = HashMap<String, HashSet<String>>;

/// What one person is told. A board id is only a string the windows agree on, and most are grids on people's own
/// computers; but a grid that lives on THIS server and is restricted stays with its people here too: nobody else
/// is told it is open, what it is called or who is on it, and a window's claim to be on one its person can't see
/// counts for nothing. (An admin sees every grid, as in grids.rs.)
pub fn rows_for(rows: &[Said], restricted: &Restricted, email: &str, role: &str) -> Vec<Row> {
    let may = |board: &str, email: &str, role: &str| restricted.get(board).is_none_or(|for_| role == "admin" || for_.contains(email));
    rows.iter().filter(|(r, e, ro)| may(&r.0, email, role) && may(&r.0, e, ro)).map(|(r, _, _)| r.clone()).collect()
}

/// every socket's row, and this server's restricted grids, as they are now across every instance
async fn gathered(st: &St) -> Result<(Vec<Said>, Restricted)> {
    type Line = (String, Option<String>, String, String, String, String, String);
    let rows: Vec<Line> =
        sqlx::query_as("select w.board, w.name, u.id, u.name, u.color, lower(u.email), u.role from chat_where w join users u on u.id = w.user_id where w.seen_at > $1 order by w.board, w.conn_id").bind(now_ms() - WHERE_MS).fetch_all(&st.db).await?;
    let mut restricted = Restricted::new();
    let marked: Vec<(String, Option<String>)> = sqlx::query_as("select b.id, lower(m.email) from grid_boards b left join grid_members m on m.board_id = b.id where b.restricted").fetch_all(&st.db).await?;
    for (board, email) in marked {
        let for_ = restricted.entry(board).or_default();
        if let Some(e) = email {
            for_.insert(e);
        }
    }
    Ok((rows.into_iter().map(|(b, n, id, name, color, email, role)| ((b, n, id, name, color), email, role)).collect(), restricted))
}

/// who is on which grid now, across every instance, as this person may know it
pub async fn picture(st: &St, user: &User) -> Result<Value> {
    let (rows, restricted) = gathered(st).await?;
    Ok(picture_of(&rows_for(&rows, &restricted, &user.email.to_lowercase(), &user.role)))
}

/// GET /api/whereabouts → { boards }
pub async fn route(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    Ok(Json(json!({ "boards": picture(&st, &user).await? })))
}

/// a window says where it is (or that it is nowhere); every instance is told to look
pub async fn say(st: &St, conn_id: &str, user_id: &str, board: Option<&str>, name: Option<&str>) {
    let done = match board {
        Some(b) => sqlx::query("insert into chat_where (conn_id, user_id, board, name, seen_at) values ($1, $2, $3, $4, $5) on conflict (conn_id) do update set board = excluded.board, name = excluded.name, seen_at = excluded.seen_at")
            .bind(conn_id)
            .bind(user_id)
            .bind(b)
            .bind(name)
            .bind(now_ms())
            .execute(&st.db)
            .await,
        None => sqlx::query("delete from chat_where where conn_id = $1").bind(conn_id).execute(&st.db).await,
    };
    match done {
        Ok(_) => hub::publish(st, json!({ "t": "where" })).await,
        Err(e) => eprintln!("where: {e}"),
    }
}

/// something about who is where may have changed: once it settles, tell this instance's sockets if it did
pub fn may_have_changed(st: &St) {
    if st.hub.where_pending.swap(true, Ordering::SeqCst) {
        return;
    }
    let st = st.clone();
    tokio::spawn(async move {
        tokio::time::sleep(SETTLE).await;
        st.hub.where_pending.store(false, Ordering::SeqCst);
        tell_if_changed(&st).await;
    });
}

async fn tell_if_changed(st: &St) {
    let conns = st.hub.all();
    if conns.is_empty() {
        // nobody to tell; the next socket reads the picture itself
        *st.hub.where_last.lock().expect("where") = None;
        return;
    }
    let Ok((rows, restricted)) = gathered(st).await else { return };
    // has anything changed at all: the whole picture, and who each restricted grid is for
    let mut marks: Vec<(&String, Vec<&String>)> = restricted.iter().map(|(b, for_)| (b, { let mut v: Vec<&String> = for_.iter().collect(); v.sort(); v })).collect();
    marks.sort();
    let key = format!("{}{:?}", picture_of(&rows.iter().map(|r| r.0.clone()).collect::<Vec<_>>()), marks);
    {
        let mut last = st.hub.where_last.lock().expect("where");
        if last.as_deref() == Some(key.as_str()) {
            return;
        }
        *last = Some(key);
    }
    // each socket is told what its own person may know
    for c in conns {
        let now = picture_of(&rows_for(&rows, &restricted, &c.user.email.to_lowercase(), &c.user.role));
        c.send(json!({ "t": "where", "boards": now }));
    }
}

/// for as long as this instance runs: keep its sockets' rows fresh, drop long-dead rows, notice people who faded, and
/// tell who is due to be told (reach.rs)
pub fn start_heartbeat(st: St) {
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(HEARTBEAT).await;
            let ids: Vec<String> = st.hub.all().iter().map(|c| c.id.clone()).collect();
            if ids.is_empty() {
                continue;
            }
            let now = now_ms();
            let _ = sqlx::query("update chat_where set seen_at = $2 where conn_id = any($1)").bind(&ids).bind(now).execute(&st.db).await;
            let _ = sqlx::query("delete from chat_where where seen_at < $1").bind(now - 10 * WHERE_MS).execute(&st.db).await;
            tell_if_changed(&st).await;
            if let Err(e) = crate::reach::pass(&st, now_ms()).await {
                eprintln!("reach: {e}");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(board: &str, title: Option<&str>, id: &str, name: &str) -> Row {
        (board.into(), title.map(str::to_string), id.into(), name.into(), "#4a7bd0".into())
    }

    #[test]
    fn a_person_is_on_a_grid_once_however_many_windows_and_is_named_by_their_account() {
        let p = picture_of(&[
            row("b_kiln", Some("Kiln"), "u_kai", "Kai Moana"),
            row("b_kiln", None, "u_ada", "Ada Lovelace"),
            row("b_kiln", Some("Kiln"), "u_ada", "Ada Lovelace"),
            row("b_shop", None, "u_ada", "Ada Lovelace"),
        ]);
        assert_eq!(
            p,
            json!({
                "b_kiln": { "name": "Kiln", "agents": [], "people": [
                    { "id": "u_ada", "name": "Ada Lovelace", "color": "#4a7bd0" },
                    { "id": "u_kai", "name": "Kai Moana", "color": "#4a7bd0" },
                ] },
                "b_shop": { "agents": [], "people": [{ "id": "u_ada", "name": "Ada Lovelace", "color": "#4a7bd0" }] },
            })
        );
        assert_eq!(picture_of(&[]), json!({}));
        // the same rows in another order are the same picture: nothing to tell anyone
        let a = picture_of(&[row("b", Some("One"), "u1", "A"), row("b", Some("Two"), "u2", "B")]);
        let b = picture_of(&[row("b", Some("Two"), "u2", "B"), row("b", Some("One"), "u1", "A")]);
        assert_eq!(a.to_string(), b.to_string());
    }

    #[test]
    fn a_restricted_grid_on_this_server_is_told_only_to_its_people() {
        let said = |board: &str, id: &str, email: &str, role: &str| -> Said { (row(board, Some("Title"), id, id), email.into(), role.into()) };
        let rows = vec![
            said("closed", "u_ada", "ada@x.co", "member"),
            said("closed", "u_mal", "mal@x.co", "member"), // a window claiming a grid its person can't see
            said("open", "u_mal", "mal@x.co", "member"),
            said("b_elsewhere", "u_ada", "ada@x.co", "member"),
        ];
        let restricted: Restricted = HashMap::from([("closed".to_string(), HashSet::from(["ada@x.co".to_string(), "kai@x.co".to_string()]))]);
        let boards = |email: &str, role: &str| -> Vec<String> { picture_of(&rows_for(&rows, &restricted, email, role)).as_object().unwrap().keys().cloned().collect() };
        assert_eq!(boards("kai@x.co", "member"), ["b_elsewhere", "closed", "open"]);
        assert_eq!(boards("boss@x.co", "admin"), ["b_elsewhere", "closed", "open"]);
        assert_eq!(boards("mal@x.co", "member"), ["b_elsewhere", "open"], "nobody else is told it is open or who is on it");
        assert_eq!(boards("new@x.co", "viewer"), ["b_elsewhere", "open"]);
        // and to its people, the claim of someone who can't see it counts for nothing
        let p = picture_of(&rows_for(&rows, &restricted, "kai@x.co", "member"));
        assert_eq!(p["closed"]["people"].as_array().unwrap().len(), 1);
        assert_eq!(p["closed"]["people"][0]["id"], "u_ada");
    }

    #[test]
    fn what_a_window_says_is_tidied() {
        assert_eq!(said(&json!({ "t": "where", "board": " b_kiln ", "name": "Kiln\u{7}" })), (Some("b_kiln".into()), Some("Kiln".into())));
        assert_eq!(said(&json!({ "t": "where", "board": null, "name": "Kiln" })), (None, None));
        assert_eq!(said(&json!({ "t": "where", "board": "", "name": null })), (None, None));
        assert_eq!(said(&json!({ "t": "where", "board": 7 })), (None, None));
        assert_eq!(said(&json!({ "t": "where", "board": "x".repeat(500) })).0.unwrap().len(), 120);
    }
}
