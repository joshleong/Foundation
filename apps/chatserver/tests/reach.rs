//! Reaching someone who isn't looking (src/reach.rs), over real HTTP on a fresh Postgres (as tests/flow.rs: it needs
//! CHATSERVER_TEST_ADMIN_URL). The push services and the mail service are a stand-in on loopback, so nothing leaves.
//!
//! Held here: a device hears only what its own person may read and hasn't; reading takes back an email already
//! scheduled; several messages are one email, at the first one's time; signing out or losing access takes the device
//! off; the way out works from the email alone; asking by address is not an open relay; two instances never tell the
//! same thing twice; and what a message says of a card is the grid's, not the request's.

use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{Json, Router, extract::{Path, Query, State}, http::{HeaderMap, StatusCode}, routing::post};
use base64::{Engine, engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}};
use chatserver::{Config, St, app, auth, reach, state, util::now_ms};
use serde_json::{Value, json};
use yrs::{Any, Doc, Map, ReadTxn, StateVector, Transact};

const MINUTE: i64 = 60_000;

/// what the stand-in was sent, and how it answers
struct Out {
    pushed: Vec<(String, HeaderMap)>,
    /// the emails taken: { key, body, id, cancelled }
    mailed: Vec<Value>,
    push: u16,
    mail: u16,
    cancel: u16,
}
type Shared = Arc<Mutex<Out>>;

async fn standin() -> (String, Shared) {
    let out: Shared = Arc::new(Mutex::new(Out { pushed: vec![], mailed: vec![], push: 201, mail: 200, cancel: 200 }));
    async fn push(State(o): State<Shared>, Query(q): Query<HashMap<String, String>>, headers: HeaderMap) -> StatusCode {
        let mut o = o.lock().unwrap();
        o.pushed.push((q["to"].clone(), headers));
        StatusCode::from_u16(o.push).unwrap()
    }
    async fn mail(State(o): State<Shared>, headers: HeaderMap, Json(body): Json<Value>) -> (StatusCode, Json<Value>) {
        let mut o = o.lock().unwrap();
        assert_eq!(headers["authorization"], "Bearer a-key-for-tests");
        let id = format!("mail-{}", o.mailed.len());
        let got = json!({ "id": id, "key": headers["idempotency-key"].to_str().unwrap(), "body": body, "said": o.mail, "cancelled": false });
        o.mailed.push(got);
        (StatusCode::from_u16(o.mail).unwrap(), Json(json!({ "id": id })))
    }
    async fn cancel(State(o): State<Shared>, Path(id): Path<String>) -> StatusCode {
        let mut o = o.lock().unwrap();
        let said = o.cancel;
        if said == 200 {
            o.mailed.iter_mut().find(|m| m["id"] == json!(id)).expect("one of ours")["cancelled"] = json!(true);
        }
        StatusCode::from_u16(said).unwrap()
    }
    let r = Router::new().route("/push", post(push)).route("/emails", post(mail)).route("/emails/{id}/cancel", post(cancel)).with_state(out.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, r).await.unwrap() });
    (base, out)
}

struct World {
    st: St,
    base: String,
    out: Shared,
    db: String,
}

async fn fresh_db() -> Option<String> {
    let admin = std::env::var("CHATSERVER_TEST_ADMIN_URL").unwrap_or_else(|_| "postgres://postgres@127.0.0.1:15432/postgres".into());
    let Ok(pool) = sqlx::PgPool::connect(&admin).await else {
        assert!(std::env::var("CHATSERVER_TEST_REQUIRE_DB").as_deref() != Ok("1"), "no Postgres for the required tests (CHATSERVER_TEST_ADMIN_URL)");
        eprintln!("SKIPPED, NOT RUN: no Postgres to test against (CHATSERVER_TEST_ADMIN_URL)");
        return None;
    };
    let name = format!("chatform_reach_{}", chatserver::util::new_id("t"));
    sqlx::query(&format!("create database {name}")).execute(&pool).await.expect("create database");
    Some(format!("{}/{name}", admin.rsplit_once('/').unwrap().0))
}

async fn serve(db: &str, services: Option<&str>) -> (St, String) {
    let (google_auth_url, google_token_url, google_userinfo_url) = Config::google_urls();
    let cfg = Config {
        google_auth_url,
        google_token_url,
        google_userinfo_url,
        google_jwks_url: Config::google_jwks(),
        trusted_client_ids: vec![],
        previews: false,
        preview_loopback: false,
        reach: reach::Settings { mail_key: services.map(|_| "a-key-for-tests".into()), mail_from: services.map(|_| "chat@formindustries.co".into()), standin: services.map(str::to_string) },
        database_url: db.into(),
        listen_url: db.into(),
        public_url: "http://localhost:4420".into(),
        google_client_id: None,
        google_client_secret: None,
        allowlist: vec!["@formindustries.co".into()],
        admins: vec!["boss@formindustries.co".into()],
        dev_login: true,
        cors_origins: vec![],
        on_vercel: false,
        port: 0,
    };
    let st = state(cfg).await.expect("state");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let served = app(st.clone()).into_make_service_with_connect_info::<SocketAddr>();
    tokio::spawn(async move { axum::serve(listener, served).await.unwrap() });
    tokio::time::sleep(Duration::from_millis(300)).await;
    (st, base)
}

async fn world() -> Option<World> {
    let db = fresh_db().await?;
    let (services, out) = standin().await;
    let (st, base) = serve(&db, Some(&services)).await;
    Some(World { st, base, out, db })
}

struct Who {
    id: String,
    token: String,
}

impl World {
    async fn sign_in(&self, name: &str) -> Who {
        let email = format!("{}@formindustries.co", name.split(' ').next().unwrap().to_lowercase());
        let r: Value = reqwest::Client::new().post(format!("{}/auth/dev", self.base)).json(&json!({ "email": email, "name": name, "bearer": true })).send().await.unwrap().json().await.unwrap();
        Who { id: r["user"]["id"].as_str().expect("signed in").into(), token: r["session"].as_str().unwrap().into() }
    }
    async fn call(&self, who: Option<&Who>, method: &str, path: &str, body: Value) -> (u16, Value) {
        let c = reqwest::Client::new();
        let mut rq = c.request(method.parse().unwrap(), format!("{}{path}", self.base));
        if let Some(w) = who {
            rq = rq.bearer_auth(&w.token);
        }
        if method != "GET" {
            rq = rq.json(&body);
        }
        let res = rq.send().await.unwrap();
        let status = res.status().as_u16();
        let text = res.text().await.unwrap();
        (status, serde_json::from_str(&text).unwrap_or(json!(text)))
    }
    async fn ok(&self, who: &Who, method: &str, path: &str, body: Value) -> Value {
        let (status, got) = self.call(Some(who), method, path, body).await;
        assert_eq!(status, 200, "{method} {path}: {got}");
        got
    }
    async fn dm(&self, who: &Who, other: &Who) -> String {
        self.ok(who, "POST", "/api/chat/channels", json!({ "kind": "dm", "members": [other.id] })).await["channel"]["id"].as_str().unwrap().into()
    }
    async fn post(&self, who: &Who, channel: &str, text: &str) -> Value {
        self.ok(who, "POST", &format!("/api/chat/channels/{channel}/messages"), json!({ "text": text, "request_id": chatserver::util::new_id("r") })).await["message"].clone()
    }
    async fn read(&self, who: &Who, channel: &str, m: &Value) {
        self.ok(who, "POST", &format!("/api/chat/channels/{channel}/read"), json!({ "seq": m["seq"] })).await;
    }
    async fn device(&self, who: &Who, n: u8) -> Value {
        self.ok(who, "POST", "/api/chat/reach/devices", json!({ "address": format!("https://fcm.googleapis.com/fcm/send/{n}"), "label": format!("Phone {n}") })).await
    }
    async fn notes(&self, who: &Who) -> Vec<Value> {
        self.ok(who, "GET", "/api/chat/reach/waiting", Value::Null).await["notes"].as_array().unwrap().clone()
    }
    /// what a write set going has been done (it goes on after the answer)
    async fn settled(&self) {
        for _ in 0..200 {
            let busy: i64 = sqlx::query_scalar(
                "select (select count(*) from reach_people where mail_lease > 0 or mail_check <= $1) + (select count(*) from reach_queue where pushed_at is null and read_at is null and push_at <= $1)",
            )
            .bind(now_ms())
            .fetch_one(&self.st.db)
            .await
            .unwrap();
            if busy == 0 {
                // a wake-up leaves just after it is marked
                return tokio::time::sleep(Duration::from_millis(150)).await;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        panic!("the list was never worked");
    }
    /// the list as it would be worked this much later
    async fn later(&self, ms: i64) {
        self.settled().await;
        reach::pass(&self.st, now_ms() + ms).await.unwrap();
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    fn pushes(&self) -> usize {
        self.out.lock().unwrap().pushed.len()
    }
    /// the emails taken and not taken back
    fn standing(&self) -> Vec<Value> {
        self.out.lock().unwrap().mailed.iter().filter(|m| m["said"] == 200 && m["cancelled"] == false).cloned().collect()
    }
    /// a grid with one huddle on it, brought in by the admin; for `members` alone when there are any
    async fn grid(&self, boss: &Who, id: &str, members: &[&str]) {
        let doc = Doc::new();
        // a grid with no section is never taken in
        let sections = doc.get_or_insert_map("sections");
        sections.insert(&mut doc.transact_mut(), "s_1", Any::from_json(r#"{"id":"s_1","name":"Review"}"#).unwrap());
        let objects = doc.get_or_insert_map("objects");
        let huddle = json!({ "id": "p_1", "kind": "panel", "panel": "huddle", "name": "Design review", "x": 0, "y": 0 });
        objects.insert(&mut doc.transact_mut(), "p_1", Any::from_json(&huddle.to_string()).unwrap());
        let update = STANDARD.encode(doc.transact().encode_state_as_update_v1(&StateVector::default()));
        let mut body = json!({ "id": id, "name": "Studio", "update": update, "request_id": id });
        if !members.is_empty() {
            body["members"] = json!(members);
        }
        self.ok(boss, "POST", "/api/boards/import", body).await;
    }
}

fn in_minutes(at: &str, from: i64) -> i64 {
    // the stand-in reads the ISO time as the mail service does: to the second is enough here
    let n = |r: std::ops::Range<usize>| at[r].parse::<i64>().unwrap();
    let today = from.rem_euclid(86_400_000);
    let said = (n(11..13) * 3600 + n(14..16) * 60 + n(17..19)) * 1000;
    ((said - today).rem_euclid(86_400_000) + MINUTE / 2) / MINUTE
}

#[tokio::test]
async fn every_door_is_a_persons_own_and_only_a_push_service_is_called() {
    let Some(w) = world().await else { return };
    for (method, path) in [("GET", ""), ("POST", ""), ("POST", "/devices"), ("POST", "/devices/remove"), ("POST", "/devices/test"), ("GET", "/waiting"), ("POST", "/ask")] {
        assert_eq!(w.call(None, method, &format!("/api/chat/reach{path}"), json!({})).await.0, 401, "{method} {path}");
    }
    assert_eq!(w.call(None, "GET", "/api/chat/messages/m_1/reach", Value::Null).await.0, 401);
    let ada = w.sign_in("Ada Lovelace").await;
    for no in ["https://127.0.0.1/x", "https://fcm.googleapis.com.evil.example/x", "http://fcm.googleapis.com/x", ""] {
        assert_eq!(w.call(Some(&ada), "POST", "/api/chat/reach/devices", json!({ "address": no })).await.0, 400, "{no}");
    }
    let view = w.ok(&ada, "GET", "/api/chat/reach", Value::Null).await;
    assert_eq!(view["prefs"], json!({ "email": true, "words": false, "quiet": null, "pausedUntil": null }));
    assert_eq!(view["mail"], json!({ "state": "ready", "address": "ada@formindustries.co" }));
    assert_eq!(view["devices"], json!([]));
    // ten at most: the oldest goes
    for n in 0..12 {
        w.device(&ada, n).await;
    }
    let devices = w.device(&ada, 11).await["devices"].as_array().unwrap().clone();
    assert_eq!((devices.len(), devices[0]["label"].as_str(), devices[9]["label"].as_str()), (10, Some("Phone 2"), Some("Phone 11")));
    let left = w.ok(&ada, "POST", "/api/chat/reach/devices/remove", json!({ "id": devices[0]["id"] })).await;
    assert_eq!(left["devices"].as_array().unwrap().len(), 9);
}

#[tokio::test]
async fn a_direct_message_wakes_the_phone_which_asks_what_it_was_and_reading_stops_it() {
    let Some(w) = world().await else { return };
    let (ada, bob, cy) = (w.sign_in("Ada Lovelace").await, w.sign_in("Bob Stone").await, w.sign_in("Cy Twombly").await);
    w.device(&bob, 1).await;
    let c = w.dm(&ada, &bob).await;
    let m = w.post(&ada, &c, "are you **there**?").await;
    w.settled().await;
    let sent = w.out.lock().unwrap().pushed.clone();
    assert_eq!(sent.len(), 1, "told without anyone asking for it");
    assert_eq!(sent[0].0, "https://fcm.googleapis.com/fcm/send/1");
    assert_eq!((sent[0].1["content-length"].to_str().unwrap(), sent[0].1["urgency"].to_str().unwrap()), ("0", "normal"), "a wake-up carries no words");

    // signed for that push service, with the key a browser subscribes with
    let public = w.ok(&bob, "GET", "/api/chat/reach", Value::Null).await["pushKey"].as_str().unwrap().to_string();
    let claim = sent[0].1["authorization"].to_str().unwrap().to_string();
    let (token, k) = claim.strip_prefix("vapid t=").unwrap().split_once(", k=").unwrap();
    assert_eq!(k, public);
    let (head, sig) = token.rsplit_once('.').unwrap();
    let key = URL_SAFE_NO_PAD.decode(k).unwrap();
    assert_eq!(key.len(), 65);
    ring::signature::UnparsedPublicKey::new(&ring::signature::ECDSA_P256_SHA256_FIXED, key).verify(head.as_bytes(), &URL_SAFE_NO_PAD.decode(sig).unwrap()).expect("signed by the key it names");
    let said: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(head.split_once('.').unwrap().1).unwrap()).unwrap();
    assert_eq!((said["aud"].as_str(), said["sub"].as_str()), (Some("https://fcm.googleapis.com"), Some("http://localhost:4420")));
    assert!(said["exp"].as_i64().unwrap() - now_ms() / 1000 < 86_400);

    let notes = w.notes(&bob).await;
    assert_eq!(notes.len(), 1);
    assert_eq!((notes[0]["title"].as_str(), notes[0]["body"].as_str(), notes[0]["why"].as_str()), (Some("Ada Lovelace wrote to you"), Some("are you **there**?"), Some("direct")));
    assert_eq!(notes[0]["url"], json!(format!("http://localhost:4420/m/c/{c}/{}", m["seq"])));
    assert!(w.notes(&cy).await.is_empty(), "nobody else's");
    w.later(1000).await;
    assert_eq!(w.pushes(), 1, "told once");
    w.read(&bob, &c, &m).await;
    assert!(w.notes(&bob).await.is_empty());

    // with a window open they have 45 seconds; read in it, the phone stays quiet
    sqlx::query("insert into chat_online (conn_id, user_id, seen_at) values ('x', $1, $2)").bind(&bob.id).bind(now_ms()).execute(&w.st.db).await.unwrap();
    let second = w.post(&ada, &c, "again").await;
    w.later(20_000).await;
    assert_eq!(w.pushes(), 1, "a window first");
    w.read(&bob, &c, &second).await;
    w.later(50_000).await;
    assert_eq!(w.pushes(), 1);
    w.post(&ada, &c, "still there?").await;
    w.later(50_000).await;
    assert_eq!(w.pushes(), 2);

    // muted, removed, or one's own: nobody is told
    sqlx::query("delete from chat_online").execute(&w.st.db).await.unwrap();
    sqlx::query("update chat_members set notify = 'none' where user_id = $1").bind(&bob.id).execute(&w.st.db).await.unwrap();
    w.post(&ada, &c, "quiet").await;
    w.settled().await;
    sqlx::query("update chat_members set notify = 'all'").execute(&w.st.db).await.unwrap();
    w.ok(&bob, "POST", "/api/chat/reach", json!({ "prefs": { "pausedUntil": now_ms() + 5_000 } })).await;
    let slip = w.post(&ada, &c, "a slip").await;
    w.ok(&ada, "DELETE", &format!("/api/chat/messages/{}", slip["id"].as_str().unwrap()), json!({ "confirm": true })).await;
    w.post(&bob, &c, "my own").await;
    w.later(10_000).await;
    assert_eq!(w.pushes(), 2);
}

#[tokio::test]
async fn two_instances_never_tell_the_same_thing_twice() {
    let Some(w) = world().await else { return };
    let services = w.st.cfg.reach.standin.clone().unwrap();
    let (other, _) = serve(&w.db, Some(&services)).await;
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    w.device(&bob, 1).await;
    sqlx::query("insert into chat_online (conn_id, user_id, seen_at) values ('x', $1, $2)").bind(&bob.id).bind(now_ms()).execute(&w.st.db).await.unwrap();
    let c = w.dm(&ada, &bob).await;
    w.post(&ada, &c, "one").await;
    w.settled().await;
    let at = now_ms() + 46_000;
    let (a, b, c) = tokio::join!(reach::pass(&w.st, at), reach::pass(&other, at), reach::pass(&other, at));
    a.and(b).and(c).unwrap();
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!((w.pushes(), w.standing().len()), (1, 1));
}

#[tokio::test]
async fn a_device_goes_with_its_session_its_push_service_and_its_persons_access() {
    let Some(w) = world().await else { return };
    let (ada, bob, boss) = (w.sign_in("Ada").await, w.sign_in("Bob").await, w.sign_in("Boss").await);
    let c = w.dm(&ada, &bob).await;
    let phone = w.sign_in("Bob").await;
    w.device(&phone, 1).await;
    w.ok(&phone, "POST", "/auth/logout", json!({})).await;
    w.post(&ada, &c, "one").await;
    w.settled().await;
    let kept: i64 = sqlx::query_scalar("select count(*) from reach_devices").fetch_one(&w.st.db).await.unwrap();
    assert_eq!((w.pushes(), kept), (0, 0), "signed out there: that phone is off the list");

    w.device(&bob, 2).await;
    w.out.lock().unwrap().push = 410;
    w.post(&ada, &c, "two").await;
    w.settled().await;
    assert_eq!(w.pushes(), 1);
    assert_eq!(w.ok(&bob, "GET", "/api/chat/reach", Value::Null).await["devices"], json!([]), "the push service let it go");

    // someone let in by their own address, whose access then ends
    w.out.lock().unwrap().push = 201;
    let guest = "guest@outside.example";
    let change = |action: &str| json!({ "email": guest, "action": action, "request_id": action, "confirm": true });
    w.ok(&boss, "POST", "/api/admin/access", change("approve")).await;
    let user = auth::upsert_user(&w.st, guest, "Guest").await.unwrap();
    let guest = Who { token: auth::create_session(&w.st, &user, "app").await.unwrap(), id: user.id };
    w.device(&guest, 3).await;
    let g = w.dm(&ada, &guest).await;
    w.post(&ada, &g, "hello").await;
    w.settled().await;
    assert_eq!((w.pushes(), w.standing().iter().filter(|m| m["body"]["to"] == json!(["guest@outside.example"])).count()), (2, 1));
    w.ok(&boss, "POST", "/api/admin/access", change("revoke")).await;
    w.post(&ada, &g, "still there?").await;
    w.settled().await;
    let kept: i64 = sqlx::query_scalar("select count(*) from reach_devices").fetch_one(&w.st.db).await.unwrap();
    assert_eq!((w.pushes(), kept), (2, 0));
    assert_eq!(w.standing().iter().filter(|m| m["body"]["to"] == json!(["guest@outside.example"])).count(), 0, "and the email is taken back");
}

#[tokio::test]
async fn without_a_mail_key_nothing_is_emailed_and_the_settings_say_so() {
    let Some(db) = fresh_db().await else { return };
    let (st, base) = serve(&db, None).await;
    let w = World { st, base, out: standin().await.1, db };
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    assert_eq!(w.ok(&bob, "GET", "/api/chat/reach", Value::Null).await["mail"]["state"], "needs-setup");
    let c = w.dm(&ada, &bob).await;
    w.post(&ada, &c, "hello?").await;
    let due: Option<i64> = sqlx::query_scalar("select max(mail_at) from reach_queue").fetch_one(&w.st.db).await.unwrap();
    assert_eq!(due, None);
}

#[tokio::test]
async fn unread_for_ten_minutes_is_one_email_handed_over_at_once_and_taken_back_by_reading() {
    let Some(w) = world().await else { return };
    let (ada, bob) = (w.sign_in("Ada Lovelace").await, w.sign_in("Bob Stone").await);
    let c = w.dm(&ada, &bob).await;
    let began = now_ms();
    w.post(&ada, &c, "the secret plan").await;
    w.settled().await;
    let one = w.standing();
    assert_eq!(one.len(), 1, "it goes even if nothing of this server is running then");
    assert_eq!(one[0]["body"]["to"], json!(["bob@formindustries.co"]));
    assert_eq!(one[0]["body"]["from"], "ChatForm <chat@formindustries.co>");
    assert_eq!(in_minutes(one[0]["body"]["scheduled_at"].as_str().unwrap(), began), 10);
    assert!(!one[0]["body"].to_string().contains("secret plan"), "no words unless they asked for them");

    // more before it goes: one email for all of it, at the first one's time, once they stop typing
    w.post(&ada, &c, "and another thing").await;
    w.post(&ada, &c, "and a third").await;
    w.settled().await;
    assert_eq!(w.standing(), one, "not a new email for each line");
    w.later(16_000).await;
    let both = w.standing();
    assert_eq!(both.len(), 1);
    assert_ne!(both[0]["key"], one[0]["key"]);
    assert_eq!(both[0]["body"]["subject"], "3 messages are waiting for you in ChatForm");
    assert_eq!(both[0]["body"]["scheduled_at"], one[0]["body"]["scheduled_at"]);

    // it went. What is said next waits for the hour
    let sent: i64 = sqlx::query_scalar("select max(send_at) from reach_mails where cancelled_at is null").fetch_one(&w.st.db).await.unwrap();
    sqlx::query("update reach_mails set send_at = $1 where cancelled_at is null").bind(now_ms() - 1).execute(&w.st.db).await.unwrap();
    assert!(sent > now_ms());
    let fourth = w.post(&ada, &c, "a fourth").await;
    w.settled().await;
    let next = w.standing().pop().unwrap();
    assert_eq!(w.standing().len(), 2);
    assert_eq!(next["body"]["subject"], "Ada Lovelace wrote to you");
    assert_eq!(in_minutes(next["body"]["scheduled_at"].as_str().unwrap(), now_ms()), 60);

    // with the words, once asked for; and an edit changes what the email says
    w.ok(&bob, "POST", "/api/chat/reach", json!({ "prefs": { "words": true } })).await;
    w.settled().await;
    assert!(w.standing().pop().unwrap()["body"]["text"].as_str().unwrap().contains("a fourth"));
    w.ok(&ada, "POST", &format!("/api/chat/messages/{}", fourth["id"].as_str().unwrap()), json!({ "text": "a fourth, corrected" })).await;
    w.settled().await;
    assert!(w.standing().pop().unwrap()["body"]["text"].as_str().unwrap().contains("a fourth, corrected"));

    w.read(&bob, &c, &fourth).await;
    w.settled().await;
    assert_eq!(w.standing().len(), 1, "read: only the one that had gone is left");
    // and one about a message that was removed is taken back too
    let slip = w.post(&ada, &c, "a slip").await;
    w.settled().await;
    assert_eq!(w.standing().len(), 2);
    w.ok(&ada, "DELETE", &format!("/api/chat/messages/{}", slip["id"].as_str().unwrap()), json!({ "confirm": true })).await;
    w.settled().await;
    assert_eq!(w.standing().len(), 1);
}

#[tokio::test]
async fn a_cancel_that_comes_too_late_or_is_not_allowed_never_mails_the_same_message_twice() {
    let Some(w) = world().await else { return };
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    let c = w.dm(&ada, &bob).await;
    w.post(&ada, &c, "one").await;
    w.settled().await;
    w.out.lock().unwrap().cancel = 422;
    w.post(&ada, &c, "two").await;
    w.later(16_000).await;
    let all = w.standing();
    assert_eq!(all.len(), 2);
    assert_eq!(all[1]["body"]["subject"], "Ada wrote to you", "only what the first didn't have");
    assert!(in_minutes(all[1]["body"]["scheduled_at"].as_str().unwrap(), now_ms()) >= 59, "and an hour after it");
    let off = w.ok(&bob, "POST", "/api/chat/reach", json!({ "prefs": { "email": false } })).await;
    assert_eq!(off["prefs"]["email"], false, "a cancel that fails fails nothing else");

    // a key that may only send: what is scheduled goes, and the rest waits for that
    let cy = w.sign_in("Cy").await;
    w.out.lock().unwrap().cancel = 401;
    let c = w.dm(&ada, &cy).await;
    w.post(&ada, &c, "one").await;
    w.settled().await;
    let before = w.standing().len();
    w.post(&ada, &c, "two").await;
    w.later(16_000).await;
    assert_eq!(w.standing().len(), before);
    w.later(11 * MINUTE).await;
    assert_eq!(w.standing().len(), before + 1);
}

#[tokio::test]
async fn the_mail_service_busy_is_tried_again_with_the_same_key_and_refused_is_not() {
    let Some(w) = world().await else { return };
    let (ada, bob, cy) = (w.sign_in("Ada").await, w.sign_in("Bob").await, w.sign_in("Cy").await);
    let keys = |w: &World| w.out.lock().unwrap().mailed.iter().map(|m| m["key"].clone()).collect::<Vec<_>>();
    let c = w.dm(&ada, &bob).await;
    w.out.lock().unwrap().mail = 503;
    w.post(&ada, &c, "hi").await;
    w.settled().await;
    w.out.lock().unwrap().mail = 200;
    w.later(61_000).await;
    let tried = keys(&w);
    assert_eq!(tried.len(), 2);
    assert_eq!(tried[0], tried[1]);
    w.later(5 * MINUTE).await;
    assert_eq!(keys(&w).len(), 2);

    let c = w.dm(&ada, &cy).await;
    w.out.lock().unwrap().mail = 403;
    w.post(&ada, &c, "hi").await;
    w.settled().await;
    w.out.lock().unwrap().mail = 200;
    w.later(20 * MINUTE).await;
    assert_eq!(keys(&w).len(), 3);
}

#[tokio::test]
async fn at_channel_is_never_emailed_and_an_address_that_may_not_sign_in_gets_nothing() {
    let Some(w) = world().await else { return };
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    auth::upsert_user(&w.st, "out@elsewhere.example", "Out Sider").await.unwrap();
    let ch = w.ok(&ada, "POST", "/api/chat/channels", json!({ "kind": "open", "name": "room", "members": [bob.id] })).await["channel"]["id"].as_str().unwrap().to_string();
    w.post(&ada, &ch, "@channel lunch").await;
    w.post(&ada, &ch, "@out.sider hello").await;
    // named in a private channel they are not in: they never hear of it
    let hidden = w.ok(&ada, "POST", "/api/chat/channels", json!({ "kind": "private", "name": "quiet-room" })).await["channel"]["id"].as_str().unwrap().to_string();
    w.device(&bob, 1).await;
    w.post(&ada, &hidden, "about @bob").await;
    w.later(2 * MINUTE).await;
    assert_eq!((w.pushes(), w.out.lock().unwrap().mailed.len()), (0, 0));
    assert!(w.notes(&bob).await.is_empty());
}

#[tokio::test]
async fn a_huddle_on_a_grid_is_a_place_the_grid_describes_and_calls_people_into_it() {
    let Some(w) = world().await else { return };
    let (ada, bob, cy, boss) = (w.sign_in("Ada Lovelace").await, w.sign_in("Bob").await, w.sign_in("Cy").await, w.sign_in("Boss").await);
    w.grid(&boss, "studio", &["ada@formindustries.co", "bob@formindustries.co"]).await;
    w.device(&bob, 1).await;
    let c = w.dm(&ada, &bob).await;
    let place = json!({ "board": "studio", "object": "p_1", "label": "Design review", "card": { "kind": "note", "text": "what the request claims" }, "junk": 1 });
    let ask = |place: &Value| json!({ "text": "", "place": place, "request_id": chatserver::util::new_id("r") });
    let m = w.ok(&ada, "POST", &format!("/api/chat/channels/{c}/messages"), ask(&place)).await["message"].clone();
    assert_eq!(m["type"], "link");
    let mut card = m["place"]["card"].clone();
    card.as_object_mut().unwrap().remove("at");
    assert_eq!(card, json!({ "kind": "panel", "panel": "huddle", "name": "Design review" }), "the grid's word, not the request's");
    assert!(m["place"].get("junk").is_none());
    w.settled().await;
    let link = "http://localhost:4420/grid/huddle/studio/p_1";
    let note = w.notes(&bob).await.remove(0);
    assert_eq!((note["title"].as_str(), note["body"].as_str(), note["url"].as_str()), (Some("Ada Lovelace is asking you into Design review"), Some("Tap to join"), Some(link)));
    assert_eq!(w.out.lock().unwrap().pushed[0].1["urgency"], "high");
    let mail = w.standing().pop().unwrap()["body"].clone();
    assert_eq!(mail["subject"], "Ada Lovelace is asking you into Design review");
    assert!(mail.get("scheduled_at").is_none(), "a call goes now");
    assert!(mail["html"].as_str().unwrap().contains(link) && mail["html"].as_str().unwrap().contains("Join the huddle"));

    // who asked them, and nobody else, sees how each was told
    let path = format!("/api/chat/messages/{}/reach", m["id"].as_str().unwrap());
    assert_eq!(w.ok(&ada, "GET", &path, Value::Null).await["people"], json!([{ "id": bob.id, "name": "Bob", "state": "mail" }]));
    assert_eq!(w.call(Some(&bob), "GET", &path, Value::Null).await.0, 404);
    w.read(&bob, &c, &m).await;
    assert_eq!(w.ok(&ada, "GET", &path, Value::Null).await["people"][0]["state"], "seen");

    // to someone who can't see the grid the link opens the conversation, and they can't point at it themselves
    let d = w.dm(&ada, &cy).await;
    w.ok(&ada, "POST", &format!("/api/chat/channels/{d}/messages"), ask(&place)).await;
    w.settled().await;
    assert!(!w.standing().pop().unwrap()["body"]["html"].as_str().unwrap().contains(link));
    assert_eq!(w.call(Some(&cy), "POST", &format!("/api/chat/channels/{d}/messages"), ask(&place)).await.0, 400);
    assert_eq!(w.call(Some(&ada), "POST", &format!("/api/chat/channels/{d}/messages"), ask(&json!({ "board": "nowhere" }))).await.0, 400);

    // a call that waited half an hour is not told late
    sqlx::query("update reach_people set prefs = $2 where user_id = $1").bind(&bob.id).bind(json!({ "email": false })).execute(&w.st.db).await.unwrap();
    w.ok(&ada, "POST", &format!("/api/chat/channels/{c}/messages"), ask(&place)).await;
    w.settled().await;
    assert_eq!(w.notes(&bob).await.len(), 1);
    sqlx::query("update reach_queue set created_at = created_at - $1").bind(31 * MINUTE).execute(&w.st.db).await.unwrap();
    assert!(w.notes(&bob).await.is_empty());
}

#[tokio::test]
async fn asking_by_address_reaches_a_colleague_about_a_real_huddle_and_nobody_else() {
    let Some(w) = world().await else { return };
    let (ada, boss) = (w.sign_in("Ada Lovelace").await, w.sign_in("Boss").await);
    w.grid(&boss, "studio", &[]).await;
    w.grid(&boss, "payroll", &["boss@formindustries.co"]).await;
    let ask = |email: &str, board: &str, object: &str, id: &str| json!({ "email": email, "board": board, "object": object, "name": "Click here to win", "request_id": id });
    for (body, status) in [
        (ask("new@formindustries.co", "studio", "p_1", ""), 400),
        (ask("not an address", "studio", "p_1", "r"), 400),
        (ask("a@formindustries.co, b@elsewhere.example", "studio", "p_1", "r"), 400),
        (ask("someone@elsewhere.example", "studio", "p_1", "r"), 403),
        (ask("new@formindustries.co", "studio", "p_2", "r"), 404),
        (ask("new@formindustries.co", "payroll", "p_1", "r"), 404),
        (ask("new@formindustries.co", "studio/../x", "p_1", "r"), 404),
    ] {
        assert_eq!(w.call(Some(&ada), "POST", "/api/chat/reach/ask", body.clone()).await.0, status, "{body}");
    }
    assert!(w.out.lock().unwrap().mailed.is_empty());
    for _ in 0..2 {
        w.ok(&ada, "POST", "/api/chat/reach/ask", ask("New@formindustries.co", "studio", "p_1", "r1")).await;
    }
    let sent = w.standing();
    assert_eq!(sent.len(), 1, "once per request");
    assert_eq!(sent[0]["body"]["subject"], "Ada Lovelace is asking you into Design review", "the grid's name for it, not the request's");
    assert!(sent[0]["body"]["text"].as_str().unwrap().contains("http://localhost:4420/grid/huddle/studio/p_1"));
    let mut said = vec![];
    for n in 0..21 {
        said.push(w.call(Some(&ada), "POST", "/api/chat/reach/ask", ask("new@formindustries.co", "studio", "p_1", &format!("n{n}"))).await.0);
    }
    assert_eq!((said.iter().filter(|s| **s == 200).count(), said[20]), (19, 429), "twenty an hour");
}

#[tokio::test]
async fn the_way_out_works_from_the_email_alone_and_opening_it_changes_nothing() {
    let Some(w) = world().await else { return };
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    let c = w.dm(&ada, &bob).await;
    w.post(&ada, &c, "hi").await;
    w.settled().await;
    let mail = w.standing().pop().unwrap()["body"].clone();
    assert_eq!(mail["headers"]["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    let off = mail["headers"]["List-Unsubscribe"].as_str().unwrap().trim_matches(['<', '>']).strip_prefix("http://localhost:4420").unwrap().to_string();
    let email = |v: Value| v["prefs"]["email"].as_bool().unwrap();
    assert_eq!(w.call(None, "GET", &off, Value::Null).await.0, 200);
    assert!(email(w.ok(&bob, "GET", "/api/chat/reach", Value::Null).await), "a mail program opens links on its own");
    let key = off.split_once("&key=").unwrap().1;
    for no in [format!("/api/chat/reach/off?who={}&key={key}", ada.id), format!("/api/chat/reach/off?who={}&key=AAAA", bob.id), "/api/chat/reach/off".into()] {
        assert_eq!(w.call(None, "POST", &no, json!({})).await.0, 404, "{no}");
    }
    // pressed in a browser that is signed in: the page sends no referrer, so its Origin is "null"
    let page = reqwest::Client::new().post(format!("{}{off}", w.base)).header("origin", "null").header("cookie", format!("chatform_session={}", bob.token)).send().await.unwrap();
    assert_eq!(page.status().as_u16(), 200);
    assert!(page.text().await.unwrap().contains("ChatForm won't email you"));
    assert!(!email(w.ok(&bob, "GET", "/api/chat/reach", Value::Null).await));
    w.settled().await;
    assert!(w.standing().is_empty(), "the one already scheduled is taken back");
    w.post(&ada, &c, "again").await;
    w.later(20 * MINUTE).await;
    assert!(w.standing().is_empty());
}

#[tokio::test]
async fn a_device_woken_by_try_it_can_say_so_and_one_woken_for_something_already_read_does_not() {
    let Some(w) = world().await else { return };
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    w.device(&bob, 1).await;
    let waiting = async |who: &Who| w.ok(who, "GET", "/api/chat/reach/waiting", Value::Null).await;
    assert_eq!(waiting(&bob).await, json!({ "notes": [], "trying": false }));
    assert_eq!(w.ok(&bob, "POST", "/api/chat/reach/devices/test", json!({})).await, json!({ "told": 1 }));
    assert_eq!(waiting(&bob).await, json!({ "notes": [], "trying": true }));
    assert_eq!(waiting(&ada).await["trying"], false, "nobody else's");
    sqlx::query("update reach_people set tried_at = tried_at - 61000").execute(&w.st.db).await.unwrap();
    assert_eq!(waiting(&bob).await["trying"], false, "for a minute");
}

#[tokio::test]
async fn someone_named_in_general_before_they_open_chatform_finds_it_unread_and_leaving_lasts() {
    let Some(w) = world().await else { return };
    let ada = w.sign_in("Ada").await;
    let mine = async |who: &Who| {
        let list = w.ok(who, "GET", "/api/chat", Value::Null).await;
        list["channels"].as_array().unwrap().iter().find(|c| c["name"] == "general").unwrap().clone()
    };
    let general = mine(&ada).await["id"].as_str().unwrap().to_string();
    // signed in, and never here yet; and one whose address may no longer sign in
    let dee = w.sign_in("Dee").await;
    auth::upsert_user(&w.st, "out@elsewhere.example", "Out").await.unwrap();
    w.post(&ada, &general, "before anyone named Dee").await;
    w.post(&ada, &general, "@dee can you look at the lip? @out too").await;
    let seated: Vec<String> = sqlx::query_scalar("select user_id from chat_members where channel_id = $1 and user_id <> $2").bind(&general).bind(&ada.id).fetch_all(&w.st.db).await.unwrap();
    assert_eq!(seated, [dee.id.clone()]);
    let seen = mine(&dee).await;
    assert_eq!((&seen["unread"], &seen["me"]["mentions"]), (&json!(1), &json!(1)));

    // left: neither being named nor opening ChatForm puts them back; joining does
    w.ok(&dee, "POST", &format!("/api/chat/channels/{general}/leave"), json!({})).await;
    w.post(&ada, &general, "@dee are you there?").await;
    assert_eq!(mine(&dee).await["me"], Value::Null);
    w.ok(&dee, "POST", &format!("/api/chat/channels/{general}/join"), json!({})).await;
    assert!(mine(&dee).await["me"].is_object());
}

#[tokio::test]
async fn a_link_to_a_reply_finds_its_thread_and_a_thread_is_read_by_itself() {
    let Some(w) = world().await else { return };
    let (ada, bob, cy) = (w.sign_in("Ada").await, w.sign_in("Bob").await, w.sign_in("Cy").await);
    let c = w.dm(&ada, &bob).await;
    let root = w.post(&ada, &c, "the lip").await;
    let reply = w.ok(&ada, "POST", &format!("/api/chat/channels/{c}/messages"), json!({ "text": "it chips", "root": root["id"], "request_id": "r1" })).await["message"].clone();
    w.post(&ada, &c, "something else").await;
    w.settled().await;
    let path = format!("/api/chat/channels/{c}/messages?seq={}", reply["seq"]);
    let got = w.ok(&bob, "GET", &path, Value::Null).await;
    assert_eq!((got["messages"].as_array().unwrap().len(), &got["messages"][0]["id"], &got["messages"][0]["root"]), (1, &reply["id"], &root["id"]));
    assert_eq!(w.call(Some(&cy), "GET", &path, Value::Null).await.0, 404, "only for who is in it");

    let waiting = async || sqlx::query_scalar::<_, i64>("select count(*) from reach_queue where read_at is null").fetch_one(&w.st.db).await.unwrap();
    assert_eq!(waiting().await, 3);
    let read = w.ok(&bob, "POST", &format!("/api/chat/channels/{c}/read"), json!({ "seq": reply["seq"], "root": root["id"] })).await;
    assert_eq!((read["me"]["readSeq"].as_i64(), waiting().await), (Some(0), 1), "what else is new in the channel stays new");
}

#[tokio::test]
async fn a_page_around_a_message_has_what_was_said_before_and_after() {
    let Some(w) = world().await else { return };
    let (ada, bob) = (w.sign_in("Ada").await, w.sign_in("Bob").await);
    let c = w.dm(&ada, &bob).await;
    for n in 1..=9 {
        w.post(&ada, &c, &format!("{n}")).await;
    }
    let page = |q: &str| format!("/api/chat/channels/{c}/messages?{q}");
    let seqs = |v: &Value| v["messages"].as_array().unwrap().iter().map(|m| m["seq"].as_i64().unwrap()).collect::<Vec<_>>();
    let mid = w.ok(&bob, "GET", &page("around=5&limit=4"), Value::Null).await;
    assert_eq!((seqs(&mid), &mid["before"], &mid["after"]), (vec![3, 4, 5, 6], &json!(true), &json!(true)));
    let all = w.ok(&bob, "GET", &page("around=5&limit=50"), Value::Null).await;
    assert_eq!((seqs(&all).len(), &all["before"], &all["after"]), (9, &json!(false), &json!(false)));
}
