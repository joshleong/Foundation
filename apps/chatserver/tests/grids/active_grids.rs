//! Today must never turn the server's huddle roster into a public directory.
use super::*;

async fn active(base: &str, who: &Who) -> Value {
    let (status, body) = call("GET", base, "/api/grids/active", who, None).await;
    assert_eq!(status, 200);
    body["grids"].clone()
}

#[tokio::test]
async fn today_counts_live_senders_and_agent_seats_across_instances_without_names_or_notes() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut observer, _) = join(&two, &kai, ROOM, false).await;
    assert_eq!(active(&one, &ada).await, json!([]));
    let (mut sender, host) = join(&one, &ada, ROOM, true).await;
    let (_same_device_name, _) = join(&two, &ada, "pnl_other", true).await;
    say(&mut sender, json!({"t":"line","text":"A private draft","source":"typed"})).await;
    let note = event(&mut observer, "line").await["line"].clone();
    say(&mut sender, json!({"t":"invite-helper","name":"Sage"})).await;
    event(&mut sender, "agents").await;
    assert_eq!(
        active(&two, &kai).await,
        json!([{"board":"company","name":"Form Industries","portal":ROOM,"huddles":2,"agents":1,"devices":2}])
    );
    let path = "/api/grids/company/huddle-history";
    let save = json!({"request_id":"save","peer":host["you"],"portal":ROOM,"last":note["id"]});
    let (code, kept) = call("POST", &one, path, &ada, Some(save)).await;
    assert_eq!(code, 200, "{kept}");
    let history = call("GET", &two, path, &kai, None).await.1;
    assert_eq!(history["sessions"][0]["id"], kept["id"]);
    let after = active(&two, &kai).await;
    let saved = after[0]["review"]["savedAt"].as_i64().unwrap();
    assert!(saved >= note["at"].as_i64().unwrap());
    assert_eq!(
        after,
        json!([{"board":"company","name":"Form Industries","portal":ROOM,"huddles":2,"agents":1,"devices":2,
            "review":{"id":kept["id"],"at":note["at"],"savedAt":saved,"replies":0,"cards":0}}])
    );
    assert_eq!(reqwest::get(format!("{one}/api/grids/active")).await.unwrap().status(), 401);
}

#[tokio::test]
async fn today_excludes_restricted_archived_expired_and_replaced_grids() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let member = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let outsider = sign_in(&one, "kai@formindustries.co", "Kai").await;
    let boss = sign_in(&one, "boss@formindustries.co", "Boss").await;
    let epoch = epoch_of(&one, &member, "company").await;
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    sqlx::query("update grid_boards set restricted=true where id='company'").execute(&pool).await.unwrap();
    sqlx::query("insert into grid_members(board_id,email,added_at) values ('company','ada@formindustries.co',0)").execute(&pool).await.unwrap();
    let now = chatserver::util::now_ms();
    for (portal, when, generation) in [("live", now, epoch.as_str()), ("old", now - 120000, epoch.as_str()), ("replaced", now, "earlier")] {
        sqlx::query("insert into grid_huddles(board_id, epoch, portal, peers, session_id, started_at) values ('company',$1,$2,$3,'session',$4)")
            .bind(generation)
            .bind(portal)
            .bind(json!([{"wire":{"sending":true},"seen":when}]))
            .bind(when)
            .execute(&pool).await.unwrap();
    }
    let review = json!({"id":"recap_one","huddle_id":"live","board_id":"company",
        "lines":[{"source":"agent","at":7,"text":"Saved reply"}]});
    sqlx::query("insert into grid_huddle_history(board_id,epoch,session_id,saved_by,review,saved_at,requests)
                 values ('company',$1,'session',$2,$3,10,'{}')")
        .bind(&epoch).bind(&member.id).bind(review).execute(&pool).await.unwrap();
    assert_eq!(active(&one, &outsider).await, json!([]));
    let visible = json!([{"board":"company","name":"Form Industries","portal":"live","huddles":1,"agents":0,"devices":1,
        "review":{"id":"recap_one","at":7,"savedAt":10,"replies":1,"cards":0}}]);
    assert_eq!(active(&one, &member).await, visible);
    assert_eq!(active(&one, &boss).await, visible);
    sqlx::query("update grid_huddles set session_id='again' where portal='live'").execute(&pool).await.unwrap();
    let earlier = active(&one, &member).await;
    assert_eq!(earlier[0]["previousReview"], visible[0]["review"]);
    assert!(earlier[0].get("review").is_none());
    assert_eq!(active(&one, &outsider).await, json!([]));
    sqlx::query("delete from grid_members where board_id='company'").execute(&pool).await.unwrap();
    assert_eq!(active(&one, &member).await, json!([]));
    sqlx::query("update grid_boards set archived_at=$1 where id='company'").bind(now).execute(&pool).await.unwrap();
    assert_eq!(active(&one, &boss).await, json!([]));
}

#[tokio::test]
async fn today_links_only_the_latest_replayable_save_of_the_featured_call() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let member = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&one, &member, "company").await;
    let pool = sqlx::PgPool::connect(&db).await.unwrap();
    let now = chatserver::util::now_ms();
    sqlx::query("insert into grid_huddles(board_id,epoch,portal,peers,session_id,started_at,helpers)
                 values ('company',$1,'live',$2,'current',1,'[{}]'), ('company',$1,'other',$2,'second',2,'[]')")
        .bind(&epoch).bind(json!([{"wire":{"sending":true},"seen":now}])).execute(&pool).await.unwrap();

    let lines = json!([
        {"at":1,"source":"agent","cardId":"private_one"},
        {"at":2,"source":"agent","cardId":"private_one"},
        {"at":3,"source":"agent","cardId":null},
        {"at":4,"source":"speech","speaker":"Ada","text":"The question","cardId":"ignore"},
        {"at":5,"source":"agent","speaker":"Sage","text":"The answer","cardId":"private_two"}
    ]);
    for (when, generation, session, portal, notes) in [
        (10_i64, epoch.as_str(), "current", "live", json!([{"at":1,"source":"typed"}])),
        (20, epoch.as_str(), "current", "live", lines.clone()),
        (21, epoch.as_str(), "current", "live", json!([])),
        (22, epoch.as_str(), "current", "other", lines.clone()),
        (23, epoch.as_str(), "second", "other", lines.clone()),
        (24, "replaced", "current", "live", lines),
    ] {
        let review = json!({"id":format!("recap_{when}"),"huddle_id":portal,"board_id":"company","lines":notes});
        sqlx::query("insert into grid_huddle_history(board_id,epoch,session_id,saved_by,review,saved_at,requests)
                     values ('company',$1,$2,$3,$4,$5,'{}')")
            .bind(generation).bind(session).bind(format!("user_{when}")).bind(review).bind(when)
            .execute(&pool).await.unwrap();
    }
    let mut expected = json!([{"board":"company","name":"Form Industries","portal":"live","huddles":2,"agents":1,"devices":2,
        "review":{"id":"recap_20","at":4,"savedAt":20,"replies":4,"cards":2}}]);
    assert_eq!(active(&one, &member).await, expected);
    sqlx::query("update grid_huddles set session_id='restarted' where portal='live'").execute(&pool).await.unwrap();
    let restarted = active(&one, &member).await;
    assert!(restarted[0].get("review").is_none());
    assert_eq!(restarted[0]["previousReview"], expected[0]["review"]);

    // A current save wins even if the clock on the earlier writer was ahead.
    sqlx::query("update grid_huddle_history set session_id='earlier',saved_at=25 where saved_by='user_10'")
        .execute(&pool).await.unwrap();
    sqlx::query("update grid_huddles set session_id='current' where portal='live'").execute(&pool).await.unwrap();
    assert_eq!(active(&one, &member).await, expected);

    // Two people saved at the same millisecond. Today and history break the tie
    // by saver within the call, including when only one fits in slot 30.
    sqlx::query("update grid_huddle_history set session_id='current',saved_at=20 where saved_by='user_10'")
        .execute(&pool).await.unwrap();
    expected[0]["review"] = json!({"id":"recap_10","at":1,"savedAt":20,"replies":0,"cards":0});
    assert_eq!(active(&one, &member).await, expected);
    sqlx::query("insert into grid_huddle_history(board_id,epoch,session_id,saved_by,review,saved_at,requests)
                 select 'company',$1,'old_' || n,'user',jsonb_build_object('id','other_' || n),n,'{}'
                 from generate_series(30,55) n")
        .bind(&epoch).execute(&pool).await.unwrap();
    assert_eq!(active(&one, &member).await, expected);
    let path = "/api/grids/company/huddle-history";
    let page = call("GET", &one, path, &member, None).await.1;
    assert_eq!(page["sessions"][29]["id"], "recap_10");
    assert_eq!(page["sessions"].as_array().unwrap().len(), 30);

    // A different session wins the same timestamp tie and displaces this call.
    sqlx::query("update grid_huddle_history set session_id='another_call' where board_id='company' and saved_by='user_20'")
        .execute(&pool).await.unwrap();
    assert_eq!(call("GET", &one, path, &member, None).await.1["sessions"][29]["id"], "recap_20");
    expected[0].as_object_mut().unwrap().remove("review");
    expected[0]["previousReview"] = json!({"id":"recap_20","at":4,"savedAt":20,"replies":4,"cards":2});
    assert_eq!(active(&one, &member).await, expected);

    // At slot 31 even the earlier call can no longer be opened from history.
    sqlx::query("insert into grid_huddle_history(board_id,epoch,session_id,saved_by,review,saved_at,requests)
                 values ('company',$1,'new','user','{}',56,'{}')")
        .bind(&epoch).execute(&pool).await.unwrap();
    expected[0].as_object_mut().unwrap().remove("previousReview");
    assert_eq!(active(&one, &member).await, expected);
}

const RESTORE: &str = "/api/grids/company/restore-review";

async fn review_host(base: &str, who: &Who) -> (Sock, Value) {
    let url = address(base, ROOM, &ticket(base, who, ROOM).await, true);
    let url = format!("{url}&review=1&instance=335b3620-6cde-4470-8857-183e9bfea476");
    let (mut ws, _) = tokio_tungstenite::connect_async(url).await.expect("review host");
    let welcome = event(&mut ws, "welcome").await;
    assert!(welcome["you"].is_string() && welcome["rotateAfterMs"].is_number());
    (ws, welcome)
}

#[tokio::test]
async fn restore_review_on_renewal_keeps_the_session_and_only_adds_missing_seats() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let host = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let desktop = sign_in(&two, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &host).await;
    let mut invites = Vec::new();
    for name in ["Rowan", "Lee", "Mira"] {
        let add = json!({"place":"*", "agent":"claude", "role":"reviewer", "alias":name, "request_id":name});
        let (code, added) = call("POST", &one, "/api/boards/company/agents", &host, Some(add)).await;
        assert_eq!(code, 200, "{added}");
        invites.push(json!({"t":"invite-council", "board":"company", "request_id":format!("invite-{name}"),
            "council":{"place":"*", "seatId":added["seat"]["id"]}}));
    }
    let (mut original, first) = review_host(&one, &host).await;
    for invite in &invites[..2] {
        say(&mut original, invite.clone()).await;
        event(&mut original, "line").await;
        assert!(active(&two, &desktop).await[0]["restore"]["id"].is_string());
    }
    let before = call("GET", &one, DETAILS, &host, None).await.1;
    let session = &before["sessions"][0];
    assert!(session["id"].is_string());
    assert_eq!(session["lines"].as_array().unwrap().len(), 2);

    // A retry from another instance cannot schedule a second rotation.
    let id = active(&two, &desktop).await[0]["restore"]["id"].clone();
    let body = json!({"portal":ROOM, "request_id":id});
    let (a, b) = tokio::join!(
        call("POST", &one, RESTORE, &desktop, Some(body.clone())),
        call("POST", &two, RESTORE, &desktop, Some(body.clone()))
    );
    assert_eq!(a, (200, json!({"pending":true})));
    assert_eq!(b, a);
    assert_eq!(active(&one, &desktop).await[0]["restore"], json!({"id":id, "pending":true}));
    assert_eq!(call("GET", &two, DETAILS, &desktop, None).await.1, before);

    let (mut next, fresh) = review_host(&two, &host).await;
    assert_ne!(fresh["you"], first["you"]);
    assert_eq!(fresh["resumed"], false);
    assert_eq!(chat_until(&mut original, 3500, |_| false).await, Err(true));
    let retained = event(&mut next, "agents").await;
    for (i, invite) in invites[..2].iter().enumerate() {
        let seat = &retained["agents"][i];
        assert_eq!(seat["hostPeer"], fresh["you"]);
        assert_eq!(seat["invitation"], invite["request_id"]);
        assert_eq!(seat["council"], invite["council"]);
    }
    let offered = active(&one, &desktop).await;
    assert_ne!(offered[0]["restore"]["id"].as_str().unwrap(), id.as_str().unwrap());
    assert_eq!(call("POST", &one, RESTORE, &desktop, Some(body)).await.0, 409);

    // Older hosts resend the original invitation IDs only after a fresh welcome.
    for invite in invites {
        say(&mut next, invite).await;
    }
    assert_eq!(event(&mut next, "agents").await["agents"].as_array().unwrap().len(), 3);
    let third = event(&mut next, "line").await;
    assert_eq!(third["line"]["speaker"], "Mira");
    assert!(active(&two, &desktop).await[0].get("restore").is_none());
    let (_socket, normal) = review_host(&one, &host).await;
    assert_eq!(normal["you"], fresh["you"]);
    assert_eq!(normal["resumed"], true);
    let after = call("GET", &two, DETAILS, &desktop, None).await.1;
    assert_eq!(after["sessions"][0]["id"], session["id"]);
    assert_eq!(after["sessions"][0]["lines"], json!([session["lines"][0], session["lines"][1], third["line"]]));
}

#[tokio::test]
async fn restore_review_requires_the_owner_and_a_quiet_room_until_renewal() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let host = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let boss = sign_in(&one, "boss@formindustries.co", "Boss").await;
    let kai = sign_in(&one, "kai@formindustries.co", "Kai").await;
    let _grid = place_cards(&one, &host).await;
    let (mut original, first) = review_host(&one, &host).await;
    let today = active(&one, &host).await;
    let id = today[0]["restore"]["id"].as_str().unwrap();
    assert_ne!(id, first["you"].as_str().unwrap());
    let request = |portal: &str| Some(json!({"portal":portal, "request_id":id}));
    for other in [&boss, &kai] {
        assert!(active(&one, other).await[0].get("restore").is_none());
        assert_eq!(call("POST", &one, RESTORE, other, request(ROOM)).await.0, 409);
    }
    let role = json!({"userId":kai.id, "role":"viewer"});
    assert_eq!(call("POST", &one, "/api/boards/company/people", &boss, Some(role)).await.0, 200);
    assert!(active(&one, &kai).await[0].get("restore").is_none());
    assert_eq!(call("POST", &one, RESTORE, &kai, request(ROOM)).await.0, 403);
    assert_eq!(call("POST", &one, RESTORE, &host, request("pnl_other")).await.0, 409);
    assert_eq!(active(&one, &host).await, today);

    assert_eq!(call("POST", &one, RESTORE, &host, request(ROOM)).await.0, 200);
    let (mut guest, _) = join(&one, &boss, ROOM, true).await;
    event(&mut original, "peer-joined").await;
    assert!(active(&one, &host).await[0].get("restore").is_none());
    assert_eq!(call("POST", &one, RESTORE, &host, request(ROOM)).await.0, 409);
    say(&mut guest, json!({"t":"leave"})).await;
    event(&mut original, "peer-left").await;
    assert!(active(&one, &host).await[0].get("restore").is_none());
    assert_eq!(call("POST", &one, RESTORE, &host, request(ROOM)).await.0, 409, "a retry cannot undo cancellation");
    let (_next, normal) = review_host(&one, &host).await;
    assert_eq!(normal["you"], first["you"]);
    assert_eq!(normal["resumed"], true);
}

#[tokio::test]
async fn restore_review_rechecks_the_transcript_at_renewal() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let host = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &host).await;
    let (mut original, first) = review_host(&one, &host).await;
    let id = active(&one, &host).await[0]["restore"]["id"].clone();
    let body = json!({"portal":ROOM, "request_id":id});
    assert_eq!(call("POST", &one, RESTORE, &host, Some(body.clone())).await.0, 200);
    say(&mut original, json!({"t":"line", "text":"Check the mount"})).await;
    let note = event(&mut original, "line").await;
    assert!(active(&one, &host).await[0].get("restore").is_none());
    assert_eq!(call("POST", &one, RESTORE, &host, Some(body)).await.0, 409);
    let (_next, normal) = review_host(&one, &host).await;
    assert_eq!(normal["you"], first["you"]);
    assert_eq!(normal["resumed"], true);
    let details = call("GET", &one, DETAILS, &host, None).await.1;
    assert_eq!(details["sessions"][0]["lines"], json!([note["line"]]));
}

#[tokio::test]
async fn restore_review_is_retired_by_stop_before_the_next_handoff() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let host = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let _grid = place_cards(&one, &host).await;
    // A passive window can precede the review peer in the roster.
    let (mut watcher, _) = join(&one, &host, ROOM, false).await;
    let (mut original, first) = review_host(&one, &host).await;
    let id = active(&one, &host).await[0]["restore"]["id"].clone();
    let body = json!({"portal":ROOM, "request_id":id});
    assert_eq!(call("POST", &one, RESTORE, &host, Some(body.clone())).await.0, 200);
    assert_eq!(active(&one, &host).await[0]["restore"]["pending"], true);
    say(&mut original, json!({"t":"agent-stop"})).await;
    event(&mut watcher, "agent-hush").await;
    assert!(active(&one, &host).await[0].get("restore").is_none());
    assert_eq!(call("POST", &one, RESTORE, &host, Some(body)).await.0, 409);
    let (_next, normal) = review_host(&one, &host).await;
    assert_eq!(normal["you"], first["you"]);
    assert_eq!(normal["resumed"], true);
}
