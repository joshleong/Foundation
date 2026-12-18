//! Deliberate, text-only snapshots. A sender may keep their own device's notes and agent answers.
//! Peers' microphones, messages, device IDs, signaling, and model inputs never enter the timeline.
use super::*;

pub async fn list(
    State(st): State<St>,
    headers: HeaderMap,
    Path(board): Path<String>,
) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    seen_board(&st, &user, &board).await?;
    let sessions: Vec<Value> = sqlx::query_scalar(
        "select h.review from grid_huddle_history h join grid_boards b on (h.board_id=b.id and b.epoch=h.epoch)
         where h.board_id=$1 and b.archived_at is null
         order by h.saved_at desc, h.session_id, h.saved_by limit 30")
        .bind(&board).fetch_all(&st.db).await?;
    Ok(Json(json!({"sessions":sessions,"now":now_ms()})))
}

#[derive(Deserialize)]
pub struct Save {
    portal: String,
    peer: String,
    request_id: String,
    last: String,
}

pub async fn save(
    State(st): State<St>,
    headers: HeaderMap,
    Path(board): Path<String>,
    Json(body): Json<Save>,
) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    if !id_ok(&body.portal) || !id_ok(&body.request_id) || !id_ok(&body.peer) || !id_ok(&body.last)
    {
        return Err(bad("A Huddle, sending device and last line are required."));
    }
    let mut tx = st.db.begin().await?;
    let epoch: String = sqlx::query_scalar(
        "select epoch from grid_boards where id=$1 and archived_at is null for update",
    )
    .bind(&board)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| not_found("No such grid"))?;
    if !visible_on(&mut *tx, &user, &board).await? {
        return Err(not_found("No such grid"));
    }
    require_writer(role_on(&mut *tx, &user, &board).await?, "this grid")?;
    let previous:Option<String>=sqlx::query_scalar("select review->>'id' from grid_huddle_history where board_id=$1 and epoch=$2 and saved_by=$3 and $4=any(requests)")
        .bind(&board).bind(&epoch).bind(&user.id).bind(&body.request_id).fetch_optional(&mut *tx).await?;
    if let Some(id) = previous {
        return Ok(Json(json!({"id":id})));
    }
    let (doc, _) = read_grid(&mut *tx, &board)
        .await?
        .ok_or_else(|| not_found(REMOVED))?;
    let card = panel(&doc, &body.portal)?;
    let row:Option<(String,DbJson<Vec<Value>>)>=sqlx::query_as(
        "select session_id,lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3 and session_id is not null
         and exists(select from jsonb_array_elements(peers) p where p->'wire'->>'id'=$4 and p->'wire'->>'userId'=$5
         and p->'wire'->'sending'='true'::jsonb and (p->>'seen')::bigint>$6) for update")
        .bind(&board).bind(&epoch).bind(&body.portal).bind(&body.peer).bind(&user.id).bind(now_ms()-EXPIRED_MS)
        .fetch_optional(&mut *tx).await?;
    let (session, DbJson(live)) = row.ok_or_else(|| forbidden("Join this huddle first."))?;
    let end = live
        .iter()
        .position(|l| l["id"] == body.last)
        .ok_or_else(|| bad("The live notes changed. Try again."))?;
    let prior:Option<Value>=sqlx::query_scalar("select review from grid_huddle_history where board_id=$1 and epoch=$2 and session_id=$3 and saved_by=$4")
        .bind(&board).bind(&epoch).bind(&session).bind(&user.id).fetch_optional(&mut *tx).await?;
    let id = prior
        .as_ref()
        .and_then(|r| r["id"].as_str())
        .map(String::from)
        .unwrap_or_else(|| new_id("recap"));
    let mut lines = prior
        .and_then(|r| r["lines"].as_array().cloned())
        .unwrap_or_default();
    let before = lines.len();
    for l in &live[..=end] {
        if l["source"] != "agent" && l["peerId"] != body.peer {
            continue;
        }
        if lines.iter().any(|p| p["id"] == l["id"]) {
            continue;
        }
        lines.push(json!({"id":l["id"],"at":l["at"],"source":l["source"],"speaker":l["speaker"],"text":l["text"],"cardId":l["cardId"]}));
    }
    if lines.is_empty() {
        return Err(bad("Add your own note or invite a Council member first."));
    }
    if before == lines.len() {
        return Ok(Json(json!({"id":id})));
    }
    if lines.len() > 600 {
        return Err(bad("This review has reached its 600-line limit."));
    }
    lines.sort_by_key(|l| l["at"].as_i64().unwrap_or(0));
    let mut people = vec![];
    for l in &lines {
        if !people.contains(&l["speaker"]) {
            people.push(l["speaker"].clone());
        }
    }
    let review = json!({"id":id,"huddle_id":body.portal,"board_id":board,"sectionId":card["sectionId"],
        "name":card["name"],"started_at":lines[0]["at"],"ended_at":lines[lines.len()-1]["at"],"home":"board",
        "people":people,"lines":lines,"media":[],"events":[]});
    sqlx::query("insert into grid_huddle_history(board_id,epoch,session_id,saved_by,review,saved_at,requests)
        values($1,$2,$3,$4,$5,$6,array[$7]) on conflict(board_id,epoch,session_id,saved_by) do update
        set review=excluded.review,saved_at=excluded.saved_at,requests=grid_huddle_history.requests||excluded.requests")
        .bind(&board).bind(&epoch).bind(&session).bind(&user.id).bind(&review).bind(now_ms()).bind(&body.request_id)
        .execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"id":id})))
}
