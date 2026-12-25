//! One named Council seat, one inviting device. A local model returns text only. A fresh
//! check of the posted seat and the original, addressed line determines whether it becomes a note or an editable table.
use super::*;
use yrs::{MapPrelim, TextPrelim};

fn posted(doc: &Doc, card: &Value, key: &Value) -> Option<Value> {
    let place = key["place"].as_str()?;
    let id = key["seatId"].as_str()?;
    let destination = card["sectionId"].as_str()?;
    let sections = doc.get_or_insert_map("sections");
    let map = doc.get_or_insert_map("agents");
    let tx = doc.transact();
    // A visitor keeps the original seat. Look it up on this Grid at invitation and
    // again at reply. Only the meeting card chooses where to put any new work.
    let active = |section: &str| {
        let value = json!(sections.get(&tx, section).map(|s| s.to_json(&tx)));
        value["id"] == section && value["archived"] != true && value["archivedAt"].is_null()
    };
    if id.is_empty() || !active(destination) || (place != "*" && place != destination && !active(place)) {
        return None;
    }
    let list = json!(map.get(&tx, place)?.to_json(&tx));
    list.as_array()?.iter().find(|a| a["id"] == id).cloned()
}

/// What a line asks of the agent it calls by name: first ("Hey Owen, …") or last ("…, Owen?"). A name in the middle is
/// talk about them. The client asks its model by the same rule (lib/sharedCouncil.ts); tests/addressed.json holds both.
fn addressed_task(text: &str, name: &str) -> Option<String> {
    let line = text.trim().to_lowercase();
    let name = name.to_lowercase();
    let apart = |s: &str| !s.starts_with(char::is_alphanumeric);
    let mut start = line.as_str();
    while let Some(rest) = ["hey", "hi", "hello", "okay", "ok"]
        .iter()
        .find_map(|word| start.strip_prefix(word).filter(|s| !s.is_empty() && apart(s)))
    {
        start = rest.trim_start_matches(|c: char| !c.is_alphanumeric() && c != '@');
    }
    if let Some(rest) = start.trim_start_matches('@').strip_prefix(&name).filter(|s| apart(s)) {
        return Some(rest.trim_start_matches(|c: char| !c.is_alphanumeric()).to_owned());
    }
    let said = line.trim_end_matches(|c: char| c.is_whitespace() || ".!?…".contains(c));
    let before = said.strip_suffix(&name)?.trim_end_matches('@').trim_end();
    before.strip_suffix(',').map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned)
}

/// One person and one agent: there is nobody else a line could be for, so it needs no name. It is answered and never
/// writes: only a line that calls the agent by name can add a card.
fn alone(helpers: &[Value], peers: &[Value]) -> bool {
    let mut people: Vec<_> = peers
        .iter()
        .filter(|p| p["wire"]["sending"] == true && p["seen"].as_i64().unwrap_or(0) > now_ms() - EXPIRED_MS)
        .map(|p| &p["wire"]["userId"])
        .collect();
    people.dedup();
    helpers.len() == 1 && people.len() == 1 && people[0].is_string()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Request {
    Note,
    Checklist,
    Table,
}

// Only the original human line can request a card. The first named destination wins:
// "make a note with a checklist" stays a note, "make a checklist of notes" is a table.
fn requested_card(text: &str) -> Option<Request> {
    let words: Vec<_> = text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty() && *s != "please")
        .collect();
    if words.iter().any(|s| {
        matches!(
            *s,
            "not" | "don" | "never" | "stop" | "cancel" | "avoid" | "without" | "instead" | "no"
        )
    }) {
        return None;
    }
    // Referring to a possible action ("Should I create a table?") is not a command.
    let task = match words.as_slice() {
        ["can" | "could" | "would" | "will", "you", rest @ ..] | ["let", "s", rest @ ..] => rest,
        ["i", "d", "like", "you", "to", rest @ ..] | ["i", "need", "you", "to", rest @ ..] => rest,
        rest => rest,
    };
    let [verb, target @ ..] = task else {
        return None;
    };
    if !matches!(
        *verb,
        "make"
            | "create"
            | "build"
            | "add"
            | "write"
            | "draft"
            | "put"
            | "capture"
            | "save"
            | "post"
            | "leave"
    ) {
        return None;
    }
    let mut fallback = None;
    for (i, word) in target.iter().enumerate() {
        match *word {
            "note" | "notes" | "card" | "report" | "brief" | "summary" | "plan" => {
                return Some(Request::Note);
            }
            "table" | "spreadsheet" => return Some(Request::Table),
            "checklist" => return Some(Request::Checklist),
            "check" if target.get(i + 1) == Some(&"list") => {
                return Some(Request::Checklist);
            }
            "grid" => fallback = Some(Request::Note),
            _ => {}
        }
    }
    fallback
}

fn item(line: &str) -> (bool, &str) {
    let rest = line.trim_start_matches(|c: char| c.is_ascii_digit());
    let line = if rest.len() < line.len() {
        rest.strip_prefix(". ")
            .or_else(|| rest.strip_prefix(") "))
            .unwrap_or(line)
    } else {
        line.strip_prefix("- ")
            .or_else(|| line.strip_prefix("* "))
            .or_else(|| line.strip_prefix("• "))
            .unwrap_or(line)
    }
    .trim();
    if let Some(value) = line
        .strip_prefix("[x]")
        .or_else(|| line.strip_prefix("[X]"))
    {
        (true, value.trim())
    } else {
        (false, line.strip_prefix("[ ]").unwrap_or(line).trim())
    }
}

// An older local companion may wrap an apology as a checkbox. Keep the
// response in the transcript, but never announce or write it as a draft.
fn declined_draft(answer: &str) -> bool {
    answer.lines().any(|line| {
        let text = item(line.trim()).1.to_lowercase().replace('’', "'");
        ["i apologize", "i apologise", "i'm unable", "i cannot ", "i can't ", "i'm sorry", "sorry, i "]
            .iter()
            .any(|prefix| text.starts_with(prefix))
    })
}

#[test]
fn a_refusal_is_not_a_draft_even_in_checklist_format() {
    assert!(declined_draft("- [ ] I apologize, but I'm unable to generate content."));
    assert!(declined_draft("1. I can’t do that."));
    assert!(!declined_draft("- [ ] Request the missing report.\n- [ ] Verify the revision."));
}

// A small Markdown/TSV result is data, never a formula, file or embedded image. A prose
// answer is useful too: keep one task per line and leave a column for follow-up notes.
fn table_rows(text: &str, checklist: bool) -> Vec<Vec<&str>> {
    let lines: Vec<_> = text
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.starts_with("```"))
        .collect();
    if !checklist {
        let rows: Vec<Vec<_>> = lines
            .iter()
            .filter_map(|line| {
                let body = line.strip_prefix('|').unwrap_or(line);
                let body = body.strip_suffix('|').unwrap_or(body);
                let sep = if body.contains('\t') { '\t' } else { '|' };
                if !body.contains(sep)
                    || body
                        .chars()
                        .all(|c| matches!(c, '-' | ' ' | ':' | '|' | '\t'))
                {
                    return None;
                }
                Some(body.splitn(8, sep).map(str::trim).collect())
            })
            .take(32)
            .collect();
        if rows.len() > 1 {
            return rows;
        }
    }
    let mut rows = Vec::new();
    if !checklist {
        rows.push(vec!["Item", "Notes"]);
    }
    let items: Vec<_> = lines
        .into_iter()
        .map(item)
        .filter(|(_, s)| !s.is_empty())
        .collect();
    for (done, words) in items.iter().take(32) {
        if items.len() > 1 && words.ends_with(':') {
            continue;
        }
        rows.push(if checklist {
            vec![if *done { "TRUE" } else { "FALSE" }, *words]
        } else {
            vec![*words, ""]
        });
    }
    if rows.len() == usize::from(!checklist) {
        rows.push(if checklist {
            vec!["FALSE", text]
        } else {
            vec![text, ""]
        });
    }
    rows
}

fn place_card(
    doc: &Doc,
    card: &Value,
    name: &str,
    text: &str,
    request: Request,
) -> Option<(String, Vec<u8>)> {
    let section = card["sectionId"].as_str()?;
    let sections = doc.get_or_insert_map("sections");
    let objects = doc.get_or_insert_map("objects");
    let notes = doc.get_or_insert_map("noteText");
    let cells = doc.get_or_insert_map("cells");
    let mut t = doc.transact_mut();
    let owner = json!(sections.get(&t, section)?.to_json(&t));
    if owner["archived"] == true || !owner["archivedAt"].is_null() {
        return None;
    }
    let (kind, prefix, label) = match request {
        Request::Note => ("note", "note", "Review"),
        Request::Checklist => ("table", "tbl", "Checklist"),
        Request::Table => ("table", "tbl", "Table"),
    };
    let id = new_id(prefix);
    // No fixed cell or floating position: Grid, Flow and Free all find the first open
    // space at the card's actual size. Scanning right of every card misses table widths.
    let mut obj = json!({"kind":kind,"id":id,"sectionId":section,"name":format!("{name} · {label}"),
        "createdBy":name,"x":0,"y":0,"bornAt":now_ms(),"float":false});
    if request == Request::Note {
        obj["w"] = json!(360);
        obj["h"] = json!(300);
        notes.insert(&mut t, id.as_str(), TextPrelim::new(text));
    } else {
        let check = request == Request::Checklist;
        let rows = table_rows(text, check);
        let cols = rows.iter().map(Vec::len).max()?;
        let widths = if check {
            vec![56, 396]
        } else {
            (0..cols)
                .map(|c| {
                    rows.iter()
                        .filter_map(|row| row.get(c))
                        .map(|s| 32 + 8 * s.chars().count())
                        .max()
                        .unwrap_or(0)
                        .clamp(144, 320)
                })
                .collect()
        };
        if check {
            obj["colTypes"] = json!(["checkbox", "text"]);
        }
        obj["headerRow"] = json!(!check);
        obj["cols"] = json!(cols);
        obj["rows"] = json!(rows.len());
        obj["colWidths"] = json!(widths);
        // Schema 5: create the nested Y.Map in the same update as the card. Two editors
        // can immediately type in different cells without replacing each other's map.
        let map = cells.insert(&mut t, id.as_str(), MapPrelim::default());
        let mut heights = vec![40; rows.len()];
        for (r, row) in rows.iter().enumerate() {
            for (c, &raw) in row.iter().enumerate() {
                if raw.is_empty() {
                    continue;
                }
                let wrapped = (raw.chars().count() * 8).div_ceil(widths[c] - 20);
                heights[r] = heights[r].max((20 * wrapped + 16).min(180));
                let literal = if ["=", "img::", "file::", "place::"]
                    .iter()
                    .any(|p| raw.starts_with(p))
                {
                    format!("'{raw}")
                } else {
                    raw.to_owned()
                };
                map.insert(&mut t, format!("{c},{r}"), literal);
            }
        }
        obj["rowHeights"] = json!(heights);
    }
    objects.insert(&mut t, id.as_str(), Any::from_json(&obj.to_string()).ok()?);
    Some((id, t.encode_update_v1()))
}

pub(super) fn greeting(name: &str) -> String {
    format!("Hi, I’m {name}. Just say my name when you need me.")
}

type Current = (DbJson<Vec<Value>>, DbJson<Vec<Value>>, DbJson<Vec<Value>>);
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
    let row: Option<Current> = sqlx::query_as("select helpers, lines, peers from grid_huddles where board_id=$1 and epoch=$2 and portal=$3
        and session_id is not null and peers @> jsonb_build_array(jsonb_build_object('owner',$4::text,'wire',jsonb_build_object('sending',true))) for update")
        .bind(&room.board).bind(&room.epoch).bind(&room.portal).bind(&seat.owner).fetch_optional(&mut *tx).await?;
    let Some((DbJson(mut helpers), DbJson(mut lines), DbJson(peers))) = row else {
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
            &greeting(name),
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
        let task = addressed_task(prompt, name);
        if task.is_none() && !alone(&helpers, &peers) {
            return Ok(());
        }
        if lines.iter().any(|l| l["replyTo"] == req)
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
        let request = task.as_deref().and_then(requested_card).filter(|_| own_device && !declined_draft(&answer));
        if let Some(request) = request {
            let capture = crate::grids::history::Capture::begin(&mut tx, &room.board, &doc).await?;
            let Some((id, bytes)) = place_card(&doc, &card, name, &answer, request) else {
                return Ok(());
            };
            capture.commit(&mut tx, &room.board, &doc, None).await?;
            seq = Some(sqlx::query_scalar("insert into grid_updates(board_id,conn_id,user_id,data,at) values ($1,'',null,$2,$3) returning seq")
                .bind(&room.board).bind(bytes).bind(now_ms()).fetch_one(&mut *tx).await?);
            sqlx::query("update grid_boards set written_at=coalesce(written_at,$2),updated_at=$2 where id=$1")
                .bind(&room.board).bind(now_ms()).execute(&mut *tx).await?;
            card_id = Some(id);
        }
        let spoken: String = match request {
            Some(Request::Checklist) => format!(
                "I added a checklist to this section. {}",
                answer
                    .lines()
                    .map(|s| item(s.trim()).1)
                    .collect::<Vec<_>>()
                    .join(". ")
            ),
            Some(Request::Table) => "I added an editable table to this section.".to_owned(),
            Some(Request::Note) => format!("I added a note to this section. {answer}"),
            None => answer.clone(),
        }
        .chars()
        .take(500)
        .collect();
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
fn a_line_needs_no_name_only_between_one_person_and_one_agent() {
    let on = |user: &str, sending: bool, ago: i64| json!({"seen":now_ms() - ago,"wire":{"userId":user,"sending":sending}});
    let owen = [json!({"name":"Owen"})];
    assert!(alone(&owen, &[on("ada", true, 0)]));
    assert!(alone(&owen, &[on("ada", true, 0), on("ada", true, 0), on("kai", false, 0)]), "their second device, and someone only looking");
    assert!(!alone(&owen, &[on("ada", true, 0), on("kai", true, 0)]));
    assert!(!alone(&owen, &[on("ada", true, 0), on("kai", true, 0), on("ada", true, 0)]));
    assert!(!alone(&owen, &[on("ada", true, EXPIRED_MS + 1)]));
    assert!(!alone(&[json!({"name":"Owen"}), json!({"name":"Sage"})], &[on("ada", true, 0)]));
}

#[test]
fn requires_direct_address_and_an_explicit_build_request() {
    let cases: Value = serde_json::from_str(include_str!("../tests/addressed.json")).unwrap();
    let name = cases["name"].as_str().unwrap();
    for case in cases["addressed"].as_array().unwrap() {
        assert_eq!(addressed_task(case[0].as_str().unwrap(), name).as_deref(), case[1].as_str(), "{case}");
    }
    for line in cases["not"].as_array().unwrap() {
        assert_eq!(addressed_task(line.as_str().unwrap(), name), None, "{line}");
    }
    let requested_card = |line: &str| requested_card(&addressed_task(line, "Rowan").unwrap());
    for text in [
        "Rowan, don't add a note.",
        "Rowan, what is in this note?",
        "Rowan, how do I create a table?",
        "Rowan, never add a checklist.",
        "Rowan, should I make a table?",
        "Rowan, explain how to build a checklist.",
        "Rowan, I can create a table later.",
    ] {
        assert_eq!(requested_card(text), None);
    }
    assert_eq!(
        requested_card("Rowan, could you draft a short checklist?"),
        Some(Request::Checklist)
    );
    assert_eq!(
        requested_card("Rowan, make a check list of notes."),
        Some(Request::Checklist)
    );
    assert_eq!(
        requested_card("Hey Rowan, could you please build a table of reports"),
        Some(Request::Table)
    );
    assert_eq!(
        requested_card("Rowan, create a note with a two point checklist"),
        Some(Request::Note)
    );
    assert_eq!(
        requested_card("Rowan, write a report on the table"),
        Some(Request::Note)
    );
}

#[test]
fn reads_structured_rows_or_keeps_an_editable_list() {
    assert_eq!(
        table_rows(
            "Tasks:\n1. [x] Check fixture\n- [ ] Ask team\n3) Plan",
            true
        ),
        [
            ["TRUE", "Check fixture"],
            ["FALSE", "Ask team"],
            ["FALSE", "Plan"]
        ]
    );
    assert_eq!(
        table_rows("Item\tTest\nPanel\tLoad", false),
        [["Item", "Test"], ["Panel", "Load"]]
    );
    assert_eq!(
        table_rows("Look for loose wires.", false),
        [["Item", "Notes"], ["Look for loose wires.", ""]]
    );
}
