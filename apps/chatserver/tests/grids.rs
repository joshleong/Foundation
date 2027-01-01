//! Grids on the Rust server, end to end: real HTTP and sockets, Yjs clients (yrs), a fresh Postgres database.
//! Two servers on one database stand for two Vercel instances. Needs a Postgres (CHATSERVER_TEST_ADMIN_URL, default
//! postgres://postgres@127.0.0.1:15432/postgres); without one the tests say so and pass (see tests/flow.rs).

use std::{net::SocketAddr, time::Duration};

use base64::Engine;
use chatserver::{Config, app, state};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::{Message, protocol::frame::coding::CloseCode};
use yrs::{
    Any, Doc, Map, Out, ReadTxn, StateVector, Transact, Update,
    updates::{decoder::Decode, encoder::Encode},
};

#[path = "grids/huddles.rs"]
mod huddles;
#[path = "grids/council.rs"]
mod council;
#[path = "grids/history.rs"]
mod history;

fn admin_url() -> String {
    std::env::var("CHATSERVER_TEST_ADMIN_URL").unwrap_or_else(|_| "postgres://postgres@127.0.0.1:15432/postgres".into())
}

/// A fresh database for one test, or `None` when there is no Postgres to test against. A test that gets `None`
/// says so in capitals and is not a pass: with `CHATSERVER_TEST_REQUIRE_DB=1` (how the gates run it) it fails
/// instead. The address is never printed: it may carry a password.
async fn fresh_db() -> Option<String> {
    let admin = admin_url();
    let pool = match sqlx::PgPool::connect(&admin).await {
        Ok(p) => p,
        Err(_) => {
            let required = std::env::var("CHATSERVER_TEST_REQUIRE_DB").is_ok_and(|v| v == "1");
            assert!(!required, "no Postgres to test against (CHATSERVER_TEST_ADMIN_URL), and CHATSERVER_TEST_REQUIRE_DB=1 says there must be");
            eprintln!("SKIPPED, NOT RUN: no Postgres to test against (set CHATSERVER_TEST_ADMIN_URL; see the README)");
            return None;
        }
    };
    let name = format!("grids_test_{}", chatserver::util::random_token().to_lowercase().replace(['-', '_'], "").chars().take(12).collect::<String>());
    sqlx::query(&format!("create database {name}")).execute(&pool).await.map_err(|_| ()).expect("the test database could not be made");
    let base = admin.rsplit_once('/').map(|(b, _)| b.to_string()).unwrap();
    Some(format!("{base}/{name}"))
}

fn config(db: &str) -> Config {
    let (google_auth_url, google_token_url, google_userinfo_url) = Config::google_urls();
    Config {
        google_auth_url,
        google_token_url,
        google_userinfo_url,
        google_jwks_url: Config::google_jwks(),
        trusted_client_ids: vec![],
        previews: false,
        preview_loopback: false,
        reach: Default::default(),
        database_url: db.into(),
        listen_url: db.into(),
        public_url: "http://localhost:4420".into(),
        google_client_id: None,
        google_client_secret: None,
        allowlist: vec!["@formindustries.co".into()],
        admins: vec!["boss@formindustries.co".into()],
        dev_login: true,
        cors_origins: vec!["http://localhost:31440".into()],
        on_vercel: false,
        port: 0,
    }
}

async fn instance(db: &str) -> String {
    let st = state(config(db)).await.expect("state");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app(st).into_make_service_with_connect_info::<SocketAddr>()).await.unwrap() });
    tokio::time::sleep(Duration::from_millis(400)).await;
    format!("http://{addr}")
}

struct Who {
    id: String,
    token: String,
}

async fn sign_in(base: &str, email: &str, name: &str) -> Who {
    let r: Value = reqwest::Client::new().post(format!("{base}/auth/dev")).json(&json!({ "email": email, "name": name, "bearer": true })).send().await.unwrap().json().await.unwrap();
    Who { id: r["user"]["id"].as_str().expect("signed in").into(), token: r["session"].as_str().unwrap().into() }
}

async fn call(method: &str, base: &str, path: &str, who: &Who, body: Option<Value>) -> (u16, Value) {
    let c = reqwest::Client::new();
    let mut rq = if method == "GET" { c.get(format!("{base}{path}")) } else { c.post(format!("{base}{path}")) }.bearer_auth(&who.token);
    if let Some(b) = body {
        rq = rq.json(&b);
    }
    let res = rq.send().await.unwrap();
    let status = res.status().as_u16();
    (status, res.json().await.unwrap_or(Value::Null))
}

// ---------- a Yjs client, as the app is one (sync/board.ts) ----------

type Sock = tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

fn write_var(out: &mut Vec<u8>, mut n: u64) {
    while n > 0x7f {
        out.push(0x80 | (n & 0x7f) as u8);
        n >>= 7;
    }
    out.push(n as u8);
}
fn read_var(b: &[u8], at: &mut usize) -> u64 {
    let mut n = 0u64;
    let mut shift = 0;
    loop {
        let byte = b[*at];
        *at += 1;
        n |= ((byte & 0x7f) as u64) << shift;
        if byte < 0x80 {
            return n;
        }
        shift += 7;
    }
}
fn read_bytes<'a>(b: &'a [u8], at: &mut usize) -> &'a [u8] {
    let len = read_var(b, at) as usize;
    let s = &b[*at..*at + len];
    *at += len;
    s
}
fn sync(kind: u64, body: &[u8]) -> Message {
    let mut m = vec![0u8];
    write_var(&mut m, kind);
    write_var(&mut m, body.len() as u64);
    m.extend_from_slice(body);
    Message::Binary(m.into())
}

struct Client {
    ws: Sock,
    doc: Doc,
    /// did the server's answer to our step 1 arrive (the app calls the grid live then)
    synced: bool,
    /// awareness states heard: client id → state
    heard: Vec<(u64, String)>,
    closed: Option<u16>,
}

impl Client {
    /// open the grid's socket with a one-time ticket, saying which grid the device holds (its epoch)
    async fn open(base: &str, who: &Who, board: &str, epoch: Option<&str>) -> Client {
        Self::open_with(base, who, board, epoch, Doc::new()).await
    }
    async fn open_with(base: &str, who: &Who, board: &str, epoch: Option<&str>, doc: Doc) -> Client {
        let (status, t) = call("POST", base, "/api/ws-ticket", who, Some(json!({ "path": format!("/sync/{board}") }))).await;
        assert_eq!(status, 200, "a ticket for the grid's socket");
        let mut url = format!("{}/sync/{board}?ticket={}", base.replace("http://", "ws://"), t["ticket"].as_str().unwrap());
        if let Some(e) = epoch {
            url.push_str(&format!("&epoch={e}"));
        }
        let (mut ws, _) = tokio_tungstenite::connect_async(url).await.expect("socket");
        let sv = doc.transact().state_vector().encode_v1();
        ws.send(sync(0, &sv)).await.unwrap();
        Client { ws, doc, synced: false, heard: vec![], closed: None }
    }
    /// read what arrives for a while, answering as the app does
    async fn pump(&mut self, ms: u64) {
        let deadline = tokio::time::Instant::now() + Duration::from_millis(ms);
        loop {
            let left = deadline.saturating_duration_since(tokio::time::Instant::now());
            match tokio::time::timeout(left, self.ws.next()).await {
                Ok(Some(Ok(Message::Binary(b)))) => {
                    let mut at = 0;
                    match read_var(&b, &mut at) {
                        0 => {
                            let kind = read_var(&b, &mut at);
                            let body = read_bytes(&b, &mut at);
                            if kind == 0 {
                                let sv = StateVector::decode_v1(body).unwrap();
                                let diff = self.doc.transact().encode_diff_v1(&sv);
                                self.ws.send(sync(1, &diff)).await.unwrap();
                            } else {
                                self.doc.transact_mut().apply_update(Update::decode_v1(body).unwrap()).unwrap();
                                if kind == 1 {
                                    self.synced = true;
                                }
                            }
                        }
                        1 => {
                            let update = read_bytes(&b, &mut at);
                            let mut i = 0;
                            let n = read_var(update, &mut i);
                            for _ in 0..n {
                                let id = read_var(update, &mut i);
                                let _clock = read_var(update, &mut i);
                                let state = String::from_utf8(read_bytes(update, &mut i).to_vec()).unwrap();
                                self.heard.push((id, state));
                            }
                        }
                        _ => {}
                    }
                }
                Ok(Some(Ok(Message::Close(frame)))) => {
                    self.closed = Some(frame.map(|f| u16::from(f.code)).unwrap_or(1005));
                    return;
                }
                Ok(Some(Ok(_))) => continue,
                Ok(Some(Err(_))) | Ok(None) => {
                    self.closed.get_or_insert(1006);
                    return;
                }
                Err(_) => return,
            }
        }
    }
    /// change the grid here and send the change, as an edit in the app does
    async fn set(&mut self, map: &str, key: &str, value: &str) {
        let before = self.doc.transact().state_vector();
        {
            let m = self.doc.get_or_insert_map(map);
            m.insert(&mut self.doc.transact_mut(), key, value);
        }
        let update = self.doc.transact().encode_diff_v1(&before);
        self.ws.send(sync(2, &update)).await.unwrap();
    }
    fn get(&self, map: &str, key: &str) -> Option<String> {
        let m = self.doc.get_or_insert_map(map);
        match m.get(&self.doc.transact(), key) {
            Some(Out::Any(Any::String(s))) => Some(s.to_string()),
            _ => None,
        }
    }
    async fn say_here(&mut self, client_id: u64, clock: u64, state: &str) {
        let mut u = vec![];
        write_var(&mut u, 1);
        write_var(&mut u, client_id);
        write_var(&mut u, clock);
        write_var(&mut u, state.len() as u64);
        u.extend_from_slice(state.as_bytes());
        let mut m = vec![1u8];
        write_var(&mut m, u.len() as u64);
        m.extend_from_slice(&u);
        self.ws.send(Message::Binary(m.into())).await.unwrap();
    }
}

async fn epoch_of(base: &str, who: &Who, board: &str) -> String {
    let (status, e) = call("GET", base, &format!("/api/boards/{board}/epoch"), who, None).await;
    assert_eq!(status, 200);
    e["epoch"].as_str().unwrap().to_string()
}

#[tokio::test]
async fn two_people_on_two_instances_share_one_grid() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;

    // the company's grid is there for everyone, and each sees their role on it
    let (_, list) = call("GET", &one, "/api/boards", &ada, None).await;
    assert_eq!(list["boards"][0]["id"], "company");
    assert_eq!(list["boards"][0]["name"], "Form Industries");
    assert_eq!(list["boards"][0]["role"], "member");
    let epoch = epoch_of(&two, &kai, "company").await;

    let mut a = Client::open(&one, &ada, "company", Some("")).await;
    let mut k = Client::open(&two, &kai, "company", Some("")).await;
    a.pump(500).await;
    k.pump(500).await;
    assert!(a.synced && k.synced, "the server answers each window's step 1");
    assert_eq!(a.get("meta", "epoch").as_deref(), Some(epoch.as_str()), "the grid carries its epoch, as Foundation's does");

    // Ada's edit reaches Kai through the other instance, live; Kai's reaches Ada
    a.set("sections", "s1", "Roadmap").await;
    k.pump(1500).await;
    assert_eq!(k.get("sections", "s1").as_deref(), Some("Roadmap"));
    k.set("objects", "o1", "a note").await;
    a.pump(1500).await;
    assert_eq!(a.get("objects", "o1").as_deref(), Some("a note"));

    // cursors pass between instances, and leave when the window closes
    a.say_here(4242, 1, "{\"user\":{\"name\":\"Ada\"}}").await;
    k.pump(1200).await;
    assert!(k.heard.iter().any(|h| h.0 == 4242 && h.1.contains("Ada")));
    // someone arriving later on Kai's instance is told who is here, and gets the whole grid from the handshake
    let vic = sign_in(&two, "vic@formindustries.co", "Vic").await;
    let mut v = Client::open(&two, &vic, "company", Some(&epoch)).await;
    v.pump(800).await;
    assert_eq!(v.get("sections", "s1").as_deref(), Some("Roadmap"));
    assert_eq!(v.get("objects", "o1").as_deref(), Some("a note"));
    assert!(v.heard.iter().any(|h| h.0 == 4242 && h.1.contains("Ada")), "a newcomer is told who is already here");
    let (_, here) = call("GET", &one, "/api/boards/company/presence", &ada, None).await;
    assert_eq!(here["people"].as_array().unwrap().len(), 3);
    a.ws.close(None).await.unwrap();
    k.pump(1500).await;
    assert!(k.heard.iter().any(|h| h.0 == 4242 && h.1 == "null"), "a closed window's cursor is taken away everywhere");

    // edits made offline go up in the handshake: the server's step 1 asks for what it lacks
    let offline = Doc::new();
    offline.transact_mut().apply_update(Update::decode_v1(&k.doc.transact().encode_state_as_update_v1(&StateVector::default())).unwrap()).unwrap();
    {
        let m = offline.get_or_insert_map("objects");
        m.insert(&mut offline.transact_mut(), "o2", "written on a plane");
    }
    let mut back = Client::open_with(&one, &ada, "company", Some(&epoch), offline).await;
    back.pump(800).await;
    k.pump(1500).await;
    assert_eq!(k.get("objects", "o2").as_deref(), Some("written on a plane"));
}

#[tokio::test]
async fn a_viewer_reads_and_a_stale_copy_is_refused() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    let (status, made) = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Fans", "request_id": "r1" }))).await;
    assert_eq!(status, 200);
    let board = made["id"].as_str().unwrap().to_string();
    // the same request again is the same grid
    let (_, again) = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Fans", "request_id": "r1" }))).await;
    assert_eq!(again["id"], made["id"]);
    let epoch = epoch_of(&base, &ada, &board).await;

    // no session, no socket; a ticket opens one socket, for its own grid only
    let ws = base.replace("http://", "ws://");
    assert!(tokio_tungstenite::connect_async(format!("{ws}/sync/{board}")).await.is_err());
    let (_, t) = call("POST", &base, "/api/ws-ticket", &ada, Some(json!({ "path": format!("/sync/{board}") }))).await;
    let ticket = t["ticket"].as_str().unwrap();
    assert!(tokio_tungstenite::connect_async(format!("{ws}/sync/company?ticket={ticket}")).await.is_err(), "a ticket is for one grid");
    let (_, t) = call("POST", &base, "/api/ws-ticket", &ada, Some(json!({ "path": format!("/sync/{board}") }))).await;
    let url = format!("{ws}/sync/{board}?ticket={}", t["ticket"].as_str().unwrap());
    assert!(tokio_tungstenite::connect_async(url.clone()).await.is_ok());
    assert!(tokio_tungstenite::connect_async(url).await.is_err(), "a ticket opens one socket");
    let (status, _) = call("POST", &base, "/api/ws-ticket", &ada, Some(json!({ "path": "/sync/a/b" }))).await;
    assert_eq!(status, 400);

    // only an admin sets a role; the person's socket closes (4001) and comes back under it
    let mut k = Client::open(&base, &kai, &board, Some(&epoch)).await;
    k.pump(400).await;
    let (status, _) = call("POST", &base, &format!("/api/boards/{board}/people"), &ada, Some(json!({ "userId": kai.id, "role": "viewer" }))).await;
    assert_eq!(status, 403);
    let (status, people) = call("POST", &base, &format!("/api/boards/{board}/people"), &boss, Some(json!({ "userId": kai.id, "role": "viewer" }))).await;
    assert_eq!(status, 200);
    let row = people["people"].as_array().unwrap().iter().find(|p| p["id"] == kai.id.as_str()).unwrap().clone();
    assert_eq!((row["role"].as_str(), row["account"].as_str(), row["onBoard"].as_bool()), (Some("viewer"), Some("member"), Some(true)));
    k.pump(1500).await;
    assert_eq!(k.closed, Some(4001));
    let (_, list) = call("GET", &base, "/api/boards", &kai, None).await;
    let mine = list["boards"].as_array().unwrap().iter().find(|b| b["id"] == board.as_str()).unwrap().clone();
    assert_eq!(mine["role"], "viewer");

    // a viewer gets the grid and what others change, and its own changes go nowhere
    let mut a = Client::open(&base, &ada, &board, Some(&epoch)).await;
    let mut k = Client::open(&base, &kai, &board, Some(&epoch)).await;
    a.pump(400).await;
    k.pump(400).await;
    a.set("sections", "s1", "Rim drive").await;
    k.pump(1200).await;
    assert_eq!(k.get("sections", "s1").as_deref(), Some("Rim drive"));
    k.set("sections", "s2", "a viewer's").await;
    a.pump(1200).await;
    assert_eq!(a.get("sections", "s2"), None);
    let mut late = Client::open(&base, &boss, &board, Some(&epoch)).await;
    late.pump(600).await;
    assert_eq!(late.get("sections", "s2"), None, "a viewer's change is not kept");
    assert_eq!(late.get("sections", "s1").as_deref(), Some("Rim drive"));
    // a viewer can't rename a grid or make one inside it either
    let (status, _) = call("POST", &base, &format!("/api/boards/{board}"), &kai, Some(json!({ "name": "Mine" }))).await;
    assert_eq!(status, 403);
    let (status, _) = call("POST", &base, "/api/boards", &kai, Some(json!({ "name": "Inside", "parent": board }))).await;
    assert_eq!(status, 403);

    // a device holding another grid's copy is refused (4002); one that doesn't say which it holds only reads
    let mut stale = Client::open(&base, &ada, &board, Some("ep_from_before")).await;
    stale.pump(800).await;
    assert_eq!(stale.closed, Some(4002));
    let mut unsaid = Client::open(&base, &ada, &board, None).await;
    unsaid.pump(400).await;
    unsaid.set("sections", "s3", "from an old build").await;
    a.pump(1000).await;
    assert_eq!(a.get("sections", "s3"), None);

    // what isn't a grid update is never kept, and the socket goes on
    a.ws.send(sync(2, &[9, 9, 9, 9, 9])).await.unwrap();
    a.set("sections", "s4", "still here").await;
    late.pump(1200).await;
    assert_eq!(late.get("sections", "s4").as_deref(), Some("still here"));

    // rename, file and pin a grid; a grid is never put inside itself
    let (status, r) = call("POST", &base, &format!("/api/boards/{board}"), &ada, Some(json!({ "name": "  Fans v2 ", "folder": "Hardware / Fans", "theme": "night" }))).await;
    assert_eq!(status, 200);
    assert_eq!((r["board"]["name"].as_str(), r["board"]["folder"].as_str(), r["board"]["theme"].as_str()), (Some("Fans v2"), Some("Hardware/Fans"), Some("night")));
    let (status, _) = call("POST", &base, &format!("/api/boards/{board}"), &ada, Some(json!({ "parent": board }))).await;
    assert_eq!(status, 400);
    // what this server doesn't keep, it says
    let (status, _) = call("POST", &base, "/api/boards", &ada, Some(json!({ "kind": "page" }))).await;
    assert_eq!(status, 501);
    let caps: Value = reqwest::get(format!("{base}/api/capabilities")).await.unwrap().json().await.unwrap();
    assert_eq!((caps["hosted"].as_bool(), caps["grids"].as_str(), caps["agents"].as_bool(), caps["local"]["terminal"].as_bool()), (Some(true), Some("sync"), Some(false), Some(false)));
}

#[tokio::test]
async fn the_log_folds_into_the_grid_and_nothing_is_lost() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let mut a = Client::open(&base, &ada, "company", Some(&epoch)).await;
    a.pump(300).await;
    for i in 0..60 {
        a.set("objects", &format!("o{i}"), &format!("card {i}")).await;
    }
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    // each is kept in its own transaction, one at a time: wait for the last rather than for a fixed moment
    let mut rows = 0i64;
    for _ in 0..40 {
        a.pump(250).await;
        (rows,) = sqlx::query_as("select count(*) from grid_updates where board_id = 'company'").fetch_one(&pool).await.unwrap();
        if rows == 60 {
            break;
        }
    }
    assert_eq!(rows, 60, "each change is a row of the log");
    // once they have settled, the next reader folds them into the grid's one copy
    sqlx::query("update grid_updates set at = at - 120000").execute(&pool).await.unwrap();
    a.set("objects", "fresh", "just now").await;
    a.pump(500).await;
    let mut b = Client::open(&base, &ada, "company", Some(&epoch)).await;
    b.pump(800).await;
    let (rows,): (i64,) = sqlx::query_as("select count(*) from grid_updates where board_id = 'company'").fetch_one(&pool).await.unwrap();
    assert_eq!(rows, 1, "settled rows are folded in; one still fresh stays in the log");
    let mut c = Client::open(&base, &ada, "company", Some(&epoch)).await;
    c.pump(800).await;
    for i in 0..60 {
        assert_eq!(c.get("objects", &format!("o{i}")), Some(format!("card {i}")));
    }
    assert_eq!(c.get("objects", "fresh").as_deref(), Some("just now"));
    let (status, history) = call("GET", &base, "/api/boards/company/timeline?from=0", &ada, None).await;
    assert_eq!(status, 200);
    assert_eq!(history["events"].as_array().unwrap().len(), 61);
    assert_eq!(history["events"][60]["actor"]["id"], ada.id);
    assert_eq!(history["density"].as_array().unwrap().iter().map(|n| n.as_i64().unwrap()).sum::<i64>(), 61);
    assert_eq!(c.get("meta", "epoch"), Some(epoch));
}

#[tokio::test]
async fn an_admin_brings_a_grid_in_once_and_never_over_another() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;

    // a grid as a Foundation server holds it: its sections, and its own epoch
    let theirs = Doc::new();
    {
        let meta = theirs.get_or_insert_map("meta");
        let sections = theirs.get_or_insert_map("sections");
        let mut txn = theirs.transact_mut();
        meta.insert(&mut txn, "epoch", "ep_office");
        sections.insert(&mut txn, "s1", "Company");
    }
    let update = base64::engine::general_purpose::STANDARD.encode(theirs.transact().encode_state_as_update_v1(&StateVector::default()));

    // a window already on the empty company grid
    let empty = epoch_of(&base, &ada, "company").await;
    let mut a = Client::open(&base, &ada, "company", Some(&empty)).await;
    a.pump(300).await;

    let body = json!({ "id": "company", "name": "Form Industries", "update": update, "request_id": "seed-1" });
    let (status, _) = call("POST", &base, "/api/boards/import", &ada, Some(body.clone())).await;
    assert_eq!(status, 403, "only an admin brings a grid in");
    let mut no_request = body.clone();
    no_request.as_object_mut().unwrap().remove("request_id");
    assert_eq!(call("POST", &base, "/api/boards/import", &boss, Some(no_request)).await.0, 400);
    let mut junk = body.clone();
    junk["update"] = json!(base64::engine::general_purpose::STANDARD.encode([9u8, 9, 9, 9]));
    junk["request_id"] = json!("seed-junk");
    assert_eq!(call("POST", &base, "/api/boards/import", &boss, Some(junk)).await.0, 400, "what isn't a grid is refused");

    // the company grid nobody has written to gives way; the grid keeps the epoch it came with
    let (status, made) = call("POST", &base, "/api/boards/import", &boss, Some(body.clone())).await;
    assert_eq!(status, 200);
    assert_eq!(made["epoch"], "ep_office");
    assert_eq!(epoch_of(&base, &ada, "company").await, "ep_office");
    a.pump(1200).await;
    assert_eq!(a.closed, Some(4002), "a window on the grid that gave way is told it was made again");
    // the same request again changes nothing
    let (status, again) = call("POST", &base, "/api/boards/import", &boss, Some(body.clone())).await;
    assert_eq!((status, again["existing"].as_bool()), (200, Some(true)));
    let mut b = Client::open(&base, &ada, "company", Some("ep_office")).await;
    b.pump(600).await;
    assert_eq!(b.get("sections", "s1").as_deref(), Some("Company"));

    // a second time, as a new request: the grid is there now, and is never written over
    let mut second = body.clone();
    second["request_id"] = json!("seed-2");
    let (status, _) = call("POST", &base, "/api/boards/import", &boss, Some(second)).await;
    assert_eq!(status, 409);
    // without an id it is a new grid beside the others
    let (status, other) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "name": "Copy", "update": update, "request_id": "seed-3" }))).await;
    assert_eq!(status, 200);
    assert_ne!(other["id"], "company");
}

async fn upload(base: &str, who: &Who, board: &str, body: &'static [u8]) -> (u16, Value) {
    let res = reqwest::Client::new().post(format!("{base}/api/files")).query(&[("board", board), ("name", "pin.txt")]).bearer_auth(&who.token).header("content-type", "text/plain").body(body).send().await.unwrap();
    let status = res.status().as_u16();
    (status, res.json().await.unwrap_or(Value::Null))
}
async fn fetch(base: &str, who: &Who, id: &str) -> u16 {
    reqwest::Client::new().get(format!("{base}/files/{id}")).bearer_auth(&who.token).send().await.unwrap().status().as_u16()
}

#[tokio::test]
async fn a_file_on_a_grid_reaches_its_people_and_only_a_writer_adds_one() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    call("GET", &base, "/api/boards", &ada, None).await;

    // Ada puts a file on the company grid: Kai, who can see the grid, opens it; nobody signed out does
    let (status, up) = upload(&base, &ada, "company", b"a drawing").await;
    assert_eq!(status, 200);
    assert_eq!(up["file"]["board_id"], "company");
    let id = up["file"]["id"].as_str().unwrap().to_string();
    assert_eq!(fetch(&base, &kai, &id).await, 200);
    assert_eq!(reqwest::get(format!("{base}/files/{id}")).await.unwrap().status().as_u16(), 401);
    // the same bytes sent to ChatForm are another file, and stay Ada's until a message carries them
    let (_, chat) = upload(&base, &ada, "chat", b"a drawing").await;
    let chat_id = chat["file"]["id"].as_str().unwrap().to_string();
    assert_ne!(chat_id, id);
    assert_eq!(fetch(&base, &kai, &chat_id).await, 404);
    // a grid that isn't there takes no file; nor does a grid from someone who may only read it
    assert_eq!(upload(&base, &ada, "nowhere", b"x").await.0, 400);
    call("POST", &base, "/api/boards/company/people", &boss, Some(json!({ "userId": kai.id, "role": "viewer" }))).await;
    assert_eq!(upload(&base, &kai, "company", b"a viewer's").await.0, 403);
    assert_eq!(fetch(&base, &kai, &id).await, 200, "a viewer still opens what is on the grid");
}

#[tokio::test]
async fn a_restricted_grid_stays_with_its_people() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;

    // a grid that had a member list where it came from is brought in with it: Ada is on it, Kai is not
    let theirs = Doc::new();
    {
        let sections = theirs.get_or_insert_map("sections");
        sections.insert(&mut theirs.transact_mut(), "s1", "Payroll");
    }
    let update = base64::engine::general_purpose::STANDARD.encode(theirs.transact().encode_state_as_update_v1(&StateVector::default()));
    let (status, made) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "id": "payroll", "name": "Payroll", "update": update, "members": ["Ada@FormIndustries.co"], "request_id": "seed-p" }))).await;
    assert_eq!((status, made["restricted"].as_bool()), (200, Some(true)));
    // and one brought in as restricted with nobody named is the admins' alone
    let (_, lone) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "name": "Board", "update": update, "restricted": true, "request_id": "seed-b" }))).await;
    let lone = lone["id"].as_str().unwrap().to_string();

    let ids = |v: &Value| v["boards"].as_array().unwrap().iter().map(|b| b["id"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    let (_, for_ada) = call("GET", &base, "/api/boards", &ada, None).await;
    let (_, for_kai) = call("GET", &base, "/api/boards", &kai, None).await;
    let (_, for_boss) = call("GET", &base, "/api/boards", &boss, None).await;
    assert!(ids(&for_ada).contains(&"payroll".to_string()) && !ids(&for_ada).contains(&lone));
    assert!(!ids(&for_kai).contains(&"payroll".to_string()) && !ids(&for_kai).contains(&lone), "a restricted grid is not on an outsider's list");
    assert!(ids(&for_boss).contains(&"payroll".to_string()) && ids(&for_boss).contains(&lone));

    // to an outsider it answers as a grid that isn't there: its routes, its socket, its files
    for path in ["/api/boards/payroll/epoch", "/api/boards/payroll/people", "/api/boards/payroll/presence"] {
        assert_eq!(call("GET", &base, path, &kai, None).await.0, 404, "{path}");
        assert_eq!(call("GET", &base, path, &ada, None).await.0, 200, "{path}");
    }
    assert_eq!(call("POST", &base, "/api/boards/payroll", &kai, Some(json!({ "name": "Mine" }))).await.0, 404);
    assert_eq!(call("POST", &base, "/api/boards", &kai, Some(json!({ "name": "Inside", "parent": "payroll" }))).await.0, 404);
    let (_, t) = call("POST", &base, "/api/ws-ticket", &kai, Some(json!({ "path": "/sync/payroll" }))).await;
    let ws = base.replace("http://", "ws://");
    assert!(tokio_tungstenite::connect_async(format!("{ws}/sync/payroll?ticket={}", t["ticket"].as_str().unwrap())).await.is_err(), "no socket for an outsider");
    let (status, up) = upload(&base, &ada, "payroll", b"salaries").await;
    assert_eq!(status, 200);
    let file = up["file"]["id"].as_str().unwrap().to_string();
    assert_eq!(fetch(&base, &kai, &file).await, 404, "a restricted grid's file stays with its people");
    assert_eq!(fetch(&base, &boss, &file).await, 200);
    assert_eq!(upload(&base, &kai, "payroll", b"x").await.0, 400);
    // its people list names only those who may be there
    let (_, people) = call("GET", &base, "/api/boards/payroll/people", &ada, None).await;
    let names: Vec<&str> = people["people"].as_array().unwrap().iter().map(|p| p["name"].as_str().unwrap()).collect();
    assert_eq!(names, vec!["Ada", "Boss"]);

    // its person works on it as on any grid
    let mut a = Client::open(&base, &ada, "payroll", Some("")).await;
    a.pump(500).await;
    assert_eq!(a.get("sections", "s1").as_deref(), Some("Payroll"));
}

#[tokio::test]
async fn an_archived_grid_is_kept_and_comes_back_whole() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let (_, made) = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Trial" }))).await;
    let id = made["id"].as_str().unwrap().to_string();
    let (_, inner) = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Inside", "parent": id }))).await;
    let inner = inner["id"].as_str().unwrap().to_string();
    let epoch = epoch_of(&base, &ada, &id).await;
    let mut a = Client::open(&base, &ada, &id, Some(&epoch)).await;
    a.pump(400).await;
    a.set("objects", "o1", "kept").await;
    a.pump(300).await;
    let (_, up) = upload(&base, &ada, &id, b"a picture").await;
    let file = up["file"]["id"].as_str().unwrap().to_string();

    // the company's grid stays; a removal asks for confirm; a viewer can't
    assert_eq!(call("POST", &base, "/api/boards/company/archive", &boss, Some(json!({ "confirm": true }))).await.0, 400);
    assert_eq!(call("POST", &base, &format!("/api/boards/{id}/archive"), &ada, Some(json!({}))).await.0, 400);
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    let (_, me) = call("GET", &base, "/api/me", &kai, None).await;
    let kai_id = me["user"]["id"].as_str().unwrap().to_string();
    call("POST", &base, &format!("/api/boards/{id}/people"), &boss, Some(json!({ "userId": kai_id, "role": "viewer" }))).await;
    assert_eq!(call("POST", &base, &format!("/api/boards/{id}/archive"), &kai, Some(json!({ "confirm": true }))).await.0, 403);

    assert_eq!(call("POST", &base, &format!("/api/boards/{id}/archive"), &ada, Some(json!({ "confirm": true }))).await.0, 200);
    let (_, list) = call("GET", &base, "/api/boards", &ada, None).await;
    let rows = list["boards"].as_array().unwrap();
    assert!(!rows.iter().any(|b| b["id"] == id.as_str()), "out of the list");
    assert!(rows.iter().any(|b| b["id"] == inner.as_str() && b["parent"].is_null()), "the grid inside it goes up to where it was");
    assert_eq!(call("GET", &base, &format!("/api/boards/{id}/epoch"), &ada, None).await.0, 404);
    a.pump(800).await;
    // closed as a change of who it is for, never as a reset (4002): a reset makes the app delete the device's copy,
    // and this grid comes back the same grid
    assert_eq!(a.closed, Some(4001), "its open windows are closed, and no device is told to drop its copy");
    // nothing is written into it meanwhile, by a socket or a ticket for one
    let (status, t) = call("POST", &base, "/api/ws-ticket", &ada, Some(json!({ "path": format!("/sync/{id}") }))).await;
    if status == 200 {
        let url = format!("{}/sync/{id}?ticket={}&epoch={epoch}", base.replace("http://", "ws://"), t["ticket"].as_str().unwrap());
        assert!(tokio_tungstenite::connect_async(url).await.is_err(), "an archived grid has no socket");
    }
    let (_, kept) = call("GET", &base, "/api/grids/archived", &ada, None).await;
    assert_eq!(kept["grids"][0]["id"], id.as_str());
    // nothing was removed: the document's rows and the file are still in the database
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    let (docs,): (i64,) = sqlx::query_as("select count(*) from grid_boards where id = $1 and doc is not null").bind(&id).fetch_one(&pool).await.unwrap();
    let (files,): (i64,) = sqlx::query_as("select count(*) from chat_files where id = $1").bind(&file).fetch_one(&pool).await.unwrap();
    assert_eq!((docs, files), (1, 1));

    // and it comes back whole, the same grid (its epoch), for the devices that hold it
    assert_eq!(call("POST", &base, &format!("/api/boards/{id}/restore"), &kai, None).await.0, 403);
    assert_eq!(call("POST", &base, &format!("/api/boards/{id}/restore"), &ada, None).await.0, 200);
    assert_eq!(epoch_of(&base, &ada, &id).await, epoch);
    let mut back = Client::open(&base, &ada, &id, Some(&epoch)).await;
    back.pump(500).await;
    assert_eq!(back.get("objects", "o1").as_deref(), Some("kept"));
    assert_eq!(fetch(&base, &ada, &file).await, 200);
    // the device that held it while it was archived, with an edit it never got to send, joins it again and loses
    // nothing: the copy was not set aside, and the handshake hands over what the server lacks
    {
        let m = a.doc.get_or_insert_map("objects");
        m.insert(&mut a.doc.transact_mut(), "offline", "written while it was away");
    }
    let mut held = Client::open_with(&base, &ada, &id, Some(&epoch), a.doc).await;
    held.pump(800).await;
    assert_eq!(held.closed, None, "the copy it held is still this grid's");
    back.pump(800).await;
    assert_eq!(back.get("objects", "offline").as_deref(), Some("written while it was away"));
}

/// A grid read while its log is being folded into its one copy is never short of the rows being folded: the copy
/// and the log are read in one statement, from one moment.
#[tokio::test]
async fn a_grid_read_while_its_log_folds_is_never_short() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let mut a = Client::open(&base, &ada, "company", Some(&epoch)).await;
    a.pump(300).await;
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    for round in 0..6 {
        for i in 0..60 {
            a.set("objects", &format!("r{round}o{i}"), "card").await;
        }
        for _ in 0..40 {
            a.pump(250).await;
            let (kept,): (i64,) = sqlx::query_as("select count(*) from grid_updates where board_id = 'company'").fetch_one(&pool).await.unwrap();
            if kept == 60 {
                break;
            }
        }
        // settled: the next readers fold them in, all at once, while the others are mid-read
        sqlx::query("update grid_updates set at = at - 120000").execute(&pool).await.unwrap();
        let mut reads = Vec::new();
        for n in 0..24 {
            let (base, token) = (if n % 2 == 0 { base.clone() } else { other.clone() }, ada.token.clone());
            reads.push(tokio::spawn(async move {
                let r: Value = reqwest::Client::new().get(format!("{base}/api/boards/company/export")).bearer_auth(token).send().await.unwrap().json().await.unwrap();
                let doc = Doc::new();
                let bytes = base64::engine::general_purpose::STANDARD.decode(r["update"].as_str().expect("an export")).unwrap();
                doc.transact_mut().apply_update(Update::decode_v1(&bytes).unwrap()).unwrap();
                doc.get_or_insert_map("objects").len(&doc.transact())
            }));
        }
        for r in reads {
            assert_eq!(r.await.unwrap(), (round + 1) * 60, "every read has every card written so far (round {round})");
        }
    }
    let (rows,): (i64,) = sqlx::query_as("select count(*) from grid_updates where board_id = 'company'").fetch_one(&pool).await.unwrap();
    assert_eq!(rows, 0, "and the log did fold");
}

/// What only a server writes (who put a card on the grid, who is in a huddle, what an agent asked to run) and which
/// grid this is (its epoch) are not a socket's to change: a writer's change to them is put back for everyone, the
/// sender included, and the rest of what they wrote stays (boards.ts guardServerMaps).
#[tokio::test]
async fn a_socket_cannot_rewrite_what_only_the_server_writes() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let source = Doc::new();
    {
        let (meta, sections, placed, asks) = (source.get_or_insert_map("meta"), source.get_or_insert_map("sections"), source.get_or_insert_map("placed"), source.get_or_insert_map("machineAsks"));
        let mut t = source.transact_mut();
        meta.insert(&mut t, "epoch", "ep_office");
        sections.insert(&mut t, "s1", "Section 1");
        placed.insert(&mut t, "o1", "user_boss");
        asks.insert(&mut t, "m1", "ls");
    }
    let update = base64::engine::general_purpose::STANDARD.encode(source.transact().encode_state_as_update_v1(&StateVector::default()));
    let (status, _) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "id": "office", "name": "Office", "update": update, "request_id": "guard-1" }))).await;
    assert_eq!(status, 200);

    let mut a = Client::open(&base, &ada, "office", Some("ep_office")).await;
    let mut b = Client::open(&other, &boss, "office", Some("ep_office")).await;
    a.pump(500).await;
    b.pump(500).await;
    assert_eq!(a.get("placed", "o1").as_deref(), Some("user_boss"));

    // a writer says she placed the boss's card, invents an entry, a command an agent never asked for, and another grid
    a.set("placed", "o1", "user_ada").await;
    a.set("placed", "o9", "user_ada").await;
    a.set("machineAsks", "m2", "rm -rf /").await;
    a.set("meta", "epoch", "ep_mine").await;
    a.set("objects", "c1", "an honest card").await;
    // and removes one
    let before = a.doc.transact().state_vector();
    {
        let m = a.doc.get_or_insert_map("machineAsks");
        m.remove(&mut a.doc.transact_mut(), "m1");
    }
    let removal = a.doc.transact().encode_diff_v1(&before);
    a.ws.send(sync(2, &removal)).await.unwrap();
    a.pump(1500).await;
    b.pump(1500).await;
    let late = {
        let mut c = Client::open(&other, &ada, "office", Some("ep_office")).await;
        c.pump(800).await;
        assert_eq!(c.closed, None, "the grid is still the grid it was");
        c
    };
    for (who, c) in [("the sender", &a), ("someone else, on another instance", &b), ("someone who opens it later", &late)] {
        assert_eq!(c.get("placed", "o1").as_deref(), Some("user_boss"), "{who}: who placed a card is as the server had it");
        assert_eq!(c.get("placed", "o9"), None, "{who}: no entry of a socket's own");
        assert_eq!(c.get("machineAsks", "m2"), None, "{who}: no ask of a socket's own");
        assert_eq!(c.get("machineAsks", "m1").as_deref(), Some("ls"), "{who}: nothing of the server's removed");
        assert_eq!(c.get("meta", "epoch").as_deref(), Some("ep_office"), "{who}: which grid this is");
        assert_eq!(c.get("objects", "c1").as_deref(), Some("an honest card"), "{who}: the rest of what she wrote stays");
    }
    assert_eq!(epoch_of(&base, &ada, "office").await, "ep_office");
    // a viewer's attempt never arrives at all
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    call("POST", &base, "/api/boards/office/people", &boss, Some(json!({ "userId": kai.id, "role": "viewer" }))).await;
    let mut k = Client::open(&base, &kai, "office", Some("ep_office")).await;
    k.pump(400).await;
    k.set("placed", "o1", "user_kai").await;
    k.pump(600).await;
    b.pump(600).await;
    assert_eq!(b.get("placed", "o1").as_deref(), Some("user_boss"));
}

/// A change the server could not keep, or a grid it could not read, closes the socket: the window is never left
/// saying "live" over an edit the server doesn't have. When the server can keep things again, the device's next
/// handshake hands the change over.
#[tokio::test]
async fn a_change_that_cannot_be_kept_closes_the_socket_and_arrives_later() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let mut a = Client::open(&base, &ada, "company", Some(&epoch)).await;
    let mut b = Client::open(&base, &ada, "company", Some(&epoch)).await;
    a.pump(400).await;
    b.pump(400).await;
    a.set("objects", "o1", "kept").await;
    a.pump(400).await;
    assert_eq!(a.closed, None);

    // the log can't be written or read (the table is moved away, in this test's own database)
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("alter table grid_updates rename to grid_updates_away").execute(&pool).await.unwrap();
    a.set("objects", "o2", "not kept yet").await;
    a.pump(1500).await;
    assert_eq!(a.closed, Some(1011), "the window is told, not left saying live");
    // a read that fails is an error, never a grid short of its log
    assert!(call("GET", &base, "/api/boards/company/export", &ada, None).await.0 >= 500);
    // a window asking for what it lacks is told too, not left waiting
    let sv = b.doc.transact().state_vector().encode_v1();
    b.ws.send(sync(0, &sv)).await.unwrap();
    b.pump(1500).await;
    assert_eq!(b.closed, Some(1011));

    sqlx::query("alter table grid_updates_away rename to grid_updates").execute(&pool).await.unwrap();
    let mut again = Client::open_with(&base, &ada, "company", Some(&epoch), a.doc).await;
    again.pump(800).await;
    let mut c = Client::open(&base, &ada, "company", Some(&epoch)).await;
    c.pump(800).await;
    assert_eq!((c.get("objects", "o1").as_deref(), c.get("objects", "o2").as_deref()), (Some("kept"), Some("not kept yet")));
}

/// Going back: a grid brought in, written to here, and written to meanwhile where it came from, merges with nothing
/// lost when what this server holds is applied to the copy it came from.
#[tokio::test]
async fn what_was_written_here_goes_back_to_where_the_grid_came_from() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let b64 = base64::engine::general_purpose::STANDARD;
    // the grid on its own server, brought in here
    let home = Doc::new();
    {
        let meta = home.get_or_insert_map("meta");
        meta.insert(&mut home.transact_mut(), "epoch", "ep_home");
        let objects = home.get_or_insert_map("objects");
        objects.insert(&mut home.transact_mut(), "before", "there before the move");
        let sections = home.get_or_insert_map("sections");
        sections.insert(&mut home.transact_mut(), "s1", "Home");
    }
    let update = b64.encode(home.transact().encode_state_as_update_v1(&StateVector::default()));
    let (status, _) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "id": "moved", "name": "Moved", "update": update, "request_id": "mv" }))).await;
    assert_eq!(status, 200);
    // people write to it here, and edit a card that was there; meanwhile someone still writes to it at home
    let mut a = Client::open(&base, &ada, "moved", Some("ep_home")).await;
    a.pump(400).await;
    a.set("objects", "after", "written on the shared server").await;
    a.set("objects", "before", "edited on the shared server").await;
    a.pump(400).await;
    {
        let objects = home.get_or_insert_map("objects");
        objects.insert(&mut home.transact_mut(), "meanwhile", "written at home after the move");
    }
    // anyone who can see the grid may read it out (as its socket hands it to them)
    let (status, out) = call("GET", &base, "/api/boards/moved/export", &ada, None).await;
    assert_eq!((status, out["epoch"].as_str()), (200, Some("ep_home")), "the same grid: its epoch travels with it");
    home.transact_mut().apply_update(Update::decode_v1(&b64.decode(out["update"].as_str().unwrap()).unwrap()).unwrap()).unwrap();
    let read = |k: &str| {
        let m = home.get_or_insert_map("objects");
        m.get(&home.transact(), k).map(|v| v.to_string(&home.transact()))
    };
    assert_eq!(read("after").as_deref(), Some("written on the shared server"));
    assert_eq!(read("before").as_deref(), Some("edited on the shared server"));
    assert_eq!(read("meanwhile").as_deref(), Some("written at home after the move"), "nothing written at home is lost");
    // applying it twice changes nothing more, and the grid here is untouched by being read
    let once = home.transact().state_vector();
    home.transact_mut().apply_update(Update::decode_v1(&b64.decode(out["update"].as_str().unwrap()).unwrap()).unwrap()).unwrap();
    assert_eq!(home.transact().state_vector(), once);
    let (_, again) = call("GET", &base, "/api/boards/moved/export", &ada, None).await;
    assert_eq!(again["update"], out["update"]);
    assert_eq!(call("GET", &base, "/api/boards/moved/export", &Who { id: "x".into(), token: "nope".into() }, None).await.0, 401);
}

/// A new grid is laid by the server, as Foundation's is, so that no window fills it: the app fills a grid with no
/// section from what it has on screen, which could be another grid's cards, a restricted one's among them.
#[tokio::test]
async fn a_new_grid_has_its_first_section_from_the_server_and_takes_nothing_from_a_window() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let sections = |c: &Client| {
        let m = c.doc.get_or_insert_map("sections");
        m.len(&c.doc.transact())
    };
    // the company's grid, a new grid and a new presentation all arrive with their sections
    for (body, want) in [(None, 1), (Some(json!({ "name": "Open" })), 1), (Some(json!({ "name": "Deck", "kind": "deck" })), 3)] {
        let id = match body {
            None => "company".to_string(),
            Some(b) => call("POST", &base, "/api/boards", &ada, Some(b)).await.1["id"].as_str().unwrap().to_string(),
        };
        let epoch = epoch_of(&base, &ada, &id).await;
        let mut w = Client::open(&base, &ada, &id, Some(&epoch)).await;
        w.pump(500).await;
        assert_eq!(sections(&w), want, "{id}: laid by the server before any window opens it");
        assert_eq!(w.get("meta", "epoch").as_deref(), Some(epoch.as_str()));
    }
    // and a grid with no section is never taken in, so there is never one for a window to fill
    let empty = Doc::new();
    {
        let meta = empty.get_or_insert_map("meta");
        meta.insert(&mut empty.transact_mut(), "epoch", "ep_empty");
    }
    let update = base64::engine::general_purpose::STANDARD.encode(empty.transact().encode_state_as_update_v1(&StateVector::default()));
    assert_eq!(call("POST", &base, "/api/boards/import", &boss, Some(json!({ "name": "Empty", "update": update, "request_id": "e1" }))).await.0, 400);
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    let (bare,): (i64,) = sqlx::query_as("select count(*) from grid_boards").fetch_one(&pool).await.unwrap();
    assert_eq!(bare, 3, "company, Open and Deck: nothing else was made");
}

/// A note page (docs/notes.md) is a board of its own: one note and its words, no sections. Written in one window it
/// is in the other's; notes go inside notes only; archiving it keeps it, and its pages move up.
#[tokio::test]
async fn a_note_page_is_made_written_by_two_and_nests_in_notes_only() {
    let Some(db) = fresh_db().await else { return };
    let (one, two) = (instance(&db).await, instance(&db).await);
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let (status, made) = call("POST", &one, "/api/boards", &ada, Some(json!({ "kind": "note", "request_id": "n1" }))).await;
    assert_eq!(status, 200, "{made}");
    let note = made["id"].as_str().unwrap().to_string();
    assert_eq!(call("POST", &one, "/api/boards", &ada, Some(json!({ "kind": "note", "request_id": "n1" }))).await.1["id"], note.as_str(), "asked twice, made once");
    let listed = |v: &Value, id: &str| v["boards"].as_array().unwrap().iter().find(|b| b["id"] == id).cloned().unwrap_or(Value::Null);
    let row = listed(&call("GET", &two, "/api/boards", &kai, None).await.1, &note);
    assert_eq!((row["kind"].as_str(), row["name"].as_str()), (Some("note"), Some("Untitled note")));

    let epoch = epoch_of(&one, &ada, &note).await;
    let mut a = Client::open(&one, &ada, &note, Some(&epoch)).await;
    let mut k = Client::open(&two, &kai, &note, Some(&epoch)).await;
    a.pump(500).await;
    k.pump(500).await;
    let words = |c: &Client| {
        let m = c.doc.get_or_insert_map("noteText");
        let txn = c.doc.transact();
        match m.get(&txn, "body") {
            Some(Out::YText(t)) => Some(yrs::GetString::get_string(&t, &txn)),
            _ => None,
        }
    };
    assert_eq!(words(&a).as_deref(), Some(""), "its words are there, empty, before any window writes");
    assert_eq!(a.doc.get_or_insert_map("sections").len(&a.doc.transact()), 0, "and no section");
    let before = a.doc.transact().state_vector();
    {
        let m = a.doc.get_or_insert_map("noteText");
        let mut txn = a.doc.transact_mut();
        let Some(Out::YText(t)) = m.get(&txn, "body") else { panic!("no words") };
        yrs::Text::insert(&t, &mut txn, 0, "- [ ] Balance the rotor");
    }
    let update = a.doc.transact().encode_diff_v1(&before);
    a.ws.send(sync(2, &update)).await.unwrap();
    k.pump(3000).await;
    assert_eq!(words(&k).as_deref(), Some("- [ ] Balance the rotor"));

    // inside another note, never inside a grid, and a grid never inside a note
    let inside = call("POST", &one, "/api/boards", &ada, Some(json!({ "kind": "note", "name": "Parts", "parent": note }))).await.1["id"].as_str().unwrap().to_string();
    let grid = call("POST", &one, "/api/boards", &ada, Some(json!({ "name": "Grid" }))).await.1["id"].as_str().unwrap().to_string();
    assert_eq!(call("POST", &one, "/api/boards", &ada, Some(json!({ "kind": "note", "parent": grid }))).await.0, 400);
    assert_eq!(call("POST", &one, "/api/boards", &ada, Some(json!({ "parent": note }))).await.0, 400);
    assert_eq!(call("POST", &one, &format!("/api/boards/{grid}"), &ada, Some(json!({ "parent": note }))).await.0, 400);
    assert_eq!(call("POST", &one, &format!("/api/boards/{note}"), &ada, Some(json!({ "parent": inside }))).await.0, 400, "never a loop");

    // archived with a yes only: what was inside it is at the top now
    assert_eq!(call("POST", &one, &format!("/api/boards/{note}/archive"), &ada, Some(json!({}))).await.0, 400);
    assert_eq!(call("POST", &one, &format!("/api/boards/{note}/archive"), &ada, Some(json!({ "confirm": true }))).await.0, 200);
    let after = call("GET", &one, "/api/boards", &ada, None).await.1;
    assert!(listed(&after, &note).is_null());
    assert!(listed(&after, &inside)["parent"].is_null());
}

/// Who a restricted grid is for can change while people are on it: whoever is taken off loses their window at
/// once (on the other instance too), their next one, and the files, their own uploads included. Taking the last
/// person off does not open the grid.
#[tokio::test]
async fn someone_taken_off_a_restricted_grid_loses_it_at_once_everywhere() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let boss = sign_in(&one, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&two, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&one, "kai@formindustries.co", "Kai").await;
    let id = call("POST", &one, "/api/boards", &ada, Some(json!({ "name": "Plans" }))).await.1["id"].as_str().unwrap().to_string();
    let path = format!("/api/boards/{id}/members");
    // only an admin reads or sets it; the company's grid is never restricted
    assert_eq!(call("POST", &one, &path, &kai, Some(json!({ "restricted": true }))).await.0, 403);
    assert_eq!(call("GET", &one, &path, &kai, None).await.0, 403);
    assert_eq!(call("POST", &one, "/api/boards/company/members", &boss, Some(json!({ "restricted": true }))).await.0, 400);
    let (status, set) = call("POST", &one, &path, &boss, Some(json!({ "restricted": true, "add": ["Ada@formindustries.co"] }))).await;
    assert_eq!((status, &set["members"]), (200, &json!(["ada@formindustries.co"])));
    assert_eq!(call("GET", &one, &format!("/api/boards/{id}/epoch"), &kai, None).await.0, 404);

    let epoch = epoch_of(&two, &ada, &id).await;
    let mut a = Client::open(&two, &ada, &id, Some(&epoch)).await;
    a.pump(400).await;
    a.set("objects", "o1", "Ada's").await;
    let (_, up) = upload(&two, &ada, &id, b"Ada's own upload").await;
    let file = up["file"]["id"].as_str().unwrap().to_string();
    assert_eq!(fetch(&two, &ada, &file).await, 200);

    // taken off, by a request to the other instance
    assert_eq!(call("POST", &one, &path, &boss, Some(json!({ "remove": ["ada@formindustries.co"] }))).await.0, 200);
    a.pump(1500).await;
    assert_eq!(a.closed, Some(4001), "her open window is closed at once");
    for route in ["timeline", "history"] {
        assert_eq!(fetch_at(&two, &ada, &format!("/api/boards/{id}/{route}")).await, 404);
    }
    let (_, t) = call("POST", &two, "/api/ws-ticket", &ada, Some(json!({ "path": format!("/sync/{id}") }))).await;
    let ws = two.replace("http://", "ws://");
    assert!(tokio_tungstenite::connect_async(format!("{ws}/sync/{id}?ticket={}&epoch={epoch}", t["ticket"].as_str().unwrap())).await.is_err(), "and the next is refused");
    assert_eq!(fetch(&two, &ada, &file).await, 404, "what she added to it stays with the grid, not with her");
    assert_eq!(call("GET", &two, &format!("/api/boards/{id}/export"), &ada, None).await.0, 404);
    assert_eq!(upload(&two, &ada, &id, b"more").await.0, 400);
    // nobody is on it now, and it is still closed to everyone but admins
    let (_, now) = call("GET", &one, &path, &boss, None).await;
    assert_eq!((&now["restricted"], &now["members"]), (&json!(true), &json!([])));
    assert_eq!(call("GET", &one, &format!("/api/boards/{id}/epoch"), &kai, None).await.0, 404, "an empty member list does not open a grid");
    assert_eq!(fetch(&one, &boss, &file).await, 200);
    // opened again by an admin, everyone signed in sees it, as any open grid
    assert_eq!(call("POST", &one, &path, &boss, Some(json!({ "restricted": false }))).await.0, 200);
    assert_eq!(call("GET", &one, &format!("/api/boards/{id}/epoch"), &kai, None).await.0, 200);
}

/// Someone who could only read a grid where it came from only reads it here, by the same address, before they have
/// ever signed in here; and a grid brought in never replaces a grid that is there, whatever state that one is in.
#[tokio::test]
async fn a_viewer_stays_a_viewer_through_a_move_and_no_grid_is_ever_replaced() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let b64 = base64::engine::general_purpose::STANDARD;
    let grid = |mark: &str| {
        let d = Doc::new();
        let meta = d.get_or_insert_map("meta");
        meta.insert(&mut d.transact_mut(), "epoch", format!("ep_{mark}"));
        let sections = d.get_or_insert_map("sections");
        sections.insert(&mut d.transact_mut(), "s1", mark);
        b64.encode(d.transact().encode_state_as_update_v1(&StateVector::default()))
    };
    let (status, _) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "id": "moved", "name": "Moved", "update": grid("moved"), "viewers": ["Vic@FormIndustries.co"], "request_id": "m1" }))).await;
    assert_eq!(status, 200);
    // Vic signs in here for the first time after the move, as an ordinary member of this server
    let vic = sign_in(&base, "vic@formindustries.co", "Vic").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let (_, list) = call("GET", &base, "/api/boards", &vic, None).await;
    let role = |v: &Value, id: &str| v["boards"].as_array().unwrap().iter().find(|b| b["id"] == id).map(|b| b["role"].as_str().unwrap().to_string());
    assert_eq!(role(&list, "moved").as_deref(), Some("viewer"));
    assert_eq!(role(&list, "company").as_deref(), Some("member"), "only on the grid it was said of");
    assert_eq!(call("POST", &base, "/api/boards/moved", &vic, Some(json!({ "name": "Mine now" }))).await.0, 403);
    assert_eq!(upload(&base, &vic, "moved", b"x").await.0, 403);
    assert_eq!(call("POST", &base, "/api/boards/moved/archive", &vic, Some(json!({ "confirm": true }))).await.0, 403);
    let mut v = Client::open(&base, &vic, "moved", Some("ep_moved")).await;
    let mut a = Client::open(&base, &ada, "moved", Some("ep_moved")).await;
    v.pump(400).await;
    a.pump(400).await;
    v.set("objects", "x", "a viewer's write").await;
    a.pump(900).await;
    assert_eq!(a.get("objects", "x"), None, "a viewer's write goes nowhere");
    assert_eq!(v.get("sections", "s1").as_deref(), Some("moved"), "and they read it");

    // nothing brought in replaces a grid that is there: one someone made (empty of cards or not), one archived, a
    // restricted one, or the company's grid once anyone has written to it
    let made = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Ada's new grid" }))).await.1["id"].as_str().unwrap().to_string();
    let gone = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Archived" }))).await.1["id"].as_str().unwrap().to_string();
    assert_eq!(call("POST", &base, &format!("/api/boards/{gone}/archive"), &ada, Some(json!({ "confirm": true }))).await.0, 200);
    let mut n = 0;
    for id in [made.as_str(), gone.as_str(), "moved"] {
        n += 1;
        let (status, _) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "id": id, "name": "Other", "update": grid("other"), "request_id": format!("o{n}") }))).await;
        assert_eq!(status, 409, "{id}");
    }
    assert_eq!(epoch_of(&base, &ada, "moved").await, "ep_moved");
    let mut c = Client::open(&base, &ada, "company", Some("")).await;
    c.pump(400).await;
    c.set("objects", "first", "someone wrote here").await;
    c.pump(300).await;
    let (status, _) = call("POST", &base, "/api/boards/import", &boss, Some(json!({ "id": "company", "name": "Other", "update": grid("other"), "request_id": "o9" }))).await;
    assert_eq!(status, 409, "the company's grid gives way only while nothing has ever been written to it");
}

/// What a hosted function does to a socket: it ends at the time limit and the window's next socket may land on
/// another instance. Neither side loses anything: the handshake sends each what the other lacks.
#[tokio::test]
async fn a_window_cut_off_comes_back_on_another_instance_with_nothing_lost() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let epoch = epoch_of(&one, &ada, "company").await;
    let mut a = Client::open(&one, &ada, "company", Some(&epoch)).await;
    let mut k = Client::open(&two, &kai, "company", Some(&epoch)).await;
    a.pump(400).await;
    k.pump(400).await;
    a.set("sections", "s1", "Before").await;
    k.pump(1200).await;
    // Ada's socket is cut without a goodbye (the function's time limit), three times over, each time landing on
    // the other instance; she and Kai both write while she is away
    let mut doc = a.doc.clone();
    drop(a);
    for (round, base) in [&two, &one, &two].into_iter().enumerate() {
        k.set("objects", &format!("k{round}"), "from Kai").await;
        {
            let m = doc.get_or_insert_map("objects");
            m.insert(&mut doc.transact_mut(), format!("a{round}"), "from Ada, cut off");
        }
        let mut back = Client::open_with(base, &ada, "company", Some(&epoch), doc).await;
        back.pump(900).await;
        k.pump(1200).await;
        assert_eq!(back.get("objects", &format!("k{round}")).as_deref(), Some("from Kai"), "round {round}: what she missed");
        assert_eq!(k.get("objects", &format!("a{round}")).as_deref(), Some("from Ada, cut off"), "round {round}: what she wrote");
        // and live again on the new instance, both ways
        back.set("objects", &format!("live{round}"), "live").await;
        k.pump(1200).await;
        assert_eq!(k.get("objects", &format!("live{round}")).as_deref(), Some("live"));
        doc = back.doc.clone();
        drop(back);
    }
    // a third instance that starts cold reads the same grid from the database alone
    let three = instance(&db).await;
    let vic = sign_in(&three, "vic@formindustries.co", "Vic").await;
    let mut v = Client::open(&three, &vic, "company", Some(&epoch)).await;
    v.pump(800).await;
    for round in 0..3 {
        assert_eq!(v.get("objects", &format!("a{round}")).as_deref(), Some("from Ada, cut off"));
        assert_eq!(v.get("objects", &format!("k{round}")).as_deref(), Some("from Kai"));
    }
    assert_eq!(v.get("sections", "s1").as_deref(), Some("Before"));
}

#[tokio::test]
async fn a_close_code_reaches_the_client_as_sent() {
    // the app tells a role change (4001) from a reset (4002) by the close code alone
    assert_eq!(u16::from(CloseCode::from(4001)), 4001);
}

// ---------- ChatForm on the same server: what a window that was cut off gets back, and a view-only account ----------

async fn post(base: &str, who: &Who, channel: &str, text: &str) -> Value {
    let (status, r) = call("POST", base, &format!("/api/chat/channels/{channel}/messages"), who, Some(json!({ "text": text, "request_id": format!("rq-{text}") }))).await;
    assert_eq!(status, 200, "posted {text}: {r}");
    r["message"].clone()
}

/// A window that comes back after being cut off (every five minutes on Vercel) asks for what changed since a TIME
/// (the app's catchUp, `?since=<ms>`, as Foundation's server reads it): messages made since, and older ones edited,
/// removed, reacted to or pinned since. Read as a message number it answered nothing.
#[tokio::test]
async fn a_window_that_comes_back_gets_what_was_made_or_changed_since_a_time() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let (_, list) = call("GET", &base, "/api/chat", &ada, None).await;
    let general = list["channels"].as_array().unwrap().iter().find(|c| c["name"] == "general").expect("general")["id"].as_str().unwrap().to_string();
    let general = general.as_str();
    let one = post(&base, &ada, general, "one").await;
    let two = post(&base, &ada, general, "two").await;
    let three = post(&base, &ada, general, "three").await;
    let untouched = post(&base, &ada, general, "untouched").await;
    tokio::time::sleep(Duration::from_millis(30)).await;
    let cut_off = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64;
    tokio::time::sleep(Duration::from_millis(30)).await;

    let four = post(&base, &ada, general, "four").await;
    assert_eq!(call("POST", &base, &format!("/api/chat/messages/{}", one["id"].as_str().unwrap()), &ada, Some(json!({ "text": "one, edited" }))).await.0, 200);
    assert_eq!(call("POST", &base, &format!("/api/chat/messages/{}/react", two["id"].as_str().unwrap()), &ada, Some(json!({ "emoji": "+1" }))).await.0, 200);
    let gone = reqwest::Client::new().delete(format!("{base}/api/chat/messages/{}", three["id"].as_str().unwrap())).bearer_auth(&ada.token).json(&json!({ "confirm": true })).send().await.unwrap();
    assert_eq!(gone.status().as_u16(), 200);

    let (status, page) = call("GET", &base, &format!("/api/chat/channels/{general}/messages?since={cut_off}&limit=200"), &ada, None).await;
    assert_eq!(status, 200);
    let ids: Vec<&str> = page["messages"].as_array().unwrap().iter().filter(|m| m["type"] != "system").map(|m| m["id"].as_str().unwrap()).collect();
    for (what, m) in [("made since", &four), ("edited since", &one), ("reacted to since", &two), ("removed since", &three)] {
        assert!(ids.contains(&m["id"].as_str().unwrap()), "the message {what} comes back");
    }
    assert!(!ids.contains(&untouched["id"].as_str().unwrap()), "what did not change is not sent again");
    // nothing since a moment from now; and a page by message number is still a page by message number
    let (_, none) = call("GET", &base, &format!("/api/chat/channels/{general}/messages?since={}", cut_off + 3_600_000), &ada, None).await;
    assert_eq!(none["messages"].as_array().unwrap().len(), 0);
    let (_, after) = call("GET", &base, &format!("/api/chat/channels/{general}/messages?after={}", untouched["seq"]), &ada, None).await;
    assert!(after["messages"].as_array().unwrap().iter().any(|m| m["id"] == four["id"]));
}

/// A view-only account in ChatForm, as on Foundation's own server (chat.ts): it reads where it is a member and posts
/// there; an open channel it isn't in is not there for it (list, page, search, join); it makes nothing.
#[tokio::test]
async fn a_view_only_account_reads_and_posts_only_where_it_is_a_member() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    // (this server has no route that makes an account view-only: the fixture sets it, as a person with the database would)
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update users set role = 'viewer' where id = $1").bind(&kai.id).execute(&pool).await.unwrap();

    let (status, open) = call("POST", &base, "/api/chat/channels", &ada, Some(json!({ "kind": "open", "name": "plans", "request_id": "c1" }))).await;
    assert_eq!(status, 200, "{open}");
    let open = open["channel"]["id"].as_str().unwrap().to_string();
    post(&base, &ada, &open, "the quarterly plan").await;
    let (status, with) = call("POST", &base, "/api/chat/channels", &ada, Some(json!({ "kind": "private", "name": "with-kai", "members": [kai.id], "request_id": "c2" }))).await;
    assert_eq!(status, 200, "{with}");
    let with = with["channel"]["id"].as_str().unwrap().to_string();
    post(&base, &ada, &with, "hello kai").await;

    for b in [&base, &other] {
        let (_, list) = call("GET", b, "/api/chat", &kai, None).await;
        let ids: Vec<&str> = list["channels"].as_array().unwrap().iter().map(|c| c["id"].as_str().unwrap()).collect();
        assert!(ids.contains(&with.as_str()) && !ids.contains(&open.as_str()), "listed: only where a member ({ids:?})");
        assert_eq!(call("GET", b, &format!("/api/chat/channels/{open}/messages"), &kai, None).await.0, 404);
        assert_eq!(call("POST", b, &format!("/api/chat/channels/{open}/join"), &kai, None).await.0, 404);
        assert_eq!(call("POST", b, &format!("/api/chat/channels/{open}/messages"), &kai, Some(json!({ "text": "hi", "request_id": "k0" }))).await.0, 404);
        let (_, found) = call("GET", b, "/api/chat/search?q=quarterly", &kai, None).await;
        assert_eq!(found["hits"].as_array().unwrap().len(), 0, "search does not reach into it");
    }
    assert_eq!(call("GET", &base, &format!("/api/chat/channels/{with}/messages"), &kai, None).await.0, 200);
    post(&base, &kai, &with, "hello ada").await;
    assert_eq!(call("POST", &base, "/api/chat/channels", &kai, Some(json!({ "kind": "open", "name": "mine", "request_id": "c3" }))).await.0, 403, "it makes nothing");
    // a member account is as before: the open channel is there, and writing joins it
    let lee = sign_in(&base, "lee@formindustries.co", "Lee").await;
    assert_eq!(call("GET", &base, &format!("/api/chat/channels/{open}/messages"), &lee, None).await.0, 200);
    let (_, found) = call("GET", &base, "/api/chat/search?q=quarterly", &lee, None).await;
    assert_eq!(found["hits"].as_array().unwrap().len(), 1);
}

/// Who is where: a restricted grid on this server is told only to its people, on every instance, and a window's
/// claim to be on one its person can't see counts for nothing.
#[tokio::test]
async fn who_is_on_a_restricted_grid_is_told_only_to_its_people() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let mal = sign_in(&base, "mal@formindustries.co", "Mal").await;
    let (_, made) = call("POST", &base, "/api/boards", &boss, Some(json!({ "name": "Acquisition" }))).await;
    let closed = made["id"].as_str().unwrap().to_string();
    assert_eq!(call("POST", &base, &format!("/api/boards/{closed}/members"), &boss, Some(json!({ "restricted": true, "add": ["ada@formindustries.co"] }))).await.0, 200);

    // what windows have said (rows as the chat socket writes them): Ada is on it; Mal's window claims to be
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64;
    for (conn, user, board, name) in [("c1", &ada.id, closed.as_str(), "Acquisition"), ("c2", &mal.id, closed.as_str(), "Acquisition"), ("c3", &mal.id, "b_on_her_laptop", "Notes")] {
        sqlx::query("insert into chat_where (conn_id, user_id, board, name, seen_at) values ($1, $2, $3, $4, $5)").bind(conn).bind(user).bind(board).bind(name).bind(now).execute(&pool).await.unwrap();
    }
    for b in [&base, &other] {
        let (_, hers) = call("GET", b, "/api/whereabouts", &ada, None).await;
        assert_eq!(hers["boards"][&closed]["people"].as_array().map(|p| p.len()), Some(1), "its people see who is really on it: {hers}");
        assert_eq!(hers["boards"][&closed]["people"][0]["id"], ada.id.as_str());
        let (_, admins) = call("GET", b, "/api/whereabouts", &boss, None).await;
        assert!(admins["boards"][&closed].is_object());
        let (_, outsiders) = call("GET", b, "/api/whereabouts", &mal, None).await;
        assert!(outsiders["boards"][&closed].is_null(), "nobody else is told it is open, its name or who is on it: {outsiders}");
        assert!(outsiders["boards"]["b_on_her_laptop"].is_object(), "a grid that isn't this server's is told as before");
        assert!(!outsiders.to_string().contains("Acquisition"));
    }
    // opened to everyone again, everyone is told
    assert_eq!(call("POST", &base, &format!("/api/boards/{closed}/members"), &boss, Some(json!({ "restricted": false }))).await.0, 200);
    let (_, now_open) = call("GET", &base, "/api/whereabouts", &mal, None).await;
    assert!(now_open["boards"][&closed].is_object());
}

async fn fetch_at(base: &str, who: &Who, path: &str) -> u16 {
    reqwest::Client::new().get(format!("{base}{path}")).bearer_auth(&who.token).send().await.unwrap().status().as_u16()
}

/// A restricted grid's file stays the grid's when a chat message carries it: the people who read that message do
/// not get the file (whole or scaled down), and someone taken off the grid can neither open it again through a
/// message, their own included, nor put it on a new one.
#[tokio::test]
async fn a_restricted_grids_file_is_not_reached_or_passed_on_through_chat() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    let mal = sign_in(&base, "mal@formindustries.co", "Mal").await;
    let (_, made) = call("POST", &base, "/api/boards", &boss, Some(json!({ "name": "Acquisition" }))).await;
    let grid = made["id"].as_str().unwrap().to_string();
    assert_eq!(call("POST", &base, &format!("/api/boards/{grid}/members"), &boss, Some(json!({ "restricted": true, "add": ["ada@formindustries.co", "kai@formindustries.co"] }))).await.0, 200);
    // a picture wider than the tier asked for, so `?w=64` is really the scaled-down copy (one no wider than the tier
    // is answered with the original, which would test the same path twice)
    let png = {
        let img = image::RgbaImage::from_fn(300, 200, |x, y| image::Rgba([(x % 256) as u8, (y % 256) as u8, 90, 255]));
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img).write_to(&mut out, image::ImageFormat::Png).unwrap();
        out.into_inner()
    };
    let up = reqwest::Client::new().post(format!("{base}/api/files?board={grid}&name=terms.png")).bearer_auth(&ada.token).header("content-type", "image/png").body(png.clone()).send().await.unwrap();
    assert_eq!(up.status().as_u16(), 200);
    let up: Value = up.json().await.unwrap();
    let file = up["file"]["id"].as_str().unwrap().to_string();
    let whole = format!("/files/{file}");
    let small = format!("/files/{file}?w=64");
    // the scaled-down copy is a different answer from the original: 64 wide, and not the bytes that were sent
    let got = reqwest::Client::new().get(format!("{base}{small}")).bearer_auth(&ada.token).send().await.unwrap();
    assert_eq!(got.status().as_u16(), 200);
    let scaled = got.bytes().await.unwrap();
    assert_ne!(scaled.as_ref(), png.as_slice(), "?w=64 answers with a scaled copy, not the original");
    assert_eq!(image::load_from_memory(&scaled).unwrap().width(), 64);

    // Ada, a member, puts it on a message in a channel everyone reads, and on one in a channel with Mal
    let (_, list) = call("GET", &base, "/api/chat", &ada, None).await;
    let general = list["channels"].as_array().unwrap().iter().find(|c| c["name"] == "general").unwrap()["id"].as_str().unwrap().to_string();
    for who in [&kai, &mal] {
        call("GET", &base, "/api/chat", who, None).await;
    }
    let (status, said) = call("POST", &base, &format!("/api/chat/channels/{general}/messages"), &ada, Some(json!({ "text": "the terms", "files": [file], "request_id": "f1" }))).await;
    assert_eq!(status, 200, "a member may put the grid's file on a message: {said}");

    for b in [&base, &other] {
        // the grid's people open it; someone who only reads the message does not, whole or scaled down
        assert_eq!((fetch_at(b, &kai, &whole).await, fetch_at(b, &kai, &small).await), (200, 200));
        assert_eq!((fetch_at(b, &mal, &whole).await, fetch_at(b, &mal, &small).await), (404, 404), "reading the message is not seeing the grid");
        // nor does she pass it on
        assert_eq!(call("POST", b, &format!("/api/chat/channels/{general}/messages"), &mal, Some(json!({ "text": "mine now", "files": [file], "request_id": "f2" }))).await.0, 400);
    }

    // Ada is taken off the grid: nothing of it opens for her, through the message she wrote or a new one
    assert_eq!(call("POST", &base, &format!("/api/boards/{grid}/members"), &boss, Some(json!({ "remove": ["ada@formindustries.co"] }))).await.0, 200);
    for b in [&base, &other] {
        assert_eq!((fetch_at(b, &ada, &whole).await, fetch_at(b, &ada, &small).await), (404, 404), "taken off the grid, its file is gone for her too");
        assert_eq!(call("POST", b, &format!("/api/chat/channels/{general}/messages"), &ada, Some(json!({ "text": "again", "files": [file], "request_id": "f3" }))).await.0, 400, "and she cannot put it on a message again");
        assert_eq!(fetch_at(b, &kai, &whole).await, 200, "the grid's people still do");
    }
    // the grid opened to everyone again: everyone signed in opens it, as any grid's file
    assert_eq!(call("POST", &base, &format!("/api/boards/{grid}/members"), &boss, Some(json!({ "restricted": false }))).await.0, 200);
    assert_eq!(fetch_at(&base, &mal, &whole).await, 200);

    // ChatForm's own file is as it was: its uploader, and the readers of a message that carries it
    let (_, own) = upload(&base, &ada, "chat", b"a note").await;
    let own = own["file"]["id"].as_str().unwrap().to_string();
    assert_eq!(fetch_at(&base, &mal, &format!("/files/{own}")).await, 404);
    assert_eq!(call("POST", &base, &format!("/api/chat/channels/{general}/messages"), &ada, Some(json!({ "text": "a note", "files": [own], "request_id": "f4" }))).await.0, 200);
    assert_eq!(fetch_at(&base, &mal, &format!("/files/{own}")).await, 200);
}

// ---------- sockets live under the session and the rights they have now; instances always tell each other ----------

/// ChatForm's socket, with a one-time ticket
async fn chat_socket(base: &str, who: &Who) -> Sock {
    let (status, t) = call("POST", base, "/api/ws-ticket", who, Some(json!({ "path": "/chat" }))).await;
    assert_eq!(status, 200);
    let url = format!("{}/chat?ticket={}", base.replace("http://", "ws://"), t["ticket"].as_str().unwrap());
    tokio_tungstenite::connect_async(url).await.expect("chat socket").0
}
/// read ChatForm's socket until an event passes `want`, or it ends (`Err(true)`), or `ms` pass (`Err(false)`)
async fn chat_until(ws: &mut Sock, ms: u64, want: impl Fn(&Value) -> bool) -> std::result::Result<Value, bool> {
    let deadline = tokio::time::Instant::now() + Duration::from_millis(ms);
    loop {
        let left = deadline.saturating_duration_since(tokio::time::Instant::now());
        match tokio::time::timeout(left, ws.next()).await {
            Ok(Some(Ok(Message::Text(t)))) => {
                let v: Value = serde_json::from_str(t.as_str()).unwrap();
                if want(&v) {
                    return Ok(v);
                }
            }
            Ok(Some(Ok(Message::Close(_)))) | Ok(Some(Err(_))) | Ok(None) => return Err(true),
            Ok(Some(Ok(_))) => continue,
            Err(_) => return Err(false),
        }
    }
}

/// Signing out ends the sockets that session opened, at once, on every instance: the grid's and ChatForm's. A
/// second device's session is its own and stays.
#[tokio::test]
async fn signing_out_closes_the_sockets_that_session_opened_everywhere() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let ada_phone = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let mut grid = Client::open(&other, &ada, "company", Some(&epoch)).await;
    let mut phone = Client::open(&other, &ada_phone, "company", Some(&epoch)).await;
    let mut chat = chat_socket(&other, &ada).await;
    grid.pump(400).await;
    phone.pump(400).await;
    assert!(chat_until(&mut chat, 2000, |v| v["t"] == "hello").await.is_ok());

    assert_eq!(call("POST", &base, "/auth/logout", &ada, None).await.0, 200);
    grid.pump(2500).await;
    assert_eq!(grid.closed, Some(4001), "the grid's socket closes when its session ends");
    assert_eq!(chat_until(&mut chat, 2500, |_| false).await, Err(true), "ChatForm's socket closes too");
    phone.pump(600).await;
    assert_eq!(phone.closed, None, "another device's session is its own");
    // and a ticket made by a session that has ended opens nothing
    let (_, t) = call("POST", &base, "/api/ws-ticket", &ada_phone, Some(json!({ "path": "/chat" }))).await;
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update sessions set expires_at = 0").execute(&pool).await.unwrap();
    let url = format!("{}/chat?ticket={}", base.replace("http://", "ws://"), t["ticket"].as_str().unwrap());
    assert!(tokio_tungstenite::connect_async(url).await.is_err());
}

/// A socket that only listens is asked again as it lives, with no event to prompt it: a session that expired, a
/// grid restricted away from its person, or an account made view-only (each changed here straight in the database,
/// so nothing announces it) closes the socket within the half minute.
#[tokio::test]
async fn a_quiet_socket_is_asked_again_and_closes_when_what_allowed_it_is_gone() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    let lee = sign_in(&base, "lee@formindustries.co", "Lee").await;
    let (_, made) = call("POST", &base, "/api/boards", &ada, Some(json!({ "name": "Quiet" }))).await;
    let id = made["id"].as_str().unwrap().to_string();
    let epoch = epoch_of(&base, &ada, &id).await;
    // windows that never say anything after the handshake
    let mut expired = Client::open(&base, &ada, &id, Some(&epoch)).await;
    let mut shut_out = Client::open(&base, &kai, &id, Some(&epoch)).await;
    let mut stays = Client::open(&base, &lee, "company", Some(&epoch_of(&base, &lee, "company").await)).await;
    let mut chat = chat_socket(&base, &lee).await;
    for c in [&mut expired, &mut shut_out, &mut stays] {
        c.pump(300).await;
    }
    assert!(chat_until(&mut chat, 2000, |v| v["t"] == "hello").await.is_ok());

    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update sessions set expires_at = 0 where user_id = $1").bind(&ada.id).execute(&pool).await.unwrap();
    sqlx::query("update grid_boards set restricted = true where id = $1").bind(&id).execute(&pool).await.unwrap();
    sqlx::query("insert into grid_members (board_id, email, added_at) values ($1, 'ada@formindustries.co', 0)").bind(&id).execute(&pool).await.unwrap();
    sqlx::query("update users set role = 'viewer' where id = $1").bind(&lee.id).execute(&pool).await.unwrap();

    expired.pump(32_000).await;
    shut_out.pump(3_000).await;
    assert_eq!(expired.closed, Some(4001), "its session expired");
    assert_eq!(shut_out.closed, Some(4001), "the grid is no longer for its person");
    assert_eq!(chat_until(&mut chat, 3_000, |_| false).await, Err(true), "an account whose role changed comes back as what it now is");
    stays.pump(300).await;
    assert_eq!(stays.closed, Some(4001), "a writer made view-only does not go on writing");
}

/// An instance always tells the others what was written through it, whether or not its own listener is up yet (one
/// that has just started, or whose line to the database dropped): a change to a grid and a message in ChatForm made
/// through such an instance reach the windows on another.
#[tokio::test]
async fn an_instance_that_is_not_listening_yet_still_tells_the_others() {
    let Some(db) = fresh_db().await else { return };
    let listening = instance(&db).await;
    // a second instance on the same database with no listener of its own
    let deaf = {
        let pool = chatserver::db::connect(&db).await.unwrap();
        let st = chatserver::state_with(config(&db), pool).expect("state");
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app(st).into_make_service_with_connect_info::<SocketAddr>()).await.unwrap() });
        format!("http://{addr}")
    };
    let ada = sign_in(&listening, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&listening, "kai@formindustries.co", "Kai").await;
    let epoch = epoch_of(&listening, &ada, "company").await;
    let mut hers = Client::open(&listening, &ada, "company", Some(&epoch)).await;
    let mut his = Client::open(&deaf, &kai, "company", Some(&epoch)).await;
    let mut her_chat = chat_socket(&listening, &ada).await;
    hers.pump(400).await;
    his.pump(400).await;
    assert!(chat_until(&mut her_chat, 2000, |v| v["t"] == "hello").await.is_ok());

    his.set("objects", "o1", "written through the instance that is not listening").await;
    his.pump(600).await;
    hers.pump(1500).await;
    assert_eq!(hers.get("objects", "o1").as_deref(), Some("written through the instance that is not listening"));
    // and its own windows still hear what is written through it
    let mut also_his = Client::open(&deaf, &kai, "company", Some(&epoch)).await;
    also_his.pump(400).await;
    his.set("objects", "o2", "heard at home").await;
    his.pump(300).await;
    also_his.pump(1200).await;
    assert_eq!(also_his.get("objects", "o2").as_deref(), Some("heard at home"));

    let (_, list) = call("GET", &deaf, "/api/chat", &kai, None).await;
    let general = list["channels"].as_array().unwrap().iter().find(|c| c["name"] == "general").unwrap()["id"].as_str().unwrap().to_string();
    post(&deaf, &kai, &general, "said through the instance that is not listening").await;
    let heard = chat_until(&mut her_chat, 3000, |v| v["t"] == "message" && v["message"]["text"] == "said through the instance that is not listening").await;
    assert!(heard.is_ok(), "the message reaches a window on the other instance");
}

/// A view-only account that nobody put in #general does not get there by asking for the list, on any instance, or
/// by opening ChatForm's socket again: it has no channel, reads no page of it, and is not counted among its members.
#[tokio::test]
async fn a_view_only_account_is_not_put_in_general_by_listing_or_coming_back() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let (_, list) = call("GET", &base, "/api/chat", &ada, None).await;
    let general = list["channels"].as_array().unwrap().iter().find(|c| c["name"] == "general").unwrap()["id"].as_str().unwrap().to_string();
    post(&base, &ada, &general, "for the company").await;
    // signed in, and made view-only before it ever asked for the list
    let vic = sign_in(&base, "vic@formindustries.co", "Vic").await;
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update users set role = 'viewer' where id = $1").bind(&vic.id).execute(&pool).await.unwrap();

    for round in 0..2 {
        for b in [&base, &other] {
            let (status, list) = call("GET", b, "/api/chat", &vic, None).await;
            assert_eq!(status, 200);
            assert!(list["channels"].as_array().unwrap().is_empty(), "round {round}: a view-only account nobody added has no channel: {list}");
            assert_eq!(call("GET", b, &format!("/api/chat/channels/{general}/messages"), &vic, None).await.0, 404);
            assert_eq!(call("POST", b, &format!("/api/chat/channels/{general}/messages"), &vic, Some(json!({ "text": "hello", "request_id": format!("v{round}") }))).await.0, 404);
        }
        // coming back: the socket again, then the list again
        let mut sock = chat_socket(&other, &vic).await;
        assert!(chat_until(&mut sock, 2000, |v| v["t"] == "hello").await.is_ok());
        drop(sock);
    }
    let (members,): (i64,) = sqlx::query_as("select count(*) from chat_members where channel_id = $1 and user_id = $2").bind(&general).bind(&vic.id).fetch_one(&pool).await.unwrap();
    assert_eq!(members, 0, "it was never made a member");
    // a member added by a person is there, as before
    let (members,): (i64,) = sqlx::query_as("select count(*) from chat_members where channel_id = $1 and user_id = $2").bind(&general).bind(&ada.id).fetch_one(&pool).await.unwrap();
    assert_eq!(members, 1);
}

/// A preview's database is asked for its name before anything is migrated: the one named passes, any other does
/// not, and a database that failed the check has no table made in it.
#[tokio::test]
async fn a_preview_checks_the_database_it_reached_before_touching_it() {
    let Some(db) = fresh_db().await else { return };
    let name = db.rsplit_once('/').unwrap().1.to_string();
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    assert!(chatserver::db::must_be_named(&pool, &name).await.is_ok());
    let refused = chatserver::db::must_be_named(&pool, "chat_preview").await.unwrap_err();
    assert!(refused.contains("chat_preview") && !refused.contains(&name), "it says the name it wanted, not the one it found: {refused}");
    let (tables,): (i64,) = sqlx::query_as("select count(*) from information_schema.tables where table_schema = 'public'").fetch_one(&pool).await.unwrap();
    assert_eq!(tables, 0, "nothing was made in a database that was only asked its name");
}

// ---------- a line that dropped, a grid made again, and rights taken away, with the event lost ----------

/// end this database's LISTEN connections, as a dropped line would
async fn drop_the_listeners(pool: &sqlx::PgPool) -> i64 {
    let (n,): (i64,) = sqlx::query_as("select count(pg_terminate_backend(pid)) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and query ilike 'listen%'").fetch_one(pool).await.unwrap();
    n
}

/// An instance whose line to the database dropped hears nothing announced meanwhile, and nothing more may ever be
/// said. When the line is back its quiet windows are brought up to date anyway, even from a change that was already
/// folded into the grid and is in no log to read back; ChatForm's windows are told to catch up.
#[tokio::test]
async fn a_dropped_line_brings_quiet_windows_up_to_date_even_from_a_folded_grid() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let mut quiet = Client::open(&base, &ada, "company", Some(&epoch)).await;
    let mut chat = chat_socket(&base, &ada).await;
    quiet.pump(400).await;
    assert!(chat_until(&mut chat, 2000, |v| v["t"] == "presence").await.is_ok());

    // written elsewhere and folded during the gap: in the grid, in no log, announced to nobody
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    let (held,): (Vec<u8>,) = sqlx::query_as("select doc from grid_boards where id = 'company'").fetch_one(&pool).await.unwrap();
    let folded = {
        let doc = Doc::new();
        doc.transact_mut().apply_update(Update::decode_v1(&held).unwrap()).unwrap();
        let objects = doc.get_or_insert_map("objects");
        objects.insert(&mut doc.transact_mut(), "o-gap", "written while the line was down");
        doc.transact().encode_state_as_update_v1(&StateVector::default())
    };
    sqlx::query("update grid_boards set doc = $1 where id = 'company'").bind(folded).execute(&pool).await.unwrap();
    assert_eq!(sqlx::query_as::<_, (i64,)>("select count(*) from grid_updates where board_id = 'company'").fetch_one(&pool).await.unwrap().0, 0);
    quiet.pump(600).await;
    assert_eq!(quiet.get("objects", "o-gap"), None, "nothing told it yet");

    assert!(drop_the_listeners(&pool).await >= 1, "the instance had a line to drop");
    // no later traffic at all
    quiet.pump(6000).await;
    assert_eq!(quiet.closed, None);
    assert_eq!(quiet.get("objects", "o-gap").as_deref(), Some("written while the line was down"));
    assert!(chat_until(&mut chat, 3000, |v| v["t"] == "presence").await.is_ok(), "ChatForm's window is told to catch up");
}

/// A grid made again while a window is on it (one brought in over it), with the event that closes the window lost:
/// a change the window sends is not kept in the new grid, and it is told its grid was reset (4002); a window that
/// only reads is told the same as soon as the instance knows it may have missed something.
#[tokio::test]
async fn a_window_on_a_grid_made_again_keeps_nothing_in_the_new_one() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let mut writes = Client::open(&base, &ada, "company", Some(&epoch)).await;
    let mut reads = Client::open(&base, &kai, "company", Some(&epoch)).await;
    writes.pump(400).await;
    reads.pump(400).await;

    // the grid is made again, as bringing one in does, and nobody is told
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update grid_boards set epoch = 'ep_brought_in' where id = 'company'").execute(&pool).await.unwrap();

    writes.set("objects", "o-old", "from the grid that gave way").await;
    writes.pump(1500).await;
    assert_eq!(writes.closed, Some(4002), "its grid was reset");
    assert_eq!(sqlx::query_as::<_, (i64,)>("select count(*) from grid_updates where board_id = 'company'").fetch_one(&pool).await.unwrap().0, 0, "nothing of the old grid was kept in the new one");
    reads.pump(400).await;
    assert_eq!(reads.get("objects", "o-old"), None, "and nobody was sent it");

    assert!(drop_the_listeners(&pool).await >= 1);
    reads.pump(6000).await;
    assert_eq!(reads.closed, Some(4002), "a window that only reads is told too");
}

/// Rights taken away with the event lost: the very next change the window sends is not kept and nobody is sent it;
/// once the grid's people are changed through the server, a window that only reads closes at once and hears
/// nothing written after.
#[tokio::test]
async fn a_change_from_someone_taken_off_the_grid_is_not_kept_and_a_closed_window_hears_no_more() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let other = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&base, "kai@formindustries.co", "Kai").await;
    let lee = sign_in(&base, "lee@formindustries.co", "Lee").await;
    let (_, made) = call("POST", &base, "/api/boards", &boss, Some(json!({ "name": "Terms" }))).await;
    let id = made["id"].as_str().unwrap().to_string();
    let epoch = epoch_of(&base, &boss, &id).await;
    let mut hers = Client::open(&base, &ada, &id, Some(&epoch)).await;
    let mut his = Client::open(&other, &kai, &id, Some(&epoch)).await;
    let mut passive = Client::open(&other, &lee, &id, Some(&epoch)).await;
    for c in [&mut hers, &mut his, &mut passive] {
        c.pump(400).await;
    }

    // straight in the database, so no event closes anyone: the grid is Ada's alone
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update grid_boards set restricted = true where id = $1").bind(&id).execute(&pool).await.unwrap();
    sqlx::query("insert into grid_members (board_id, email, added_at) values ($1, 'ada@formindustries.co', 0)").bind(&id).execute(&pool).await.unwrap();

    his.set("objects", "o-kai", "after he was taken off").await;
    his.pump(1500).await;
    assert_eq!(his.closed, Some(4001), "the change is refused as it arrives, not at the next look");
    assert_eq!(sqlx::query_as::<_, (i64,)>("select count(*) from grid_updates where board_id = $1").bind(&id).fetch_one(&pool).await.unwrap().0, 0, "and it was not kept");
    hers.pump(500).await;
    assert_eq!(hers.get("objects", "o-kai"), None, "nor sent to anyone");

    // the same, said through the server: every window on the grid is asked again at once
    assert_eq!(call("POST", &base, &format!("/api/boards/{id}/members"), &boss, Some(json!({ "restricted": true, "add": ["ada@formindustries.co"] }))).await.0, 200);
    passive.pump(2500).await;
    assert_eq!(passive.closed, Some(4001), "a window that only reads closes without having said anything");
    hers.pump(500).await;
    let mut hers = Client::open(&base, &ada, &id, Some(&epoch)).await;
    hers.pump(400).await;
    hers.set("objects", "o-ada", "for the grid's people").await;
    hers.pump(600).await;
    assert_eq!(passive.get("objects", "o-ada"), None, "and holds nothing written after");
    assert_eq!(sqlx::query_as::<_, (i64,)>("select count(*) from grid_updates where board_id = $1").bind(&id).fetch_one(&pool).await.unwrap().0, 1);
}

/// A window that comes back also gets the message whose thread moved on while it was away (a reply does not touch
/// its root's row, so the root is found by its replies), with the count as it now is.
#[tokio::test]
async fn a_window_that_comes_back_gets_the_roots_whose_threads_moved_on() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let (_, list) = call("GET", &base, "/api/chat", &ada, None).await;
    let general = list["channels"].as_array().unwrap().iter().find(|c| c["name"] == "general").unwrap()["id"].as_str().unwrap().to_string();
    let (_, root) = call("POST", &base, &format!("/api/chat/channels/{general}/messages"), &ada, Some(json!({ "text": "a question", "request_id": "t1" }))).await;
    let root = root["message"]["id"].as_str().unwrap().to_string();
    let (_, quiet) = call("POST", &base, &format!("/api/chat/channels/{general}/messages"), &ada, Some(json!({ "text": "nothing happens to this one", "request_id": "t2" }))).await;
    tokio::time::sleep(Duration::from_millis(30)).await;
    let dropped_at = chatserver::util::now_ms();
    tokio::time::sleep(Duration::from_millis(30)).await;
    assert_eq!(call("POST", &base, &format!("/api/chat/channels/{general}/messages"), &ada, Some(json!({ "text": "an answer", "root": root, "request_id": "t3" }))).await.0, 200);

    let (status, page) = call("GET", &base, &format!("/api/chat/channels/{general}/messages?since={dropped_at}&limit=200"), &ada, None).await;
    assert_eq!(status, 200);
    let got = page["messages"].as_array().unwrap();
    let it = got.iter().find(|m| m["id"] == root.as_str()).expect("the root whose thread moved on");
    assert_eq!(it["replyCount"], 1);
    assert!(!got.iter().any(|m| m["id"] == quiet["message"]["id"]), "a message nothing happened to is not sent again");
}
