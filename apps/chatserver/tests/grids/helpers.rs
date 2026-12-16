//! Shared huddle helpers use the same authenticated sockets, live transcript and room boundaries.
use super::*;

async fn seats(ws: &mut Sock, count: usize) -> Vec<Value> {
    let message = chat_until(ws, 3500, |v| {
        v["t"] == "agents" && v["agents"].as_array().is_some_and(|a| a.len() == count)
    })
    .await
    .unwrap_or_else(|closed| panic!("waiting for {count} helper seats, closed: {closed}"));
    message["agents"].as_array().unwrap().clone()
}

async fn spoken(ws: &mut Sock, name: &str) -> String {
    let message = chat_until(ws, 3500, |v| v["t"] == "agent-says" && v["name"] == name)
        .await
        .unwrap_or_else(|closed| panic!("waiting for {name} to speak, closed: {closed}"));
    let text = message["text"].as_str().unwrap().trim();
    assert!(!text.is_empty());
    text.to_owned()
}

fn helper_activity(v: &Value) -> bool {
    matches!(v["t"].as_str(), Some("agent-says" | "agent-hush"))
        || (v["t"] == "agents" && v["agents"].as_array().is_some_and(|a| !a.is_empty()))
        || (v["t"] == "line" && v["line"]["source"] == "agent")
}

#[tokio::test]
async fn participants_invite_helpers_across_instances_and_get_answers_from_the_live_notes() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let two = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&two, "kai@formindustries.co", "Kai").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut host, _) = join(&one, &ada, ROOM, true).await;
    let (mut listener, _) = join(&two, &kai, ROOM, false).await;
    let (mut other, _) = join(&two, &kai, "pnl_other", true).await;

    // First collect two facts. The replies must come from this call, including lines before the invitation.
    for text in ["We decided to use cobalt for the launch.", "I will call Delta on Tuesday."] {
        say(&mut host, json!({"t":"line","text":text,"source":"typed"})).await;
        assert_eq!(event(&mut listener, "line").await["line"]["text"], text);
    }
    say(&mut host, json!({"t":"invite-helper","name":"Sage","by":"Kai","state":"talking"})).await;
    let sage = seats(&mut listener, 1).await.remove(0);
    assert_eq!(sage["name"], "Sage");
    assert_eq!(sage["helper"], "Sage");
    assert_eq!(sage["state"], "listening");
    assert_eq!(sage["by"], "Ada");
    let hello = spoken(&mut listener, "Sage").await;

    let (mut late, _) = join(&two, &kai, ROOM, true).await;
    assert_eq!(seats(&mut late, 1).await[0], sage, "the helper is present for a late arrival");
    say(&mut late, json!({"t":"line","text":"Sage, what did we decide?","source":"speech"})).await;
    let answer = spoken(&mut listener, "Sage").await;
    assert!(answer.to_lowercase().contains("cobalt"), "{answer}");

    say(&mut late, json!({"t":"invite-helper","name":"Piper"})).await;
    let both = seats(&mut listener, 2).await;
    assert!(both.iter().any(|a| a["name"] == "Piper" && a["by"] == "Kai"));
    spoken(&mut listener, "Piper").await;
    say(&mut host, json!({"t":"line","text":"Piper, what are the follow-ups?","source":"typed"})).await;
    let action = spoken(&mut listener, "Piper").await;
    assert!(action.to_lowercase().contains("delta"), "{action}");

    let (code, meta) = call("GET", &one, DETAILS, &ada, None).await;
    assert_eq!(code, 200);
    let lines = meta["sessions"][0]["lines"].as_array().unwrap();
    for (name, text) in [("Sage", hello), ("Sage", answer), ("Piper", action)] {
        assert!(
            lines
                .iter()
                .any(|line| line["speaker"] == name && line["source"] == "agent" && line["text"] == text),
            "spoken answer is in the transcript: {text}"
        );
    }
    say(&mut host, json!({"t":"agent-stop"})).await;
    event(&mut listener, "agent-hush").await;
    say(&mut host, json!({"t":"dismiss-helper","name":"Sage"})).await;
    assert_eq!(seats(&mut listener, 1).await[0]["name"], "Piper");
    assert_eq!(
        chat_until(&mut other, 400, helper_activity).await,
        Err(false),
        "no helper events reach a different panel"
    );
}

#[tokio::test]
async fn observers_and_spoofed_helpers_cannot_take_seats_and_the_next_session_starts_empty() {
    let Some(db) = fresh_db().await else { return };
    let one = instance(&db).await;
    let ada = sign_in(&one, "ada@formindustries.co", "Ada").await;
    let kai = sign_in(&one, "kai@formindustries.co", "Kai").await;
    let _grid = place_cards(&one, &ada).await;
    let (mut host, first) = join(&one, &ada, ROOM, true).await;
    let (mut watcher, _) = join(&one, &kai, ROOM, false).await;
    say(&mut watcher, json!({"t":"invite-helper","name":"Piper"})).await;
    say(&mut host, json!({"t":"invite-helper","name":"Ada","helper":"Sage"})).await;
    say(&mut host, json!({"t":"agent-says","name":"Sage","text":"spoofed speech"})).await;
    assert_eq!(chat_until(&mut host, 450, helper_activity).await, Err(false));
    assert_eq!(chat_until(&mut watcher, 300, helper_activity).await, Err(false));

    say(&mut host, json!({"t":"invite-helper","name":"Sage"})).await;
    assert_eq!(seats(&mut watcher, 1).await[0]["name"], "Sage");
    spoken(&mut watcher, "Sage").await;
    say(&mut host, json!({"t":"leave"})).await;
    assert_eq!(event(&mut watcher, "peer-left").await["id"], first["you"]);
    assert_eq!(call("GET", &one, DETAILS, &kai, None).await.1["sessions"], json!([]));

    // The observer keeps the room row alive. A new live session must inherit neither helpers nor words.
    let (mut fresh, _) = join(&one, &kai, ROOM, true).await;
    assert_eq!(chat_until(&mut fresh, 400, helper_activity).await, Err(false));
    assert_eq!(call("GET", &one, DETAILS, &kai, None).await.1["sessions"][0]["lines"], json!([]));
    say(&mut fresh, json!({"t":"invite-helper","name":"Piper"})).await;
    assert_eq!(seats(&mut watcher, 1).await[0]["name"], "Piper");
}
