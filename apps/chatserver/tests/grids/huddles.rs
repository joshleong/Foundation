//! A Grid huddle uses the desktop's panel id and a one-use ticket. Instances share no memory.
use super::*;

const ROOM: &str = "pnl_video";
const DETAILS: &str = "/api/huddles/pnl_video?board=company";

/// An invitation is only an address. Even a page for a nonexistent room opens
/// without the server learning anything from a Grid or looking up a session.
#[tokio::test]
async fn a_huddle_link_opens_only_the_named_desktop_destination() {
    let pool = sqlx::PgPool::connect_lazy("postgres://127.0.0.1:1/unused").unwrap();
    let mut cfg = config("");
    for (origin, dev, available) in [
        ("https://foundation-chatserver.vercel.app", false, true),
        ("https://foundation-chatserver.vercel.app.example.test", false, false),
        ("http://localhost:4420", false, false),
        ("http://127.0.0.1:4420", true, true),
        ("http://localhost.example.test", true, false),
    ] {
        cfg.public_url = origin.into();
        cfg.dev_login = dev;
        let st = chatserver::state_with(cfg.clone(), pool.clone()).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, app(st)).await.unwrap() });
        let caps: Value = reqwest::get(format!("{base}/api/capabilities")).await.unwrap().json().await.unwrap();
        assert_eq!(caps["gridHuddleLinks"], available);
        let response = reqwest::get(format!("{base}/grid/huddle/test-Grid/pnl_room")).await.unwrap();
        assert_eq!(response.headers()["cache-control"], "no-store");
        assert_eq!(response.headers()["referrer-policy"], "no-referrer");
        assert!(response.headers()["content-security-policy"].to_str().unwrap().contains("frame-ancestors 'none'"));
        assert!(response.headers()["permissions-policy"].to_str().unwrap().contains("camera=()"));
        if available {
            assert_eq!(response.status(), 200);
            let html = response.text().await.unwrap();
            assert!(html.contains(r#"href="foundation://huddle/test-Grid/pnl_room""#));
            assert!(!html.contains("<script") && !html.contains("/api/"));
            for bad in ["a/b?ticket=x", "a%2Fb/c", "a/b%22", "a/b.c", "a/b/c", &format!("a/{}", "a".repeat(81))] {
                let response = reqwest::get(format!("{base}/grid/huddle/{bad}")).await.unwrap();
                assert_eq!(response.status(), 404);
                assert!(!response.text().await.unwrap().contains("foundation://"));
            }
        } else {
            assert_eq!(response.status(), 404);
        }
        task.abort();
    }
}

async fn place_cards(base: &str, who: &Who) -> Client {
    let epoch = epoch_of(base, who, "company").await;
    let mut grid = Client::open(base, who, "company", Some(&epoch)).await;
    grid.pump(500).await;
    let sections = grid.doc.get_or_insert_map("sections");
    let section = sections.keys(&grid.doc.transact()).next().unwrap().to_string();
    let before = grid.doc.transact().state_vector();
    {
        let objects = grid.doc.get_or_insert_map("objects");
        let mut tx = grid.doc.transact_mut();
        for id in [ROOM, "pnl_other", "pnl_private", "pnl_chat", "pnl_team", "pnl_notes", "pnl_transcript"] {
            let mut card = json!({
                "id": id, "kind": "panel", "panel": "huddle", "sectionId": section, "name": "Studio",
                "x": 0, "y": 0, "w": 480, "h": 360, "ports": [], "bornAt": 1, "float": false,
            });
            match id {
                "pnl_private" => card["meeting"] = json!({"private": true}),
                "pnl_team" => card["meeting"] = json!({"teamSection": true}),
                "pnl_chat" => card["home"] = json!("chat"),
                "pnl_notes" => card["panel"] = json!("notes"),
                "pnl_transcript" => card["transcriptOf"] = json!(ROOM),
                _ => {}
            }
            objects.insert(&mut tx, id, Any::from_json(&card.to_string()).unwrap());
        }
    }
    let update = grid.doc.transact().encode_diff_v1(&before);
    grid.ws.send(sync(2, &update)).await.unwrap();
    grid.pump(450).await;
    grid
}

async fn ticket(base: &str, who: &Who, id: &str) -> String {
    let (code, body) = call("POST", base, "/api/ws-ticket", who, Some(json!({ "path": format!("/huddle/company/{id}"), "client": "desktop" }))).await;
    assert_eq!(code, 200, "a ticket for the Grid huddle");
    body["ticket"].as_str().unwrap().to_string()
}

fn address(base: &str, id: &str, key: &str, send: bool) -> String {
    format!("{}/huddle/company/{id}?ticket={key}&send={}&sessionMedia=1", base.replace("http://", "ws://"), u8::from(send))
}

async fn join(base: &str, who: &Who, id: &str, send: bool) -> (Sock, Value) {
    let key = ticket(base, who, id).await;
    let (mut ws, _) = tokio_tungstenite::connect_async(address(base, id, &key, send)).await.expect("socket");
    let welcome = event(&mut ws, "welcome").await;
    assert!(welcome.get("leaseAfterMs").is_none(), "legacy seats have no renewal watchdog");
    (ws, welcome)
}

async fn event(ws: &mut Sock, kind: &str) -> Value {
    chat_until(ws, 3500, |msg| msg["t"] == kind).await.unwrap_or_else(|closed| panic!("waiting for {kind}, closed: {closed}"))
}

async fn say(ws: &mut Sock, message: Value) {
    ws.send(Message::Text(message.to_string().into())).await.unwrap();
}

#[tokio::test]
async fn huddle_between_instances() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let mut grid = place_cards(&one, &ada).await;
    let (mut a, first) = join(&one, &ada, ROOM, true).await;
    let (mut b, second) = join(&two, &kai, ROOM, true).await;
    let (mut other, isolated) = join(&two, &kai, "pnl_other", true).await;
    let (a_id, b_id) = (&first["you"], &second["you"]);
    assert_ne!(a_id, b_id);
    assert_eq!(second["peers"][0]["id"], *a_id);
    assert_eq!(event(&mut a, "peer-joined").await["id"], *b_id);
    assert_eq!(isolated["peers"], json!([]));

    // SDP easily exceeds Postgres's 8 KB notification limit, even before ICE candidates arrive.
    let offer = json!({"description":{"type":"offer","sdp":"v=0\r\n".repeat(3750)}});
    say(&mut a, json!({"t":"signal", "from":"fake", "to":b_id, "data":offer})).await;
    let signal = event(&mut b, "signal").await;
    assert_eq!(signal["from"], *a_id);
    assert_eq!(signal["data"].as_object(), offer.as_object());
    say(&mut b, json!({"t":"state","sending":true,"muted":true,"camOff":false})).await;
    let state = event(&mut a, "peer-state").await;
    assert_eq!(state["id"], *b_id);
    assert_eq!(state["muted"], true);
    say(&mut a, json!({"t":"portal", "id":b_id, "position":{"mode":"pin","x":11,"y":103}})).await;
    let pin = event(&mut b, "portal").await;
    assert_eq!(pin["id"], *a_id);
    assert_eq!(pin["position"]["mode"], "pin");
    say(&mut a, json!({"t":"line", "text":"hello", "source":"typed", "speaker":"Kai"})).await;
    let line = event(&mut b, "line").await;
    assert_eq!(line["line"]["speaker"], "Ada");
    assert_eq!(line["line"]["text"], "hello");
    let (code, meta) = call("GET", &two, DETAILS, &kai, None).await;
    assert_eq!(code, 200);
    assert_eq!(meta["huddle"]["state"]["people"].as_array().unwrap().len(), 2);
    assert_eq!(meta["sessions"][0]["lines"][0]["text"], "hello");
    grid.pump(500).await;
    let roster = grid.doc.get_or_insert_map("huddles");
    assert!(matches!(roster.get(&grid.doc.transact(), ROOM), Some(Out::Any(Any::Map(_)))), "Grid shows the live card");

    say(&mut a, json!({"t":"signal", "to":isolated["you"], "data": {"candidate":"wrong room"}})).await;
    assert_eq!(chat_until(&mut other, 450, |v| matches!(v["t"].as_str(), Some("signal" | "line" | "portal"))).await, Err(false));
    b.close(None).await.unwrap();
    assert_eq!(event(&mut a, "peer-left").await["id"], *b_id);
    a.close(None).await.unwrap();
    grid.pump(650).await;
    assert_eq!(call("GET", &two, DETAILS, &kai, None).await.1["sessions"], json!([]), "live transcript cleared when the room empties");
}

#[tokio::test]
async fn two_devices_one_account_and_signing_out_on_one() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let phone = sign_in(&two, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut a, first) = join(&two, &ada, ROOM, true).await;
    let (mut b, second) = join(&one, &phone, ROOM, true).await;
    assert_ne!(first["you"], second["you"]);
    assert_eq!(event(&mut a, "peer-joined").await["id"], second["you"]);
    assert_eq!(call("POST", &one, "/auth/logout", &ada, None).await.0, 200);
    assert_eq!(chat_until(&mut a, 3200, |_| false).await, Err(true));
    assert_eq!(event(&mut b, "peer-left").await["id"], first["you"]);
    say(&mut b, json!({"t":"line","text":"still here","source":"speech"})).await;
    assert_eq!(event(&mut b, "line").await["line"]["text"], "still here");
}

// All these sockets ask for the same device id. Only the same session can reclaim the seat.
fn device_address(base: &str, key: &str) -> String {
    let url = address(base, ROOM, key, true);
    format!("{url}&instance=335b3620-6cde-4470-8857-183e9bfea476")
}

async fn join_device(base: &str, who: &Who) -> (Sock, Value) {
    let url = device_address(base, &ticket(base, who, ROOM).await);
    let (mut ws, _) = tokio_tungstenite::connect_async(url).await.expect("device socket");
    let welcome = event(&mut ws, "welcome").await;
    assert_eq!(welcome["userId"], who.id);
    assert_eq!(welcome["leaseAfterMs"], 45_000, "each renewable socket negotiates the watchdog");
    (ws, welcome)
}

#[tokio::test]
async fn socket_rotation_and_transport_loss_preserve_the_call() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut old, first) = join_device(&one, &ada).await;
    let id = &first["you"];
    assert_eq!(first["resumed"], false);
    assert!(matches!(first["rotateAfterMs"].as_u64(), Some(1..300_000)));
    let (mut watcher, roster) = join(&two, &kai, ROOM, false).await;
    assert_eq!(roster["peers"][0]["userId"], ada.id);
    let position = json!({"mode":"pin","x":40,"y":65});
    say(&mut old, json!({"t":"portal","position":position})).await;
    say(&mut old, json!({"t":"line","text":"before rotation","source":"typed"})).await;
    event(&mut watcher, "line").await;

    // Rotate before the old socket dies. The watcher must not rebuild its WebRTC connection.
    let (next, rotated) = join_device(&two, &ada).await;
    assert_eq!(rotated["resumed"], true);
    assert_eq!(rotated["you"], *id);
    let closed = tokio::time::timeout(Duration::from_secs(3), async {
        loop {
            if let Message::Close(Some(frame)) = old.next().await.unwrap().unwrap() {
                return u16::from(frame.code);
            }
        }
    }).await.expect("old socket retired");
    assert_eq!(closed, 4411);

    // A dropped transport can reconnect during the grace period without losing the sole sender.
    drop(next);
    let roster_event = |v: &Value| matches!(v["t"].as_str(), Some("peer-left" | "peer-joined"));
    assert_eq!(chat_until(&mut watcher, 450, roster_event).await, Err(false));
    let (mut desktop, recovered) = join_device(&one, &ada).await;
    assert_eq!(recovered["resumed"], true);
    assert_eq!(recovered["you"], *id);
    say(&mut desktop, json!({"t":"line","text":"after recovery","source":"typed"})).await;
    let next_event = chat_until(&mut watcher, 3500, |v| roster_event(v) || v["t"] == "line").await.unwrap();
    assert_eq!(next_event["line"]["text"], "after recovery");
    let (_, meta) = call("GET", &two, DETAILS, &kai, None).await;
    assert_eq!(meta["sessions"][0]["lines"][0]["text"], "before rotation");
    assert_eq!(meta["sessions"][0]["lines"][1]["text"], "after recovery");

    // A fresh sign-in on the same account is a new peer, even if it reuses the public instance id.
    let phone = sign_in(&two, "ada@formindustries.co", "Ada").await;
    assert_eq!(phone.id, ada.id);
    let (mut mobile, second) = join_device(&two, &phone).await;
    assert_eq!(second["resumed"], false);
    assert_ne!(second["you"], *id);
    assert_eq!(event(&mut watcher, "peer-joined").await["id"], second["you"]);
    let pin = event(&mut mobile, "portal").await;
    assert_eq!(pin["id"], *id);
    assert_eq!(pin["position"], position);
    for (socket, peer) in [(&mut mobile, &second["you"]), (&mut desktop, id)] {
        say(socket, json!({"t":"leave"})).await;
        assert_eq!(event(&mut watcher, "peer-left").await["id"], *peer);
    }
    assert_eq!(call("GET", &one, DETAILS, &kai, None).await.1["sessions"], json!([]));
}

#[tokio::test]
async fn tickets_and_grid_permissions_apply_to_the_call() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let boss = sign_in(&one, "boss@formindustries.co", "Boss").await;
    let kai = sign_in(&one, "kai@formindustries.co", "Kai").await;
    let mut grid = place_cards(&one, &boss).await;
    let wrong = ticket(&one, &boss, ROOM).await;
    assert!(tokio_tungstenite::connect_async(address(&one, "pnl_other", &wrong, true)).await.is_err());
    let key = ticket(&one, &boss, ROOM).await;
    let url = address(&one, ROOM, &key, true);
    let (mut host, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
    event(&mut host, "welcome").await;
    assert!(tokio_tungstenite::connect_async(&url).await.is_err(), "no replay");
    assert_eq!(call("POST", &one, "/api/boards/company/people", &boss, Some(json!({"userId":kai.id, "role":"viewer"}))).await.0, 200);
    for id in [ROOM, "pnl_private", "pnl_chat", "pnl_team", "pnl_notes", "pnl_transcript", "pnl_missing"] {
        let who = if id == ROOM { &kai } else { &boss };
        let url = address(&one, id, &ticket(&one, who, id).await, true);
        if let Ok((mut denied, _)) = tokio_tungstenite::connect_async(url).await {
            assert_eq!(chat_until(&mut denied, 2200, |v| v["t"] == "welcome").await, Err(true), "unexpected access to {id}");
        }
    }
    let (mut watcher, _) = join(&one, &kai, ROOM, false).await;
    assert_eq!(event(&mut host, "peer-joined").await["sending"], false);
    say(&mut watcher, json!({"t":"line","source":"typed","text":"no write access"})).await;
    say(&mut watcher, json!({"t":"state","sending":true})).await;
    assert_eq!(chat_until(&mut host, 500, |v| v["t"] == "line" || (v["t"] == "peer-state" && v["sending"] == true)).await, Err(false));

    // Removing the card disconnects the call immediately, including passive subscribers.
    let before = grid.doc.transact().state_vector();
    let objects = grid.doc.get_or_insert_map("objects");
    objects.remove(&mut grid.doc.transact_mut(), ROOM);
    let update = grid.doc.transact().encode_diff_v1(&before);
    grid.ws.send(sync(2, &update)).await.unwrap();
    assert_eq!(chat_until(&mut host, 2800, |_| false).await, Err(true));
    assert_eq!(chat_until(&mut watcher, 2800, |_| false).await, Err(true));
    assert_eq!(call("GET", &one, DETAILS, &boss, None).await.0, 404);
}

#[path = "cold_start.rs"]
mod cold_start;
#[path = "active_grids.rs"]
mod active_grids;
#[path = "council_call.rs"]
mod council_call;
#[path = "helpers.rs"]
mod helpers;
