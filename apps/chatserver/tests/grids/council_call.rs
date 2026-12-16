use super::*;
use yrs::types::ToJson;
const SAVE: &str = "/api/grids/company/huddle-history";

#[tokio::test]
async fn a_posted_seat_takes_one_named_turn_writes_one_note_and_keeps_only_the_savers_lines() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let mut grid = place_cards(&one, &ada).await;
    let (code,added)=call("POST",&one,"/api/boards/company/agents",&ada,Some(json!({"request_id":"add","place":"*","agent":"claude","alias":"Rowan","role":"reviewer"}))).await;
    assert_eq!(code, 200, "{added}");
    let key = json!({"place":"*","seatId":added["seat"]["id"]});
    let (mut a, host) = join(&one, &ada, ROOM, true).await;
    let (mut b, _) = join(&two, &kai, ROOM, true).await;
    say(
        &mut a,
        json!({"t":"invite-council","board":"other","request_id":"fake","council":key}),
    )
    .await;
    say(&mut a,json!({"t":"invite-council","board":"company","request_id":"invite","council":key,"name":"Forged"})).await;
    let member = event(&mut b, "agents").await["agents"][0].clone();
    assert_eq!(member["invitation"], "invite");
    assert_eq!(member["name"], "Rowan");
    assert_eq!(member["hostPeer"], host["you"]);
    assert_eq!(event(&mut b, "line").await["line"]["speaker"], "Rowan");
    say(
        &mut b,
        json!({"t":"line","text":"Rowan, add a note from Kai."}),
    )
    .await;
    let msg = event(&mut b, "line").await;
    let reply = |id: &Value| json!({"t":"council-answer","board":"company","council":key,"invitation":"invite","request_id":id,"text":"Check the fixture twice."});
    say(&mut a, reply(&msg["line"]["id"])).await;
    assert!(
        event(&mut b, "line").await["line"]["cardId"].is_null(),
        "only the inviter can create cards"
    );
    say(
        &mut a,
        json!({"t":"line","text":"Rowan, add a checklist.","source":"speech"}),
    )
    .await;
    let spoken = event(&mut b, "line").await["line"].clone();
    assert_eq!(spoken["peerId"], host["you"]);
    let answer = reply(&spoken["id"]);
    say(&mut b, answer.clone()).await;
    say(&mut a, answer.clone()).await;
    say(&mut a, answer).await;
    let result = event(&mut b, "line").await["line"].clone();
    let card = result["cardId"].as_str().expect("created a note");
    grid.pump(700).await;
    let objs = grid.doc.get_or_insert_map("objects");
    let notes = grid.doc.get_or_insert_map("noteText");
    {
        let tx = grid.doc.transact();
        assert_eq!(notes.len(&tx), 1);
        assert_eq!(
            json!(notes.get(&tx, card).unwrap().to_json(&tx)),
            "Check the fixture twice."
        );
        assert_eq!(
            json!(objs.get(&tx, card).unwrap().to_json(&tx))["sectionId"],
            json!(objs.get(&tx, ROOM).unwrap().to_json(&tx))["sectionId"]
        );
    }
    let payload = json!({"request_id":"save","peer":host["you"],"portal":ROOM,"last":result["id"]});
    assert_eq!(
        call("POST", &two, SAVE, &kai, Some(payload.clone()))
            .await
            .0,
        403
    );
    let (status, kept) = call("POST", &one, SAVE, &ada, Some(payload.clone())).await;
    assert_eq!(status, 200, "{kept}");
    say(&mut a, json!({"t":"leave"})).await;
    let _ = event(&mut b, "peer-left").await;
    assert_eq!(event(&mut b, "agents").await["agents"], json!([]));
    say(&mut b, json!({"t":"leave"})).await;
    assert_eq!(call("POST", &one, SAVE, &ada, Some(payload)).await.1, kept);
    let history = call("GET", &two, SAVE, &kai, None).await.1;
    assert_eq!(history["sessions"].as_array().unwrap().len(), 1);
    let first = &history["sessions"][0];
    assert_eq!(first["id"], kept["id"]);
    assert!(!first.to_string().contains("from Kai"));
    assert!(!first.to_string().contains("peerId"));
    assert_eq!(first["lines"].as_array().unwrap().len(), 4);
}
