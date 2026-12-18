//! Shared Grid helpers are deliberately limited to live notes. They do not run tools, call an
//! external inference service or receive media. Give each accepted turn one reply across replicas.
use super::*;

const SAGE: &str = "Sage";
const PIPER: &str = "Piper";

fn event(agents: &Value) -> Value {
    json!({"t":"agents","agents":agents})
}

pub(super) async fn welcome(st: &St, room: &Room, ws: &mut WebSocket) -> Result<()> {
    let helpers: Option<Value> = sqlx::query_scalar("select helpers from grid_huddles where board_id=$1 and epoch=$2 and portal=$3")
        .bind(&room.board)
        .bind(&room.epoch)
        .bind(&room.portal)
        .fetch_optional(&st.db)
        .await?;
    if let Some(helpers) = helpers.filter(|v| v.as_array().is_some_and(|a| !a.is_empty())) {
        send(ws, event(&helpers)).await?;
    }
    Ok(())
}

pub(super) fn speak(room: &Room, lines: &mut Vec<Value>, out: &mut Vec<Value>, name: &str, text: &str) {
    let id = new_id("hl");
    let line = json!({"id":id,"at":now_ms(),"speaker":name,"source":"agent","text":text});
    lines.push(line.clone());
    if lines.len() > 120 {
        lines.drain(..lines.len() - 120);
    }
    out.push(room.packet(json!({"t":"line","line":line}), None));
    out.push(room.packet(json!({"t":"agent-says","name":name,"text":text,"id":id}), None));
}

pub(super) async fn manage(st: &St, seat: &Seat, m: &Value) -> Result<()> {
    let room = &seat.room;
    let mut tx = st.db.begin().await?;
    let row: Option<(DbJson<Vec<Value>>, DbJson<Vec<Value>>)> = sqlx::query_as(
        "select helpers,lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3
         and session_id is not null and peers @> jsonb_build_array(jsonb_build_object('owner',$4::text,'wire',jsonb_build_object('sending',true))) for update",
    )
    .bind(&room.board)
    .bind(&room.epoch)
    .bind(&room.portal)
    .bind(&seat.owner)
    .fetch_optional(&mut *tx)
    .await?;
    let Some((DbJson(mut helpers), DbJson(mut lines))) = row else { return Ok(()) };
    if m["t"] == "agent-stop" {
        // A second sender already cancelled a pending restore when joining. A review host
        // can also stop directly. Retire its request before notifying the room.
        if seat.review {
            sqlx::query(
                "update grid_huddles set peers=jsonb_set(peers, array[
                    (select (n-1)::text from jsonb_array_elements(peers) with ordinality as x(p,n)
                     where p->>'owner'=$4), 'restore_review'], 'false'::jsonb)
                 where board_id=$1 and epoch=$2 and portal=$3
                   and peers @> jsonb_build_array(jsonb_build_object('owner',$4::text,'restore_review',true))",
            )
            .bind(&room.board)
            .bind(&room.epoch)
            .bind(&room.portal)
            .bind(&seat.owner)
            .execute(&mut *tx)
            .await?;
        }
        return commit_events(st, tx, vec![room.packet(json!({"t":"agent-hush"}), None)]).await;
    }
    let Some(name) = m["name"].as_str() else { return Ok(()) };
    if m["t"] == "invite-helper" && !matches!(name,SAGE|PIPER) {return Ok(())}
    let present = helpers.iter().any(|a| a["name"] == name);
    let adding = m["t"] == "invite-helper";
    if adding == present {
        return Ok(());
    }
    if adding {
        helpers.push(json!({"name":name,"helper":name,"state":"listening","by":seat.user.name}));
    } else {
        helpers.retain(|a| a["name"] != name);
    }
    let mut out = vec![room.packet(event(&json!(helpers)), None)];
    if adding {
        let greeting = if name == SAGE {
            "I’m Sage. Ask me what we decided or which questions are still open."
        } else {
            "I’m Piper. Tell me who will follow up, and ask me for the next steps."
        };
        speak(room, &mut lines, &mut out, name, greeting);
    } else {
        out.push(room.packet(json!({"t":"agent-hush"}), None));
    }
    sqlx::query("update grid_huddles set helpers=$4,lines=$5 where board_id=$1 and epoch=$2 and portal=$3")
        .bind(&room.board)
        .bind(&room.epoch)
        .bind(&room.portal)
        .bind(DbJson(helpers))
        .bind(DbJson(lines))
        .execute(&mut *tx)
        .await?;
    commit_events(st, tx, out).await
}

fn addressed(text: &str, name: &str) -> bool {
    text.split(|c: char| !c.is_alphanumeric()).any(|w| w.eq_ignore_ascii_case(name))
}

fn has(text: &str, phrases: &[&str]) -> bool {
    phrases.iter().any(|s| text.contains(s))
}

fn topic(text: &str) -> Option<&'static str> {
    // A typed heading such as “Decision for the prototype: keep the mount” is
    // a decision too. A passing mention or an empty heading isn't one.
    let labeled = text.trim().split_once(':').is_some_and(|(label, body)| {
        let label = label.trim_end();
        !body.trim().is_empty() && (label == "decision" || label == "decisions" || label.starts_with("decision for "))
    });
    if labeled || has(text, &["we decided", "we agreed", "decided to", "let's go with", "we chose", "our decision", "settled on", "approved the"]) {
        Some(SAGE)
    } else if has(text, &["i will ", "i'll ", " will ", "next step is", "follow up on", "action item", "i can take", "i'm going to"]) {
        Some(PIPER)
    } else {
        None
    }
}

fn clean(s: &str) -> String {
    s.to_lowercase().replace('’', "'")
}

fn answer(helpers: &[Value], lines: &[Value], text: &str) -> Option<(String, String)> {
    let query = clean(text);
    let name = helpers.iter().filter(|a| a["helper"].is_string()).filter_map(|v| v["name"].as_str()).find(|n| addressed(text, n));
    let explicit = name.is_some();
    let name = name.or_else(|| {
        let who = topic(&query)?;
        (!query.ends_with('?') && helpers.iter().any(|a| a["name"] == who)).then_some(who)
    })?;
    let questions = name == SAGE && has(&query, &["open question", "questions", "unresolved", "still open"]);
    let mut found = Vec::new();
    for l in lines.iter().rev() {
        if !matches!(l["source"].as_str(), Some("typed" | "speech")) {
            continue;
        }
        let t = l["text"].as_str().unwrap_or_default().trim();
        if t.is_empty() || addressed(t, SAGE) || addressed(t, PIPER) {
            continue;
        }
        if if questions { !t.ends_with('?') } else { t.ends_with('?') || topic(&clean(t)) != Some(name) } {
            continue;
        }
        let who = l["speaker"].as_str().unwrap_or("Someone");
        let note = format!("{} said “{}”", who, t.chars().take(160).collect::<String>());
        if !found.contains(&note) {
            found.push(note);
        }
        if found.len() >= if explicit { 3 } else { 1 } {
            break;
        }
    }
    found.reverse();
    let response = if !found.is_empty() {
        let intro = if questions {
            "Here are the recent questions."
        } else if name == SAGE {
            "From our decisions so far."
        } else {
            "Here’s the follow-up I heard."
        };
        format!("{intro} {}", found.join(". "))
    } else if questions {
        "I haven’t heard any other questions in the live notes. What should we resolve first?".into()
    } else if name == SAGE {
        "I don’t have a decision in the notes yet. What did we agree to do, and why?".into()
    } else {
        "There’s no commitment in the notes yet. Who will take the next step, and by when?".into()
    };
    Some((name.to_owned(), response))
}

#[test]
fn sage_reads_labeled_decisions_and_ignores_questions_and_empty_labels() {
    let helpers = [json!({"name":SAGE,"helper":SAGE})];
    let ask = "Sage, what did we decide?";
    let lines = [
        json!({"speaker":"Ada","source":"typed","text":"Decision: keep the wall mount."}),
        json!({"speaker":"Kai","source":"typed","text":"Decision for the demo: collect the report."}),
        json!({"speaker":"Kai","source":"typed","text":"Decision: is that right?"}),
        json!({"speaker":"Kai","source":"typed","text":"We need a decision: pending."}),
        json!({"speaker":"Kai","source":"typed","text":"Decision:   "}),
        json!({"speaker":"Ada","source":"typed","text":ask}),
    ];
    let (_, reply) = answer(&helpers, &lines, ask).unwrap();
    assert_eq!(reply, "From our decisions so far. Ada said “Decision: keep the wall mount.”. Kai said “Decision for the demo: collect the report.”");
}

// Never feed a helper's own answer back into the detector. One inbound line, at most one reply.
pub(super) async fn respond(st: &St, room: &Room, line: &Value) -> Result<()> {
    let Some(text) = line["text"].as_str() else { return Ok(()) };
    if !addressed(text, SAGE) && !addressed(text, PIPER) && topic(&clean(text)).is_none() {
        return Ok(());
    }
    let mut tx = st.db.begin().await?;
    let row: Option<(DbJson<Vec<Value>>, DbJson<Vec<Value>>)> =
        sqlx::query_as("select helpers,lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3 and helpers <> '[]'::jsonb for update")
            .bind(&room.board)
            .bind(&room.epoch)
            .bind(&room.portal)
            .fetch_optional(&mut *tx)
            .await?;
    let Some((DbJson(helpers), DbJson(mut lines))) = row else { return Ok(()) };
    let Some(index) = lines.iter().position(|l| l["id"] == line["id"]) else { return Ok(()) };
    let Some((name, response)) = answer(&helpers, &lines[..=index], text) else { return Ok(()) };
    let mut out = vec![];
    speak(room, &mut lines, &mut out, &name, &response);
    sqlx::query("update grid_huddles set lines=$4 where board_id=$1 and epoch=$2 and portal=$3")
        .bind(&room.board)
        .bind(&room.epoch)
        .bind(&room.portal)
        .bind(DbJson(lines))
        .execute(&mut *tx)
        .await?;
    commit_events(st, tx, out).await
}
