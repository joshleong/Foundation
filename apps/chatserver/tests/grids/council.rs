use super::*;
use yrs::types::ToJson;

const ADD: &str = "/api/boards/company/agents";
const ROLE: &str = "/api/boards/company/agents/role";
const REMOVE: &str = "/api/boards/company/agents/remove";

fn seats(client: &Client, place: &str) -> Value {
    let m = client.doc.get_or_insert_map("agents");
    let t = client.doc.transact();
    json!(m.get(&t, place).map(|v| v.to_json(&t)))
}

#[tokio::test]
async fn two_windows_share_seats_and_retry_without_repeating_changes() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let (_, caps) = call("GET", &one, "/api/capabilities", &ada, None).await;
    assert_eq!(caps["gridCouncil"], "roster");
    assert_eq!(caps["agents"], false);
    let (_, offered) = call("GET", &two, "/api/agents/available", &kai, None).await;
    let agents = offered["agents"].as_array().unwrap();
    assert_eq!(offered["t3"], "off");
    assert_eq!(agents.len(), 5);
    assert!(agents.iter().all(|a| a["ready"] == false && a["why"].is_string() && a["tools"] == false));

    let mut a = Client::open(&one, &ada, "company", Some("")).await;
    let mut k = Client::open(&two, &kai, "company", Some("")).await;
    tokio::join!(a.pump(500), k.pump(500));
    let add = json!({"place":"*", "agent":"claude", "alias":"Élan", "role":"lead", "request_id":"a",
        "by":kai.id, "byName":"Kai", "provider":"other", "tools":true, "key":"fake", "avatarKey":"spoofed"});
    let (first, replay) = tokio::join!(call("POST", &one, ADD, &ada, Some(add.clone())), call("POST", &two, ADD, &ada, Some(add.clone())));
    assert_eq!(first.0, 200, "{:?}", first.1);
    assert_eq!(first, replay);
    let seat = &first.1["seat"];
    assert_eq!(seat["by"], ada.id);
    assert_eq!(seat["byName"], "Ada");
    assert_eq!(seat["alias"], "Élan");
    assert_eq!(seat["key"], "claude");
    assert_eq!(seat["tools"], false);
    assert!(seat.get("avatarKey").is_none());
    assert_eq!(seat["provider"], "claude");
    tokio::join!(a.pump(900), k.pump(900));
    assert_eq!(seats(&a, "*").as_array().unwrap().len(), 1);
    assert_eq!(seats(&k, "*")[0]["id"], seat["id"]);

    let sections = a.doc.get_or_insert_map("sections");
    let place = sections.keys(&a.doc.transact()).next().unwrap().to_owned();
    let duplicate_name = json!({"place":place, "agent":"api:gemini", "alias":"élan", "request_id":"b"});
    assert_eq!(call("POST", &one, ADD, &ada, Some(duplicate_name)).await.0, 409);
    let other = json!({"place":place, "agent":"api:gemini", "request_id":"b"});
    assert_eq!(call("POST", &one, ADD, &ada, Some(other)).await.0, 200);
    a.set("agents", "*", "a forged council").await;
    tokio::join!(a.pump(900), k.pump(900));
    assert_eq!(seats(&k, &place)[0]["key"], "api:gemini");
    assert_eq!(seats(&a, "*")[0]["id"], seat["id"]);

    let role = json!({"place":"*", "seat":seat["id"], "role":"reviewer", "request_id":"role"});
    assert_eq!(call("POST", &two, ROLE, &kai, Some(role.clone())).await.0, 200);
    a.pump(900).await;
    assert_eq!(seats(&a, "*")[0]["role"], "reviewer");
    let mut remove = json!({"place":"*", "agent":seat["id"], "request_id":"r"});
    assert_eq!(call("POST", &two, REMOVE, &kai, Some(remove.clone())).await.0, 400);
    remove["confirm"] = json!(true);
    assert_eq!(call("POST", &two, REMOVE, &kai, Some(remove.clone())).await.0, 200);
    assert_eq!(call("POST", &one, REMOVE, &kai, Some(remove)).await.0, 200);
    assert_eq!(call("POST", &one, ROLE, &kai, Some(role)).await.0, 200);
    assert_eq!(call("POST", &two, ADD, &ada, Some(add)).await, first);
    tokio::join!(a.pump(900), k.pump(900));
    assert!(seats(&a, "*").is_null() && seats(&k, "*").is_null());
    assert_eq!(seats(&k, &place)[0]["key"], "api:gemini");
}

#[tokio::test]
async fn council_validates_the_grid_and_the_seat() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let body = json!({"place":"*", "agent":"claude", "request_id":"a"});
    assert_eq!(call("POST", &base, ADD, &ada, Some(json!({"place":"*", "agent":"claude"}))).await.0, 400);
    for (field, invalid, status) in [("agent", "unlisted", 404), ("role", "owner", 400), ("alias", "!@#", 400), ("place", "missing", 404)] {
        let mut bad = body.clone();
        bad[field] = json!(invalid);
        assert_eq!(call("POST", &base, ADD, &ada, Some(bad)).await.0, status);
    }
    let (_, first) = call("POST", &base, ADD, &ada, Some(body.clone())).await;
    let mut second = body.clone();
    second["agent"] = json!("api:kimi");
    assert_eq!(call("POST", &base, ADD, &ada, Some(second)).await.0, 409);
    for n in 2..=7 {
        let (status, r) = call("POST", &base, ADD, &ada, Some(json!({"place":"*", "agent":"claude", "request_id":format!("n{n}")}))).await;
        assert_eq!(status, if n == 7 { 409 } else { 200 });
        if n < 7 {
            assert_eq!(r["seat"]["alias"], format!("Claude {n}"));
        }
    }

    let viewer = json!({"userId":ada.id, "role":"viewer"});
    assert_eq!(call("POST", &base, "/api/boards/company/people", &boss, Some(viewer)).await.0, 200);
    let id = &first["seat"]["id"];
    let role = json!({"place":"*", "seat":id, "role":"lead", "request_id":"r"});
    let remove = json!({"place":"*", "agent":id, "confirm":true, "request_id":"d"});
    for (path, data) in [(ADD, body.clone()), (ROLE, role), (REMOVE, remove)] {
        assert_eq!(call("POST", &base, path, &ada, Some(data)).await.0, 403);
    }
    let (_, made) = call("POST", &base, "/api/boards", &boss, Some(json!({"name":"Private","request_id":"p"}))).await;
    let path = format!("/api/boards/{}", made["id"].as_str().unwrap());
    assert_eq!(call("POST", &base, &format!("{path}/members"), &boss, Some(json!({"restricted":true}))).await.0, 200);
    assert_eq!(call("POST", &base, &format!("{path}/agents"), &ada, Some(body)).await.0, 404);
}
