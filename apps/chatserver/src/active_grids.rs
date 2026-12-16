//! Today's live Grids. Derive counts directly from the leased seats, without opening a
//! single Grid document. Never send the roster, session identifiers, or meeting content.
use super::*;
use axum::{http::header, response::IntoResponse};

/// GET /api/grids/active. A Grid opens at the Huddle with the most invited agents,
/// then the most joined devices. A second window watching a call is not a participant.
pub async fn list(State(st): State<St>, headers: HeaderMap) -> Result<Response> {
    let user = require_user(&st, &headers).await?;
    // Same access rule as visible_on, inside the query so a membership change and the
    // roster are read at the same snapshot. A stale function can leave a row behind.
    let rows: Vec<(Value,)> = sqlx::query_as(
        "with live as materialized (
            select b.id, b.name, h.portal, h.started_at, jsonb_array_length(h.helpers) agents,
                   (select count(*) from jsonb_array_elements(h.peers) p
                    where p->'wire'->'sending' = 'true'::jsonb and (p->>'seen')::bigint > $3) devices
            from grid_huddles h join grid_boards b on b.id=h.board_id and b.epoch=h.epoch
            where h.session_id is not null and b.archived_at is null
              and ($1 or not b.restricted or exists (
                    select 1 from grid_members m where m.board_id=b.id and m.email=$2))
        )
        select jsonb_build_object(
            'board', id, 'name', name,
            'portal', (array_agg(portal order by agents desc, devices desc, started_at desc, portal))[1],
            'huddles', count(*), 'devices', sum(devices), 'agents', sum(agents))
        from live where devices > 0 group by id, name
        order by sum(agents) desc, sum(devices) desc, name, id",
    )
    .bind(user.role == "admin")
    .bind(user.email.to_lowercase())
    .bind(now_ms() - huddles::EXPIRED_MS)
    .fetch_all(&st.db)
    .await?;
    let grids: Vec<_> = rows.into_iter().map(|(v,)| v).collect();
    Ok(([(header::CACHE_CONTROL, "private, no-store")], Json(json!({ "grids": grids }))).into_response())
}
