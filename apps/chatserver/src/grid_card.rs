//! A place a message points at, and the server's own copy of the card there (the Node server's `placeFrom` in chat.ts
//! and `chatcards.ts`; ChatPlace and ChatCardShare in packages/protocol). A request names a grid and a card; what the
//! card holds is read from the grid, for someone who can see it, and never taken from the request.
//!
//! Two things differ from the Node server. A table with a formula or a picture in what would be shown comes without
//! its cells: formulas are worked out by the app, not here. And a grid's file is opened here only by those who can
//! see the grid (files.rs), so a card on a restricted grid comes without its picture, which others would see broken.

use super::*;
use yrs::GetString;

const TEXT_MAX: usize = 1200;
const COLS: usize = 6;
const ROWS: usize = 8;

fn cut(v: &Value, max: usize) -> Option<String> {
    v.as_str().map(|s| s.trim().chars().take(max).collect::<String>()).filter(|s| !s.is_empty())
}

pub async fn place_from(st: &St, user: &User, raw: &Value) -> Result<Value> {
    if !raw.is_object() {
        return Err(bad("place: { board, section?, object?, label? }"));
    }
    let board = cut(&raw["board"], 64).ok_or_else(|| bad("no such board"))?;
    if !sees(st, user, &board).await? {
        return Err(bad("no such board"));
    }
    let mut place = json!({ "board": board, "label": cut(&raw["label"], 200).unwrap_or_else(|| board.clone()) });
    for (key, max) in [("boardName", 120), ("section", 64), ("object", 64)] {
        if let Some(v) = cut(&raw[key], max) {
            place[key] = json!(v);
        }
    }
    if let Some(object) = place["object"].as_str()
        && let Some(card) = card_on(st, &board, object).await?
    {
        place["card"] = card;
    }
    Ok(place)
}

async fn card_on(st: &St, board: &str, object: &str) -> Result<Option<Value>> {
    let Some(doc) = load(st, board).await? else { return Ok(None) };
    let Some(mut card) = read(&doc, object) else { return Ok(None) };
    drop(doc);
    for key in ["image", "src"] {
        let Some(id) = card[key].as_str().and_then(file_id).map(str::to_string) else { continue };
        let theirs: bool = sqlx::query_scalar(
            "select exists (select 1 from chat_files f join grid_boards b on b.id = $2 where f.id = $1 and f.board_id = $2 and not b.restricted)",
        )
        .bind(id)
        .bind(board)
        .fetch_one(&st.db)
        .await?;
        if !theirs {
            card.as_object_mut().expect("a card").remove(key);
        }
    }
    if card.get("src").is_none() {
        card.as_object_mut().expect("a card").remove("mime");
    }
    Ok(Some(card))
}

/// "/files/<id>" → the id; a web address, a blob or anything else → None
fn file_id(src: &str) -> Option<&str> {
    let id = src.trim().strip_prefix("/files/")?;
    let id = id.split(['?', '#']).next()?;
    (!id.is_empty() && id.len() <= 80 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')).then_some(id)
}

/// one card as a conversation holds it; a half-made one still comes back as its kind and name
fn read(doc: &Doc, id: &str) -> Option<Value> {
    let (objects, notes, cells) = (doc.get_or_insert_map("objects"), doc.get_or_insert_map("noteText"), doc.get_or_insert_map("cells"));
    let t = doc.transact();
    let obj = serde_json::to_value(objects.get(&t, id)?.to_json(&t)).ok()?;
    let kind = obj["kind"].as_str().filter(|k| !k.is_empty())?;
    let name: String = obj["name"].as_str().unwrap_or("").chars().take(200).collect();
    let mut out = json!({ "kind": "panel", "name": name, "at": now_ms() });
    let path = |src: Option<&str>| src.and_then(file_id).map(|f| format!("/files/{f}"));
    let of = |v: &Value| path(v.as_str().map(|f| format!("/files/{f}")).as_deref());
    let mime = |v: &Value| v.as_str().map(|m| m.chars().take(120).collect::<String>());
    let mut set = |key: &str, v: Option<String>| {
        if let Some(v) = v {
            out[key] = json!(v);
        }
    };
    match kind {
        "note" => {
            let words = match notes.get(&t, id) {
                Some(Out::YText(text)) => text.get_string(&t),
                _ => obj["text"].as_str().unwrap_or("").into(),
            };
            set("kind", Some("note".into()));
            set("text", Some(words.chars().take(TEXT_MAX).collect()));
        }
        "table" => {
            let cells = cells.get(&t, id).and_then(|c| serde_json::to_value(c.to_json(&t)).ok()).unwrap_or(Value::Null);
            set("kind", Some("table".into()));
            if let Some(table) = table(&obj, &cells) {
                out["table"] = table;
            }
        }
        "media" => {
            let src = path(obj["src"].as_str()).or_else(|| of(&obj["note"]["fileId"]));
            match obj["media"].as_str() {
                Some("image") => {
                    set("kind", Some("image".into()));
                    set("image", src);
                }
                media => {
                    set("kind", Some(if media == Some("audio") { "audio" } else { "video" }.into()));
                    set("src", src);
                    set("mime", mime(&obj["note"]["mime"]));
                    set("image", path(obj["thumbnail"].as_str()));
                }
            }
        }
        "map" => set("kind", Some("map".into())),
        "panel" => {
            let file = of(&obj["fileId"]);
            let picture = file.clone().filter(|_| obj["mime"].as_str().is_some_and(|m| m.starts_with("image/")));
            if obj["panel"] == "file" {
                set("kind", Some("file".into()));
                set("src", file);
                set("mime", mime(&obj["mime"]));
                set("image", picture);
            } else {
                let made = obj["artifacts"].as_array().into_iter().flatten().find(|a| a["kind"] == "image" && a["fileId"].is_string());
                set("panel", Some(obj["panel"].as_str().unwrap_or("undefined").into()));
                set("image", made.map_or(picture, |a| of(&a["fileId"])));
            }
        }
        other => set("panel", Some(other.into())),
    }
    Some(out)
}

/// a table's column names and first rows as text; None when a cell shown is one only the app can work out
fn table(obj: &Value, cells: &Value) -> Option<Value> {
    let count = |k: &str| obj[k].as_f64().unwrap_or(0.0).clamp(0.0, 1e6) as usize;
    let (cols, rows) = (count("cols"), count("rows"));
    let raw = |c: usize, r: usize| match &cells[format!("{c},{r}")] {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        v => v.to_string(),
    };
    let letters = |mut n: usize| {
        let mut s = String::new();
        loop {
            s.insert(0, (b'A' + (n % 26) as u8) as char);
            if n < 26 {
                return s;
            }
            n = n / 26 - 1;
        }
    };
    let worked_out = |s: &str| ["=", "img::", "file::", "place::"].iter().any(|p| s.starts_with(p));
    let number = |s: &str| s.replace(',', "").trim_end_matches('%').trim().parse::<f64>().is_ok();
    // words and no numbers in row 1: it names the columns (tablecells.ts looksLikeHeader), unless the table says
    let first: Vec<String> = (0..cols.min(1000)).map(|c| raw(c, 0).trim().to_string()).filter(|s| !s.is_empty()).collect();
    let looks = !first.is_empty() && first.iter().all(|s| !number(s) && !s.eq_ignore_ascii_case("true") && !s.eq_ignore_ascii_case("false"));
    let header = rows > 0 && obj["headerRow"].as_bool().or(obj["header"].as_bool()).unwrap_or(looks);
    let start = usize::from(header);
    let row = |r: usize| (0..cols.min(COLS)).map(|c| raw(c, r)).collect::<Vec<_>>();
    let mut shown: Vec<Vec<String>> = (0..rows.min(start + ROWS)).map(row).collect();
    if shown.iter().flatten().any(|s| worked_out(s)) {
        return None;
    }
    for s in shown.iter_mut().flatten() {
        // a leading ' says "these are words" and isn't one of them
        let words: String = s.strip_prefix('\'').unwrap_or(s.as_str()).chars().take(200).collect();
        *s = words;
    }
    let named = if header { shown.remove(0) } else { vec![String::new(); cols.min(COLS)] };
    let columns: Vec<String> = named.into_iter().enumerate().map(|(c, n)| if n.is_empty() { letters(c) } else { n }).collect();
    Some(json!({ "columns": columns, "rows": shown, "total": rows - start }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use yrs::{MapPrelim, TextPrelim};

    fn grid() -> Doc {
        let doc = Doc::new();
        let (objects, notes, cells) = (doc.get_or_insert_map("objects"), doc.get_or_insert_map("noteText"), doc.get_or_insert_map("cells"));
        let mut t = doc.transact_mut();
        for obj in [
            json!({ "id": "note_1", "kind": "note", "name": "Plan", "text": "old words" }),
            json!({ "id": "p_1", "kind": "panel", "panel": "huddle", "name": "Design review" }),
            json!({ "id": "p_2", "kind": "panel", "panel": "file", "name": "a.png", "fileId": "f_1", "mime": "image/png" }),
            json!({ "id": "m_1", "kind": "media", "media": "image", "name": "Kiln", "src": "https://elsewhere.example/x.png" }),
            json!({ "id": "t_1", "kind": "table", "name": "Parts", "cols": 2, "rows": 12 }),
            json!({ "id": "t_2", "kind": "table", "name": "Sums", "cols": 1, "rows": 2 }),
        ] {
            objects.insert(&mut t, obj["id"].as_str().unwrap(), Any::from_json(&obj.to_string()).unwrap());
        }
        notes.insert(&mut t, "note_1", TextPrelim::new("the words now"));
        let parts = cells.insert(&mut t, "t_1", MapPrelim::default());
        for (k, v) in [("0,0", "Part"), ("1,0", "Count"), ("0,1", "'=bolt"), ("1,1", "4")] {
            parts.insert(&mut t, k, v);
        }
        cells.insert(&mut t, "t_2", MapPrelim::default()).insert(&mut t, "0,1", "=A1+1");
        drop(t);
        doc
    }

    #[test]
    fn a_card_is_copied_as_the_grid_holds_it() {
        let doc = grid();
        let card = |id: &str| {
            let mut c = read(&doc, id).unwrap();
            assert!(c.as_object_mut().unwrap().remove("at").is_some());
            c
        };
        assert_eq!(card("note_1"), json!({ "kind": "note", "name": "Plan", "text": "the words now" }));
        assert_eq!(card("p_1"), json!({ "kind": "panel", "name": "Design review", "panel": "huddle" }));
        assert_eq!(card("p_2"), json!({ "kind": "file", "name": "a.png", "src": "/files/f_1", "mime": "image/png", "image": "/files/f_1" }));
        assert_eq!(card("m_1"), json!({ "kind": "image", "name": "Kiln" }), "never an address elsewhere");
        let parts = card("t_1");
        assert_eq!(parts["table"]["columns"], json!(["Part", "Count"]));
        assert_eq!(parts["table"]["rows"][0], json!(["=bolt", "4"]));
        assert_eq!((parts["table"]["rows"].as_array().unwrap().len(), &parts["table"]["total"]), (8, &json!(11)));
        assert_eq!(card("t_2"), json!({ "kind": "table", "name": "Sums" }), "a formula isn't shown as its own words");
        assert!(read(&doc, "gone").is_none());
    }

    #[test]
    fn only_a_file_of_ours_is_one() {
        assert_eq!(file_id("/files/f_1?w=64"), Some("f_1"));
        for no in ["f_1", "https://x.example/files/f_1", "/files/", "/files/../me", "/files/a/b"] {
            assert_eq!(file_id(no), None, "{no}");
        }
    }
}
