//! A review host retries its own invitations on a fresh peer ID. At the owner's
//! request, renew just this peer on its next normal handoff. Never create seats,
//! start a host, infer the roster from a Grid, or replay a prompt here.
use super::*;

#[derive(Deserialize)]
pub struct Request {
    portal: String,
    request_id: String,
}

// A completed invitation writes one greeting and one helper in the same transaction.
// A dismissal leaves the greeting behind. Only offer a retry at that initial stage,
// before any discussion, and never after the owner has started a different call.
pub(in crate::grids) fn restore_offer(peer: &Value, helpers: &Value, lines: &Value) -> Option<String> {
    let wire = &peer["wire"];
    let id = wire["id"].as_str()?;
    let helpers = helpers.as_array()?;
    let lines = lines.as_array()?;
    if !id_ok(id)
        || wire["reviewHost"] != true
        || wire["sending"] != true
        || peer["binding"].as_str()?.is_empty()
        || peer["restore_review"] == false
        || helpers.len() >= 3
        || helpers.len() != lines.len()
    {
        return None;
    }
    for (helper, line) in helpers.iter().zip(lines) {
        let name = helper["name"].as_str()?;
        if helper["hostPeer"] != id
            || !helper["council"].is_object()
            || !id_ok(helper["invitation"].as_str()?)
            || line["source"] != "agent"
            || line["speaker"] != name
            || !line["replyTo"].is_null()
            || !line["cardId"].is_null()
            || line["text"] != council_turn::greeting(name)
        {
            return None;
        }
    }
    // An idempotency key, not a credential. The caller must still own the review.
    Some(crate::util::hash_token(&format!("restore:{id}")))
}

fn changed() -> Error {
    http(StatusCode::CONFLICT, "This review changed. Check Active Grids again.")
}

pub async fn request(
    State(st): State<St>,
    headers: HeaderMap,
    Path(board): Path<String>,
    Json(body): Json<Request>,
) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    if !id_ok(&board) || !id_ok(&body.portal) || !id_ok(&body.request_id) {
        return Err(bad("A Grid, Huddle and request ID are required."));
    }
    let mut tx = st.db.begin().await?;
    let epoch: String = sqlx::query_scalar("select epoch from grid_boards where id=$1 and archived_at is null for update")
        .bind(&board)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| not_found("No such grid"))?;
    if !visible_on(&mut *tx, &user, &board).await? {
        return Err(not_found("No such grid"));
    }
    require_writer(role_on(&mut *tx, &user, &board).await?, "this grid")?;
    let (doc, _) = read_grid(&mut *tx, &board).await?.ok_or_else(|| not_found(REMOVED))?;
    panel(&doc, &body.portal)?;
    let (mut peers, helpers, lines): (DbJson<Vec<Peer>>, Value, Value) = sqlx::query_as(
        "select peers,helpers,lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3
         and session_id is not null for update",
    )
    .bind(&board)
    .bind(&epoch)
    .bind(&body.portal)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(changed)?;
    let cutoff = now_ms() - EXPIRED_MS;
    let mut senders = peers.iter_mut().filter(|p| p.sending() && p.seen > cutoff);
    let host = senders.next().ok_or_else(changed)?;
    if senders.next().is_some()
        || host.wire["userId"] != user.id
        || restore_offer(&json!(host), &helpers, &lines).as_deref() != Some(body.request_id.as_str())
    {
        return Err(changed());
    }
    if host.restore_review.is_none() {
        host.restore_review = Some(true);
        sqlx::query("update grid_huddles set peers=$4 where board_id=$1 and epoch=$2 and portal=$3")
            .bind(&board)
            .bind(&epoch)
            .bind(&body.portal)
            .bind(peers)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({"pending":true})))
}

// The Grid and the room are already locked. take_over matched this exact authenticated
// session, review instance and Grid epoch. Recheck the live room before spending the request.
pub(super) async fn renew(
    tx: &mut sqlx::PgConnection,
    room: &Room,
    roster: &mut Roster,
    arriving: &Peer,
    user: &User,
    events: &mut Vec<Value>,
) -> Result<bool> {
    let solo = roster.peers.iter().filter(|p| p.sending()).count() == 1;
    let Some(host) = roster.peers.iter_mut().find(|p| p.owner() == arriving.owner() && p.restore_review == Some(true)) else {
        return Ok(false);
    };
    let offered = json!(host);
    host.restore_review = Some(false);
    if !solo || roster.session_id.is_none()
        || host.wire["userId"] != user.id
        || !visible_on(&mut *tx, user, &room.board).await?
        || role_on(&mut *tx, user, &room.board).await? == Role::Viewer
    {
        return Ok(false);
    }
    let (mut helpers, lines): (Value, Value) = sqlx::query_as(
        "select helpers,lines from grid_huddles where board_id=$1 and epoch=$2 and portal=$3",
    )
    .bind(&room.board)
    .bind(&room.epoch)
    .bind(&room.portal)
    .fetch_one(&mut *tx)
    .await?;
    if restore_offer(&offered, &helpers, &lines).is_none() {
        return Ok(false);
    }

    // Only the old review peer's helpers are present. The host will resend its original
    // invitation IDs, so the normal invite handler skips confirmed seats without greeting twice.
    let prior = host.id().to_owned();
    host.wire["id"] = json!(arriving.id());
    host.restore_review = None;
    events.push(room.packet(json!({"t":"peer-left","id":prior}), Some(arriving.id())));
    events.push(room.packet(host.event("peer-joined"), Some(arriving.id())));
    if let Some(seats) = helpers.as_array_mut().filter(|a| !a.is_empty()) {
        for seat in seats {
            seat["hostPeer"] = json!(arriving.id());
        }
        sqlx::query("update grid_huddles set helpers=$4 where board_id=$1 and epoch=$2 and portal=$3")
            .bind(&room.board)
            .bind(&room.epoch)
            .bind(&room.portal)
            .bind(&helpers)
            .execute(&mut *tx)
            .await?;
        events.push(room.packet(json!({"t":"agents","agents":helpers}), Some(arriving.id())));
    }
    Ok(true)
}
