use super::*;

// Start the router separately from LISTEN, like a cold Vercel worker while its
// direct connection is opening. The pool and another instance already work.
async fn before_listen(db: &str) -> (String, chatserver::St) {
    let mut cfg = config(db);
    cfg.on_vercel = true;
    cfg.dev_login = false;
    let st = chatserver::state_with(cfg, chatserver::db::connect(db).await.unwrap()).unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let service = app(st.clone());
    tokio::spawn(async move { axum::serve(listener, service).await.unwrap() });
    (format!("http://{addr}"), st)
}

#[tokio::test]
async fn cold_instance_receives_the_very_first_offer_from_another_instance() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let (two, st) = before_listen(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&one, "kai@formindustries.co", "Kai").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut a, first) = join(&one, &ada, ROOM, true).await;
    let url = address(&two, ROOM, &ticket(&one, &kai, ROOM).await, true);
    let (mut b, _) = tokio_tungstenite::connect_async(url).await.unwrap();
    // Send immediately when the other desktop sees Kai. A lost offer is never replayed.
    let offer = tokio::spawn(async move {
        let id = event(&mut a, "peer-joined").await["id"].clone();
        say(&mut a, json!({"t":"signal","to":id,"data":{"description":{"type":"offer","sdp":"v=0"}}})).await;
        (a, id)
    });
    assert_eq!(chat_until(&mut b, 400, |v| v["t"] == "welcome").await, Err(false));
    chatserver::hub::start_listener(st);
    let welcome = event(&mut b, "welcome").await;
    let (mut a, id) = offer.await.unwrap();
    assert_eq!(welcome["you"], id);
    let signal = event(&mut b, "signal").await;
    assert_eq!(signal["data"]["description"]["sdp"], "v=0");
    assert_eq!(signal["from"], first["you"]);
    say(&mut b, json!({"t":"signal","to":first["you"],"data":{"candidate":"ice"}})).await;
    assert_eq!(event(&mut a, "signal").await["data"]["candidate"], "ice");
}

#[tokio::test]
async fn cold_instance_with_a_stalled_listener_does_not_take_over_the_working_socket() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let (two, _st) = before_listen(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut old, first) = join_device(&one, &ada).await;
    let (mut watcher, _) = join(&one, &ada, ROOM, false).await;
    let url = device_address(&two, &ticket(&one, &ada, ROOM).await);
    let (mut cold, _) = tokio_tungstenite::connect_async(url).await.unwrap();
    let frame = tokio::time::timeout(Duration::from_secs(5), cold.next()).await.expect("retry before the client drops media");
    let Some(Ok(Message::Close(Some(frame)))) = frame else { panic!("unexpected welcome without a listener") };
    assert_eq!(u16::from(frame.code), 1013);
    say(&mut old, json!({"t":"line", "text":"still here", "source":"typed"})).await;
    let line = event(&mut watcher, "line").await;
    assert_eq!(line["line"]["text"], "still here");
    assert_eq!(line["line"]["peerId"], first["you"]);
}

#[tokio::test]
async fn cold_instance_ignores_a_handoff_the_client_cancelled_while_waiting() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let (two, st) = before_listen(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut old, first) = join_device(&one, &ada).await;
    let url = device_address(&two, &ticket(&one, &ada, ROOM).await);
    let (mut cold, _) = tokio_tungstenite::connect_async(url).await.unwrap();
    cold.close(None).await.unwrap();
    assert_eq!(chat_until(&mut cold, 1000, |_| true).await, Err(true));
    chatserver::hub::start_listener(st);
    let (mut watcher, welcome) = join(&two, &ada, ROOM, false).await;
    assert_eq!(welcome["peers"][0]["id"], first["you"]);
    say(&mut old, json!({"t":"line","source":"typed","text":"original seat"})).await;
    assert_eq!(event(&mut watcher, "line").await["line"]["text"], "original seat");
}

#[tokio::test]
async fn cold_instance_rechecks_the_session_before_welcoming_a_waiting_peer() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let (two, st) = before_listen(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &ada).await;
    let url = address(&two, ROOM, &ticket(&one, &ada, ROOM).await, true);
    let (mut cold, _) = tokio_tungstenite::connect_async(url).await.unwrap();
    assert_eq!(chat_until(&mut cold, 150, |_| true).await, Err(false));
    assert_eq!(call("POST", &one, "/auth/logout", &ada, Some(json!({}))).await.0, 200);
    chatserver::hub::start_listener(st);
    let frame = tokio::time::timeout(Duration::from_secs(4), cold.next()).await.unwrap();
    let Some(Ok(Message::Close(Some(frame)))) = frame else { panic!("signed-out session joined the room") };
    assert_eq!(u16::from(frame.code), 4403);
}
