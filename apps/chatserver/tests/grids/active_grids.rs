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
    let (_observer, _) = join(&two, &kai, ROOM, false).await;
    assert_eq!(active(&one, &ada).await, json!([]));
    let (mut sender, _) = join(&one, &ada, ROOM, true).await;
    let (_same_device_name, _) = join(&two, &ada, "pnl_other", true).await;
    say(&mut sender, json!({"t":"invite-helper","name":"Sage"})).await;
    event(&mut sender, "agents").await;
    assert_eq!(
        active(&two, &kai).await,
        json!([{"board":"company","name":"Form Industries","portal":ROOM,"huddles":2,"agents":1,"devices":2}])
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
    assert_eq!(active(&one, &outsider).await, json!([]));
    let visible = json!([{"board":"company","name":"Form Industries","portal":"live","huddles":1,"agents":0,"devices":1}]);
    assert_eq!(active(&one, &member).await, visible);
    assert_eq!(active(&one, &boss).await, visible);
    sqlx::query("update grid_boards set archived_at=$1 where id='company'").bind(now).execute(&pool).await.unwrap();
    assert_eq!(active(&one, &boss).await, json!([]));
}
