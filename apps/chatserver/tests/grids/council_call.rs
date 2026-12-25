use super::*;
use yrs::types::ToJson;
const SAVE: &str = "/api/grids/company/huddle-history";

#[tokio::test]
async fn a_visiting_member_writes_only_in_the_meeting_and_must_still_exist_to_reply() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let (_, caps) = call("GET", &one, "/api/capabilities", &ada, None).await;
    assert_eq!(caps["gridHuddleCouncilSections"], true);
    let mut grid = place_cards(&one, &ada).await;
    let before = grid.doc.transact().state_vector();
    let sections = grid.doc.get_or_insert_map("sections");
    let source = json!({"id":"studio","name":"Studio","c0":2,"c1":2,"r0":0,"r1":0});
    sections.insert(
        &mut grid.doc.transact_mut(),
        "studio",
        Any::from_json(&source.to_string()).unwrap(),
    );
    let update = grid.doc.transact().encode_diff_v1(&before);
    grid.ws.send(sync(2, &update)).await.unwrap();
    grid.pump(450).await;
    let agents = "/api/boards/company/agents";
    let add = json!({"place":"studio","agent":"claude","alias":"Mira","request_id":"seat"});
    let (code, added) = call("POST", &two, agents, &ada, Some(add)).await;
    assert_eq!(code, 200, "{added}");
    let id = &added["seat"]["id"];
    let key = json!({"place":"studio", "seatId":id});
    let (mut host, _) = join(&one, &ada, ROOM, true).await;
    let invitation = json!({"t":"invite-council","board":"company","request_id":"invite","council":key});
    say(&mut host, invitation).await;
    assert_eq!(event(&mut host, "agents").await["agents"][0]["council"], key);
    assert_eq!(event(&mut host, "line").await["line"]["speaker"], "Mira");
    let ask = json!({"t":"line","text":"Mira, create a note."});
    let reply = |id: &Value| json!({"t":"council-answer","board":"company","council":key,
        "invitation":"invite","request_id":id,"text":"Tag both ends."});
    say(&mut host, ask.clone()).await;
    let line = event(&mut host, "line").await;
    say(&mut host, reply(&line["line"]["id"])).await;
    let answer = event(&mut host, "line").await;
    let note = answer["line"]["cardId"].as_str().unwrap();
    grid.pump(700).await;
    {
        let objects = grid.doc.get_or_insert_map("objects");
        let tx = grid.doc.transact();
        let target = json!(objects.get(&tx, ROOM).unwrap().to_json(&tx));
        assert_ne!(target["sectionId"], "studio");
        assert_eq!(json!(objects.get(&tx, note).unwrap().to_json(&tx))["sectionId"], target["sectionId"]);
    }
    // Ada is alone with Mira: a line needs no name to be answered, and without it writes nothing.
    for text in ["Can you hear me?", "Create a note about the tape."] {
        say(&mut host, json!({"t":"line","text":text})).await;
        let line = event(&mut host, "line").await;
        say(&mut host, reply(&line["line"]["id"])).await;
        let answer = event(&mut host, "line").await["line"].clone();
        assert_eq!(answer["replyTo"], line["line"]["id"], "{text}");
        assert!(answer["cardId"].is_null(), "{text}");
    }
    say(&mut host, ask).await;
    let next = event(&mut host, "line").await;
    let remove = json!({"place":"studio","agent":id,"confirm":true,"request_id":"remove"});
    assert_eq!(call("POST", &two, &format!("{agents}/remove"), &ada, Some(remove)).await.0, 200);
    say(&mut host, reply(&next["line"]["id"])).await;
    assert_eq!(chat_until(&mut host, 600, |v| v["t"] == "line").await, Err(false));
    grid.pump(500).await;
    let notes = grid.doc.get_or_insert_map("noteText");
    assert_eq!(notes.len(&grid.doc.transact()), 1);

    // A seat still present in an archived section must also be refused.
    let add = json!({"place":"studio","agent":"claude","alias":"Kit","request_id":"kit"});
    let (code, added) = call("POST", &two, agents, &ada, Some(add)).await;
    assert_eq!(code, 200, "{added}");
    let before = grid.doc.transact().state_vector();
    let mut archived = source;
    archived["archivedAt"] = json!(123);
    sections.insert(
        &mut grid.doc.transact_mut(),
        "studio",
        Any::from_json(&archived.to_string()).unwrap(),
    );
    let update = grid.doc.transact().encode_diff_v1(&before);
    grid.ws.send(sync(2, &update)).await.unwrap();
    grid.pump(450).await;
    let key = json!({"place":"studio", "seatId":added["seat"]["id"]});
    say(&mut host, json!({"t":"invite-council","board":"company","request_id":"archived","council":key})).await;
    assert_eq!(chat_until(&mut host, 600, |v| v["t"] == "agents").await, Err(false));
}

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
    // With two people in the call, a line that names nobody is not Rowan's to answer.
    say(&mut a, json!({"t":"line","text":"What should we check next?"})).await;
    let open = event(&mut b, "line").await["line"]["id"].clone();
    say(&mut a, json!({"t":"council-answer","board":"company","council":key,"invitation":"invite","request_id":open,"text":"The fixture."})).await;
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
        json!({"t":"line","text":"Rowan, write a report.","source":"speech"}),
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
    // Ada's line that named nobody is hers, so it is kept; Rowan's refused answer to it was never a line.
    assert!(first.to_string().contains("What should we check next?"));
    assert!(!first.to_string().contains("The fixture."));
    assert_eq!(first["lines"].as_array().unwrap().len(), 5);
}

#[tokio::test]
async fn host_checklists_and_tables_are_native_cells_across_instances() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let mut first = place_cards(&one, &ada).await;
    let epoch = epoch_of(&two, &kai, "company").await;
    let mut second = Client::open(&two, &kai, "company", Some(&epoch)).await;
    second.pump(500).await;
    let (code,added)=call("POST",&one,"/api/boards/company/agents",&ada,Some(json!({"request_id":"add","place":"*","agent":"claude","alias":"Rowan","role":"reviewer"}))).await;
    assert_eq!(code, 200, "{added}");
    let key = json!({"place":"*","seatId":added["seat"]["id"]});
    let (mut a, _) = join(&one, &ada, ROOM, true).await;
    let (mut b, _) = join(&two, &kai, ROOM, true).await;
    say(
        &mut a,
        json!({"t":"invite-council","board":"company","request_id":"invite","council":key}),
    )
    .await;
    assert_eq!(event(&mut b, "line").await["line"]["speaker"], "Rowan");
    let reply = |id: &Value, text: &str| json!({"t":"council-answer","board":"company","council":key,"invitation":"invite","request_id":id,"text":text});
    say(
        &mut b,
        json!({"t":"line","text":"Rowan, make a checklist."}),
    )
    .await;
    let guest = event(&mut b, "line").await;
    say(&mut a, reply(&guest["line"]["id"], "- [ ] Guest task")).await;
    assert!(event(&mut b, "line").await["line"]["cardId"].is_null());

    let mut ids = Vec::new();
    for (prompt, text) in [
        (
            "Rowan, make a checklist.",
            "- [ ] Label sample\n- [x] Prepare fixture",
        ),
        (
            "Hey Rowan, create a table.",
            "| Part | Reading |\n| :--- | ---: |\n| Test piece | =1+2 |",
        ),
    ] {
        say(&mut a, json!({"t":"line","text":prompt})).await;
        let id = event(&mut b, "line").await["line"]["id"].clone();
        let mut wrong = reply(&id, "Wrong board");
        wrong["board"] = json!("other");
        say(&mut a, wrong).await;
        say(&mut b, reply(&id, "Forged")).await;
        say(&mut a, reply(&id, text)).await;
        say(&mut a, reply(&id, "Duplicate")).await;
        let line = event(&mut b, "line").await["line"].clone();
        assert_eq!(line["replyTo"], id);
        assert_eq!(line["text"], text);
        ids.push(line["cardId"].as_str().unwrap().to_owned());
    }
    tokio::join!(first.pump(700), second.pump(700));
    for (grid, cell, change) in [
        (&mut first, "0,0", "TRUE"),
        (&mut second, "1,0", "Label both samples"),
    ] {
        let objects = grid.doc.get_or_insert_map("objects");
        let cells = grid.doc.get_or_insert_map("cells");
        let update = {
            let mut tx = grid.doc.transact_mut();
            let object = |id: &str| json!(objects.get(&tx, id).unwrap().to_json(&tx));
            assert_eq!(
                cells.len(&tx),
                2,
                "one table per directed, authorized request"
            );
            for id in &ids {
                assert!(id.starts_with("tbl_"));
                let table = object(id);
                assert_eq!(table["kind"], "table");
                assert_eq!(table["sectionId"], object(ROOM)["sectionId"]);
                assert_eq!(table["createdBy"], "Rowan");
                assert_eq!(table["float"], false);
                assert!(table["cell"].is_null());
                assert_eq!(table["cols"].as_f64(), Some(2.));
                assert_eq!(table["rows"].as_f64(), Some(2.));
            }
            assert_eq!(object(&ids[0])["colTypes"][0], "checkbox");
            assert_eq!(object(&ids[1])["headerRow"], true);
            assert_eq!(
                json!(cells.get(&tx, &ids[1]).unwrap().to_json(&tx)),
                json!({"0,0":"Part","1,0":"Reading","0,1":"Test piece","1,1":"'=1+2"})
            );
            let Some(Out::YMap(map)) = cells.get(&tx, &ids[0]) else {
                panic!("expected one shared, editable cell map")
            };
            assert_eq!(
                json!(map.to_json(&tx)),
                json!({"0,0":"FALSE","1,0":"Label sample","0,1":"TRUE","1,1":"Prepare fixture"})
            );
            map.insert(&mut tx, cell, change);
            tx.encode_update_v1()
        };
        grid.ws.send(sync(2, &update)).await.unwrap();
    }
    tokio::join!(first.pump(700), second.pump(700));
    for grid in [&first, &second] {
        let cells = grid.doc.get_or_insert_map("cells");
        let tx = grid.doc.transact();
        let check = json!(cells.get(&tx, &ids[0]).unwrap().to_json(&tx));
        assert_eq!(check["0,0"], "TRUE");
        assert_eq!(check["1,0"], "Label both samples");
    }
}
