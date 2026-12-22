use super::*;

fn frame(bytes: &mut &[u8]) -> Vec<u8> {
    let len = u32::from_le_bytes(bytes[..4].try_into().unwrap()) as usize;
    let out = bytes[4..4 + len].to_vec();
    *bytes = &bytes[4 + len..];
    out
}

#[tokio::test]
async fn a_live_edit_has_one_scrub_point_including_the_servers_repairs() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let ada = sign_in(&base, "ada@formindustries.co", "Ada").await;
    let epoch = epoch_of(&base, &ada, "company").await;
    let (_, first) = call("GET", &base, "/api/boards/company/timeline", &ada, None).await;
    let start = first["start"].as_i64().unwrap();
    assert_eq!(
        fetch_at(&base, &ada, &format!("/api/boards/company/history?from={start}&to={start}")).await,
        200
    );
    let mut a = Client::open(&base, &ada, "company", Some(&epoch)).await;
    a.pump(300).await;
    let before = a.doc.transact().state_vector();
    let objects = a.doc.get_or_insert_map("objects");
    let meta = a.doc.get_or_insert_map("meta");
    {
        let mut txn = a.doc.transact_mut();
        objects.insert(&mut txn, "a", Any::from_json(r#"{"sectionId":"one","name":"Lens"}"#).unwrap());
        objects.insert(&mut txn, "b", Any::from_json(r#"{"sectionId":"two","name":"Motor"}"#).unwrap());
        meta.insert(&mut txn, "epoch", "forged");
    }
    let update = a.doc.transact().encode_diff_v1(&before);
    for _ in 0..2 {
        a.ws.send(sync(2, &update)).await.unwrap();
    }
    a.pump(500).await;
    let (_, history) = call("GET", &base, "/api/boards/company/timeline?section=one", &ada, None).await;
    assert_eq!(history["events"].as_array().unwrap().len(), 1);
    assert_eq!(history["events"][0]["object"], "a");
    assert_eq!(history["events"][0]["actor"]["id"], ada.id);
    let response = reqwest::Client::new()
        .get(format!("{base}/api/boards/company/history?from={start}"))
        .bearer_auth(&ada.token)
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    assert_eq!(response.headers()["cache-control"], "private, no-store");
    let blob = response.bytes().await.unwrap();
    let mut parts = blob.strip_prefix(b"FRT1").unwrap();
    let header: Value = serde_json::from_slice(&frame(&mut parts)).unwrap();
    assert_eq!(header["updates"], 1);
    let doc = Doc::new();
    let objects = doc.get_or_insert_map("objects");
    let meta = doc.get_or_insert_map("meta");
    doc.transact_mut()
        .apply_update(Update::decode_v1(&frame(&mut parts)).unwrap())
        .unwrap();
    assert!(!objects.contains_key(&doc.transact(), "a"));
    parts = &parts[12..]; // frame count and first timestamp
    doc.transact_mut()
        .apply_update(Update::decode_v1(&frame(&mut parts)).unwrap())
        .unwrap();
    let txn = doc.transact();
    assert!(objects.contains_key(&txn, "a") && objects.contains_key(&txn, "b"));
    assert_eq!(meta.get(&txn, "epoch").unwrap().to_string(&txn), epoch);
}

#[tokio::test]
async fn same_clocks_do_not_make_an_unrelated_history_safe_to_import() {
    let Some(db) = fresh_db().await else { return };
    let base = instance(&db).await;
    let boss = sign_in(&base, "boss@formindustries.co", "Boss").await;
    let encode = |name: &str| {
        let doc = Doc::with_client_id(777);
        let meta = doc.get_or_insert_map("meta");
        let sections = doc.get_or_insert_map("sections");
        meta.insert(&mut doc.transact_mut(), "epoch", "ep-test");
        sections.insert(&mut doc.transact_mut(), "s", name);
        let bytes = doc.transact().encode_state_as_update_v1(&StateVector::default());
        base64::engine::general_purpose::STANDARD.encode(bytes)
    };
    let mut body = json!({"id":"history","name":"Import","request_id":"test-import","update":encode("Public"),
        "media":[],"history":{"at":100,"base":encode("Other"),"updates":[]}});
    assert_eq!(call("POST", &base, "/api/boards/import", &boss, Some(body.clone())).await.0, 400);
    assert_eq!(fetch_at(&base, &boss, "/api/boards/history/history").await, 404);
    body["history"]["base"] = body["update"].clone();
    assert_eq!(call("POST", &base, "/api/boards/import", &boss, Some(body)).await.0, 200);
}
