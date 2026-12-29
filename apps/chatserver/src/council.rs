//! The grid's council is the existing agents map, place → PostedAgent[] (packages/protocol).
//! A seat on a shared grid gives nobody access to a runtime or a credential.

use super::*;
use crate::util::hash_token;

const MAX_SEATS: usize = 6;
const WHY: &str = "This server shares council seats. Use a full Foundation server to run agents.";

fn catalog() -> impl Iterator<Item = Value> {
    [
        ("claude", "Claude", "claude", "claude-account"),
        ("api:openai", "ChatGPT", "chatgpt", "openai-api"),
        ("api:gemini", "Gemini", "gemini", "gemini-api"),
        ("api:kimi", "Kimi", "kimi", "kimi-api"),
        ("api:amazon", "Amazon", "amazon", "amazon-api"),
    ]
    .into_iter()
    .map(|(key, name, provider, kind)| {
        json!({
            "key":key, "name":name, "provider":provider, "kind":kind, "where":"cloud",
            "service":"Shared council seat", "tools":false,
        })
    })
}

pub async fn available(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    require_user(&st, &headers).await?;
    let agents: Vec<_> = catalog()
        .map(|mut a| {
            a["ready"] = json!(false);
            a["why"] = json!(WHY);
            a
        })
        .collect();
    Ok(Json(json!({"agents":agents, "t3":"off"})))
}

enum Change<'a> {
    Add { agent: Value, alias: Option<String>, role: &'a str },
    Role { seat: &'a str, role: &'a str },
    Remove { seat: &'a str },
}

fn field<'a>(v: &'a Value, key: &str) -> Result<&'a str> {
    v[key].as_str().filter(|s| !s.trim().is_empty() && s.len() <= 160 && !s.contains('\0')).ok_or_else(|| bad(format!("{key} required")))
}

fn seat_role(v: &Value) -> Result<&str> {
    match v.as_str() {
        Some(role @ ("lead" | "builder" | "challenger" | "reviewer")) => Ok(role),
        _ => Err(bad("A seat's role is lead, builder, challenger or reviewer.")),
    }
}

fn seat_alias(v: &Value) -> Result<String> {
    let alias = v.as_str().unwrap_or("").split_whitespace().collect::<Vec<_>>().join(" ");
    if !alias.chars().next().is_some_and(char::is_alphanumeric)
        || alias.chars().count() > 40
        || !alias.chars().all(|c| c.is_alphanumeric() || " '-".contains(c))
    {
        return Err(bad("A seat's name is 1 to 40 letters, digits, spaces or dashes."));
    }
    Ok(alias)
}

pub async fn add(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let key = field(&body, "agent")?;
    let agent = catalog().find(|a| a["key"] == key).ok_or_else(|| not_found("No such agent"))?;
    if !body["model"].is_null() {
        return Err(bad(WHY));
    }
    let alias = body.get("alias").filter(|v| *v != "").map(seat_alias).transpose()?;
    let role = body.get("role").map(seat_role).transpose()?.unwrap_or("builder");
    change(&st, &user, &id, &body, Change::Add { agent, alias, role }).await
}

pub async fn role(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let action = Change::Role { seat: field(&body, "seat")?, role: seat_role(&body["role"])? };
    change(&st, &user, &id, &body, action).await
}

pub async fn remove(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    if body["confirm"] != true {
        return Err(bad("Confirm removing this seat."));
    }
    change(&st, &user, &id, &body, Change::Remove { seat: field(&body, "agent")? }).await
}

fn seat_name(all: &Value, alias: Option<String>, name: &str) -> Result<String> {
    let taken: HashSet<_> = all
        .as_object()
        .into_iter()
        .flat_map(|m| m.values())
        .filter_map(Value::as_array)
        .flatten()
        .filter_map(|s| s["alias"].as_str().or_else(|| s["name"].as_str()))
        .map(str::to_lowercase)
        .collect();
    if let Some(alias) = alias {
        if taken.contains(&alias.to_lowercase()) {
            return Err(http(StatusCode::CONFLICT, "A seat on this grid already has that name."));
        }
        return Ok(alias);
    }
    let mut next = name.to_owned();
    let mut n = 2;
    while taken.contains(&next.to_lowercase()) {
        next = format!("{name} {n}");
        n += 1;
    }
    Ok(next)
}

fn edit(doc: &Doc, user: &User, place: &str, action: Change<'_>) -> Result<(Value, Option<Vec<u8>>)> {
    let sections = doc.get_or_insert_map("sections");
    let map = doc.get_or_insert_map("agents");
    let mut tx = doc.transact_mut();
    if place != "*" {
        let section = json!(sections.get(&tx, place).map(|s| s.to_json(&tx)));
        if section["id"] != place || section["archived"] == true {
            return Err(not_found("No such section on this grid"));
        }
    }
    let old = map.get(&tx, place).map(|v| v.to_json(&tx));
    let mut seats: Vec<Value> = match &old {
        None => vec![],
        Some(v) => match json!(v) {
            Value::Array(list) => list,
            _ => return Err(bad("Could not read this council.")),
        },
    };
    let mut response = json!({});
    match action {
        Change::Add { mut agent, alias, role } => {
            if seats.len() >= MAX_SEATS {
                return Err(http(StatusCode::CONFLICT, "A council holds six agents. Take one off first."));
            }
            let name = seat_name(&json!(map.to_json(&tx)), alias, agent["name"].as_str().unwrap())?;
            agent["id"] = json!(new_id("seat"));
            agent["alias"] = json!(name);
            agent["role"] = json!(role);
            agent["by"] = json!(user.id);
            agent["byName"] = json!(user.name);
            agent["at"] = json!(now_ms());
            response["seat"] = agent.clone();
            seats.push(agent);
        }
        Change::Role { seat, role } => {
            let found = seats.iter_mut().find(|s| s["id"] == seat).ok_or_else(|| not_found("No such seat on this council."))?;
            found["role"] = json!(role);
        }
        Change::Remove { seat } => {
            if let Some(index) = seats.iter().position(|s| s["id"] == seat || (s["id"].is_null() && s["key"] == seat)) {
                seats.remove(index);
            }
        }
    }
    let empty = seats.is_empty();
    response["agents"] = Value::Array(seats);
    let next = Any::from_json(&response["agents"].to_string()).map_err(|_| bad("Could not save this council."))?;
    if old.as_ref() == Some(&next) || (old.is_none() && empty) {
        return Ok((response, None));
    }
    if empty {
        map.remove(&mut tx, place);
    } else {
        map.insert(&mut tx, place, next);
    }
    Ok((response, Some(tx.encode_update_v1())))
}

// The same grid row lock as socket updates, including the receipt check and the authoritative roster edit.
async fn change(st: &St, user: &User, board: &str, body: &Value, action: Change<'_>) -> Result<Json<Value>> {
    let place = field(body, "place")?;
    let request = field(body, "request_id")?;
    let operation = match action {
        Change::Add { .. } => "add",
        Change::Role { .. } => "role",
        Change::Remove { .. } => "remove",
    };
    let fingerprint = hash_token(&format!("{operation}:{body}"));
    if board == "company" {
        ensure_company(st).await?;
    }
    let mut tx = st.db.begin().await?;
    let locked = sqlx::query("select id from grid_boards where id=$1 and archived_at is null for update").bind(board).fetch_optional(&mut *tx).await?;
    if locked.is_none() || !visible_on(&mut *tx, user, board).await? {
        return Err(not_found("No such grid"));
    }
    require_writer(role_on(&mut *tx, user, board).await?, "this grid")?;
    let prior: Option<(String, Value)> =
        sqlx::query_as("select fingerprint, response from grid_council_requests where board_id=$1 and user_id=$2 and request_id=$3")
            .bind(board)
            .bind(&user.id)
            .bind(request)
            .fetch_optional(&mut *tx)
            .await?;
    if let Some((saved, result)) = prior {
        if fingerprint != saved {
            return Err(http(StatusCode::CONFLICT, "That request_id was already used for a different change."));
        }
        return Ok(Json(result));
    }

    let (doc, _) = read_grid(&mut *tx, board).await?.ok_or_else(|| not_found("No such grid"))?;
    let capture = crate::grids::history::Capture::begin(&mut tx, board, &doc).await?;
    let (response, bytes) = edit(&doc, user, place, action)?;
    let mut seq: Option<i64> = None;
    if let Some(bytes) = bytes {
        capture.commit(&mut tx, board, &doc, Some(&user.id)).await?;
        let now = now_ms();
        seq = Some(
            sqlx::query_scalar("insert into grid_updates(board_id,conn_id,user_id,data,at) values ($1,'',null,$2,$3) returning seq")
                .bind(board)
                .bind(bytes)
                .bind(now)
                .fetch_one(&mut *tx)
                .await?,
        );
        sqlx::query("update grid_boards set written_at=coalesce(written_at,$2),updated_at=$2 where id=$1").bind(board).bind(now).execute(&mut *tx).await?;
    }
    sqlx::query("insert into grid_council_requests(board_id,user_id,request_id,fingerprint,response) values ($1,$2,$3,$4,$5)")
        .bind(board)
        .bind(&user.id)
        .bind(request)
        .bind(fingerprint)
        .bind(&response)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    if let Some(seq) = seq {
        hub::publish(st, json!({"t":"grid","board":board,"seq":seq})).await;
    }
    Ok(Json(response))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imported_seats_keep_their_character_and_archived_sections_stay_untouched() {
        let doc = Doc::new();
        let map = doc.get_or_insert_map("agents");
        let sections = doc.get_or_insert_map("sections");
        let user = User { id: "person".into(), name: "Ada".into(), email: String::new(), color: String::new(), role: "member".into() };
        let old = json!([{"id":"seat_1","alias":"Wren","role":"builder","avatarKey":"avatar-1","key":"claude"}]);
        map.insert(&mut doc.transact_mut(), "*", Any::from_json(&old.to_string()).unwrap());
        let action = || Change::Role { seat: "seat_1", role: "reviewer" };
        let (result, delta) = edit(&doc, &user, "*", action()).unwrap();
        assert!(delta.is_some());
        assert_eq!(result["agents"][0]["avatarKey"], "avatar-1");
        assert_eq!(result["agents"][0]["role"], "reviewer");
        assert!(edit(&doc, &user, "*", action()).unwrap().1.is_none());

        let hidden = Any::from_json(r#"{"id":"old","archived":true}"#).unwrap();
        sections.insert(&mut doc.transact_mut(), "old", hidden);
        let add = Change::Add { agent: catalog().next().unwrap(), alias: None, role: "lead" };
        assert!(edit(&doc, &user, "old", add).is_err());
        assert!(map.get(&doc.transact(), "old").is_none());
    }
}
