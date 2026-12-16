//! One named Council seat, one inviting device. A local model returns text only. A fresh
//! check of the posted seat and the original, addressed line determines whether it becomes a note.
use super::*;
use yrs::TextPrelim;

fn posted(doc: &Doc, card: &Value, key: &Value) -> Option<Value> {
    let place = key["place"].as_str()?;
    let id = key["seatId"].as_str()?;
    if id.is_empty() || (place != "*" && card["sectionId"] != place) {
        return None;
    }
    let map = doc.get_or_insert_map("agents");
    let tx = doc.transact();
    let list = json!(map.get(&tx, place)?.to_json(&tx));
    list.as_array()?.iter().find(|a| a["id"] == id).cloned()
}

fn directed(text: &str, name: &str) -> bool {
    let normalized = text.trim().trim_start_matches('@').to_lowercase();
    let start = normalized.strip_prefix("hey ").unwrap_or(&normalized);
    start
        .strip_prefix(&name.to_lowercase())
        .is_some_and(|s| s.starts_with(|c: char| !c.is_alphanumeric()))
}

fn asks_for_note(text: &str) -> bool {
    let parts: Vec<_> = text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .map(str::to_lowercase)
        .collect();
    let has = |terms: &[&str]| parts.iter().any(|s| terms.contains(&s.as_str()));
    !has(&[
        "not", "don", "never", "stop", "cancel", "avoid", "without", "instead", "no",
    ]) && has(&[
        "make", "create", "build", "add", "write", "draft", "put", "capture", "save", "post",
        "leave",
    ]) && has(&[
        "note",
        "notes",
        "card",
        "report",
        "checklist",
        "brief",
        "summary",
        "plan",
        "grid",
    ])
}

fn place_note(doc: &Doc, card: &Value, name: &str, text: &str) -> Option<(String, Vec<u8>)> {
    let section = card["sectionId"].as_str()?;
    let sections = doc.get_or_insert_map("sections");
    let objects = doc.get_or_insert_map("objects");
    let notes = doc.get_or_insert_map("noteText");
    let mut t = doc.transact_mut();
    let owner = json!(sections.get(&t, section)?.to_json(&t));
    if owner["archived"] == true || !owner["archivedAt"].is_null() {
        return None;
    }
    let mut x = 0.0_f64;
    for (_, object) in objects.iter(&t) {
        let o = json!(object.to_json(&t));
        if o["sectionId"] == section {
            x = x.max(o["x"].as_f64().unwrap_or(0.) + o["w"].as_f64().unwrap_or(0.) + 24.);
        }
    }
    let id = new_id("note");
    let note = json!({"kind":"note","id":id,"sectionId":section,"name":format!("{name} · Review"),
        "x":x,"y":card["y"].as_f64().unwrap_or(0.),"w":360,"h":300,"ports":[],"bornAt":now_ms(),"float":false});
    objects.insert(&mut t, id.as_str(), Any::from_json(&note.to_string()).ok()?);
    notes.insert(&mut t, id.as_str(), TextPrelim::new(text));
    Some((id, t.encode_update_v1()))
}

type Current = (DbJson<Vec<Value>>, DbJson<Vec<Value>>);
pub(super) async fn turn(st: &St, seat: &Seat, m: &Value) -> Result<()> {
    let room = &seat.room;
    if m["board"] != room.board {
        return Ok(());
    }
    let Some(req) = m["request_id"].as_str().filter(|s| id_ok(s)) else {
        return Ok(());
    };
    let mut tx = st.db.begin().await?;
    let exists: Option<String> = sqlx::query_scalar(
        "select id from grid_boards where id=$1 and epoch=$2 and archived_at is null for update",
    )
    .bind(&room.board)
    .bind(&room.epoch)
    .fetch_optional(&mut *tx)
    .await?;
    if exists.is_none()
        || !visible_on(&mut *tx, &seat.user, &room.board).await?
        || role_on(&mut *tx, &seat.user, &room.board).await? == Role::Viewer
    {
        return Ok(());
    }
    let row: Option<Current> = sqlx::query_as("select helpers, lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3
        and session_id is not null and peers @> jsonb_build_array(jsonb_build_object('owner',$4::text,'wire',jsonb_build_object('sending',true))) for update")
        .bind(&room.board).bind(&room.epoch).bind(&room.portal).bind(&seat.owner).fetch_optional(&mut *tx).await?;
    let Some((DbJson(mut helpers), DbJson(mut lines))) = row else {
        return Ok(());
    };
    let Some((doc, _)) = read_grid(&mut *tx, &room.board).await? else {
        return Ok(());
    };
    let card = panel(&doc, &room.portal)?;
    let key = &m["council"];
    let Some(agent) = posted(&doc, &card, key) else {
        return Ok(());
    };
    let Some(name) = agent["alias"].as_str().or_else(|| agent["name"].as_str()) else {
        return Ok(());
    };
    if name.is_empty() || name.len() > 160 || name == "Piper" || name == "Sage" {
        return Ok(());
    }
    let mut events = vec![];
    let mut seq: Option<i64> = None;
    if m["t"] == "invite-council" {
        if helpers.iter().filter(|a| a["council"].is_object()).count() >= 3
            || helpers
                .iter()
                .any(|a| a["name"] == name || a["invitation"] == req)
        {
            return Ok(());
        }
        helpers.push(
            json!({"name":name, "state":"listening", "by":seat.user.name, "hostPeer":seat.id,
            "invitation":req,"since":now_ms(),"role":agent["role"],"gridWork":true,
            "council":{"place":key["place"],"seatId":key["seatId"]}}),
        );
        events.push(room.packet(json!({"t":"agents","agents":helpers}), None));
        agents::speak(
            room,
            &mut lines,
            &mut events,
            name,
            &format!("I’m {name}. Say my name first to ask me a question or ask for a note here."),
        );
    } else {
        let Some(member) = helpers.iter().find(|a| {
            a["council"] == *key
                && a["hostPeer"] == seat.id
                && a["name"] == name
                && a["invitation"] == m["invitation"]
                && a["role"] == agent["role"]
        }) else {
            return Ok(());
        };
        let Some(source) = lines
            .iter()
            .find(|l| l["id"] == req && matches!(l["source"].as_str(), Some("typed" | "speech")))
        else {
            return Ok(());
        };
        let prompt = source["text"].as_str().unwrap_or_default();
        if !directed(prompt, name)
            || lines.iter().any(|l| l["replyTo"] == req)
            || source["at"].as_i64().unwrap_or(0) < member["since"].as_i64().unwrap_or(0)
        {
            return Ok(());
        }
        let answer: String = m["text"]
            .as_str()
            .unwrap_or_default()
            .trim()
            .chars()
            .filter(|c| *c != '\0')
            .take(1600)
            .collect();
        if answer.is_empty() {
            return Ok(());
        }
        let mut card_id = None;
        let own_device = source["peerId"] == seat.id || (seat.review && sqlx::query_scalar::<_, bool>(
            "select exists(select 1 from grid_huddles h, lateral jsonb_array_elements(h.peers) p where
              h.board_id=$1 and h.epoch=$2 and h.portal=$3 and p->'wire'->>'id'=$4 and p->'wire'->>'userId'=$5
              and p->'wire'->'sending'='true'::jsonb)")
            .bind(&room.board).bind(&room.epoch).bind(&room.portal).bind(source["peerId"].as_str().unwrap_or(""))
            .bind(&seat.user.id).fetch_one(&mut *tx).await?);
        if own_device && asks_for_note(prompt) {
            let Some((id, bytes)) = place_note(&doc, &card, name, &answer) else {
                return Ok(());
            };
            seq = Some(sqlx::query_scalar("insert into grid_updates(board_id,conn_id,user_id,data,at) values ($1,'',null,$2,$3) returning seq")
                .bind(&room.board).bind(bytes).bind(now_ms()).fetch_one(&mut *tx).await?);
            sqlx::query("update grid_boards set written_at=coalesce(written_at,$2),updated_at=$2 where id=$1")
                .bind(&room.board).bind(now_ms()).execute(&mut *tx).await?;
            card_id = Some(id);
        }
        let mut spoken: String = answer.chars().take(500).collect();
        if card_id.is_some() {
            spoken = format!("I added a note to this section. {spoken}");
        }
        let line = json!({"id":new_id("hl"),"source":"agent","at":now_ms(),"speaker":name,
            "text":answer,"replyTo":req,"cardId":card_id});
        events.push(room.packet(json!({"t":"line","line":line}), None));
        events.push(room.packet(
            json!({"t":"agent-says","id":line["id"],"name":name,"text":spoken}),
            None,
        ));
        lines.push(line);
        if lines.len() > 120 {
            lines.remove(0);
        }
    }
    sqlx::query(
        "update grid_huddles set helpers=$4,lines=$5 where board_id=$1 and epoch=$2 and portal=$3",
    )
    .bind(&room.board)
    .bind(&room.epoch)
    .bind(&room.portal)
    .bind(DbJson(helpers))
    .bind(DbJson(lines))
    .execute(&mut *tx)
    .await?;
    commit_events(st, tx, events).await?;
    if let Some(seq) = seq {
        hub::publish(st, json!({"t":"grid","board":room.board,"seq":seq})).await;
    }
    Ok(())
}

#[test]
fn requires_direct_address_and_an_explicit_build_request() {
    assert!(directed("Hey Rowan, what should we try?", "Rowan"));
    assert!(!directed("Rowanberry, add a note", "Rowan"));
    assert!(asks_for_note("Rowan, could you draft a short checklist?"));
    assert!(!asks_for_note("Rowan, don't add a note."));
    assert!(!asks_for_note("Rowan, what is in this note?"));
}
