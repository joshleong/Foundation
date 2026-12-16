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
    // Pick the destination before looking up its recap. Apply the same 30-save
    // window as huddle_history::list before filtering to the featured portal.
    // Prefer the live session. Keep an earlier save under a separate key so older
    // desktops never show it as current. Only expand the chosen save's lines.
    let rows: Vec<(Value, Option<Value>)> = sqlx::query_as(
        "with live as materialized (
            select b.id, b.name, h.epoch, h.portal, h.session_id, h.started_at,
                   jsonb_array_length(h.helpers) agents,
                   (select count(*) from jsonb_array_elements(h.peers) p
                    where p->'wire'->'sending' = 'true'::jsonb and (p->>'seen')::bigint > $3) devices
            from grid_huddles h join grid_boards b on b.id=h.board_id and b.epoch=h.epoch
            where h.session_id is not null and b.archived_at is null
              and ($1 or not b.restricted or exists (
                    select 1 from grid_members m where m.board_id=b.id and m.email=$2))
        ), featured as (
            select distinct on (id) id, name, epoch, portal, session_id, devices, agents,
                   count(*) over w huddles, sum(agents) over w total_agents, sum(devices) over w total_devices
            from live where devices > 0
            window w as (partition by id)
            order by id, agents desc, devices desc, started_at desc, portal
        )
        select jsonb_build_object(
            'board', g.id, 'name', g.name, 'portal', g.portal,
            'huddles', g.huddles, 'devices', g.total_devices, 'agents', g.total_agents)
            || case when r.id is null then '{}'::jsonb else jsonb_build_object(
                case when r.current_call then 'review' else 'previousReview' end, (
                select jsonb_build_object(
                    'id', r.id, 'savedAt', r.saved_at,
                    'at', case when r.lines #>> '{-1,source}' = 'agent'
                                and r.lines #>> '{-2,source}' <> 'agent'
                               then r.lines #> '{-2,at}' else r.lines #> '{-1,at}' end,
                    'replies', count(*), 'cards', count(distinct line->>'cardId'))
                from jsonb_array_elements(r.lines) line where line->>'source' = 'agent'
            )) end,
            case when g.devices=1 and g.agents<3 then (
                select jsonb_build_array(p,h.helpers,h.lines)
                from grid_huddles h, lateral jsonb_array_elements(h.peers) p
                where h.board_id=g.id and h.epoch=g.epoch and h.portal=g.portal and h.session_id=g.session_id
                  and p->'wire'->'reviewHost'='true'::jsonb and p->'wire'->'sending'='true'::jsonb
                  and p->'wire'->>'userId'=$4 and (p->>'seen')::bigint>$3
                  and jsonb_array_length(h.lines)=g.agents
            ) end
        from featured g
        left join lateral (
            select review->>'id' id, saved_at, review->'lines' as lines, session_id=g.session_id as current_call
            from (
                select session_id, saved_by, saved_at, review from grid_huddle_history
                where board_id=g.id and epoch=g.epoch
                order by saved_at desc, session_id, saved_by limit 30
            ) recent
            where review->>'huddle_id'=g.portal and review->'lines'->0 is not null
            order by current_call desc, saved_at desc, session_id, saved_by limit 1
        ) r on true
        order by g.total_agents desc, g.total_devices desc, g.name, g.id",
    )
    .bind(user.role == "admin")
    .bind(user.email.to_lowercase())
    .bind(now_ms() - huddles::EXPIRED_MS)
    .bind(&user.id)
    .fetch_all(&st.db)
    .await?;
    let mut grids = Vec::with_capacity(rows.len());
    for (mut grid, candidate) in rows {
        // Only show an action to the owner of a quiet review. Keep the private
        // seat, helper keys and greetings out of the response, even for them.
        if let Some(c) = candidate
            && let Some(id) = huddles::restore_offer(&c[0], &c[1], &c[2])
            && let Some(board) = grid["board"].as_str()
            && board_role(&st, &user, board).await? != Role::Viewer
        {
            grid["restore"] = json!({"id":id, "pending":c[0]["restore_review"] == true});
        }
        grids.push(grid);
    }
    Ok(([(header::CACHE_CONTROL, "private, no-store")], Json(json!({ "grids": grids }))).into_response())
}
