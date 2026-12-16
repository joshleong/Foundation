//! A team section across ChatForm instances. Only active peers and saved notes live here.
//! The existing direct socket carries WebRTC negotiation. A room UUID grants no access.
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    St,
    auth::{User, require_user},
    error::{Result, bad, forbidden, http},
    util::now_ms,
};

const TIMEOUT_MS: i64 = 14_000;
const SEATS: usize = 6;

fn uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == b'-',
            _ => c.is_ascii_hexdigit(),
        })
}

fn team(email: &str, local: bool) -> bool {
    let Some((account, domain)) = email.trim().split_once('@') else {
        return false;
    };
    !account.is_empty()
        && (domain.eq_ignore_ascii_case("formindustries.co")
            || (local && domain.eq_ignore_ascii_case("normal.dev")))
}

async fn member(st: &St, headers: &HeaderMap, room: &str) -> Result<User> {
    let user = require_user(st, headers).await?;
    let local = st.cfg.dev_login
        && !st.cfg.on_vercel
        && url::Url::parse(&st.cfg.public_url)
            .is_ok_and(|u| matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")));
    if !team(&user.email, local) || !crate::access::allowed(st, &user.email).await {
        return Err(forbidden(
            "Sign in with a Form Industries account to open this section.",
        ));
    }
    if !uuid(room) {
        return Err(bad("Invalid meeting section."));
    }
    Ok(user)
}

/// A single database snapshot keeps every instance in sync. No session data or email leaves the server.
async fn snapshot(st: &St, room: &str, user: &User) -> Result<Response> {
    let (peers, lines, me) = sqlx::query_as::<_, (Value, Value, Value)>(
        r#"select
          coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id',u.id, 'name',u.name, 'clientId',p.client_id, 'mic',p.mic, 'cam',p.cam, 'portal',p.portal, 'picture',u.meeting_picture
          )) order by p.joined_at,u.id)
            from section_presence p join users u on u.id=p.user_id
            where p.room=$1 and p.seen_at>$2), '[]'::jsonb),
          coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'id',n.id::text, 'at',n.created_at, 'name',u.name, 'text',n.body, 'picture',u.meeting_picture
          )) order by n.id)
            from (select * from section_notes where room=$1 order by id desc limit 200) n
            join users u on u.id=n.user_id), '[]'::jsonb),
          (select jsonb_strip_nulls(jsonb_build_object('id',id,'name',name,'picture',meeting_picture)) from users where id=$3)"#,
    )
    .bind(room)
    .bind(now_ms() - TIMEOUT_MS)
    .bind(&user.id)
    .fetch_one(&st.db)
    .await?;
    Ok((
        [(header::CACHE_CONTROL, "private, no-store")],
        Json(json!({
            "me": me, "peers":peers, "lines":lines
        })),
    )
        .into_response())
}

/// Return only the display fields for invited team addresses, by position.
/// Neither a full directory nor the invite list enters the section feed.
pub async fn profiles(
    State(st): State<St>,
    headers: HeaderMap,
    Path(room): Path<String>,
    Json(emails): Json<Vec<String>>,
) -> Result<Response> {
    member(&st, &headers, &room).await?;
    if emails.len() > 40 || emails.iter().any(|e| e.len() > 254 || !team(e, false)) {
        return Err(bad("Use Form Industries addresses from this invitation."));
    }
    let rows = sqlx::query_scalar::<_, Value>(
        "select jsonb_strip_nulls(jsonb_build_object('index',item.n-1,'id',u.id,'name',u.name,'picture',u.meeting_picture))
         from unnest($1::text[]) with ordinality as item(email,n) join users u on u.email=lower(item.email)"
    ).bind(&emails).fetch_all(&st.db).await?;
    Ok(([(header::CACHE_CONTROL, "private, no-store")], Json(rows)).into_response())
}

pub async fn read(
    State(st): State<St>,
    headers: HeaderMap,
    Path(room): Path<String>,
) -> Result<Response> {
    let user = member(&st, &headers, &room).await?;
    snapshot(&st, &room.to_ascii_lowercase(), &user).await
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    Joined,
    Leave,
    Watch,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Portal {
    x: f64,
    y: f64,
}

impl Portal {
    fn normalized(&self) -> Result<Value> {
        if !self.x.is_finite() || !self.y.is_finite() {
            return Err(bad("Invalid portal position."));
        }
        Ok(json!({"x":self.x.clamp(0., 1.), "y":self.y.clamp(0., 1.)}))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Presence {
    client_id: String,
    state: Mode,
    #[serde(default)]
    mic: bool,
    #[serde(default)]
    cam: bool,
    portal: Option<Portal>,
}

pub async fn presence(
    State(st): State<St>,
    headers: HeaderMap,
    Path(room): Path<String>,
    Json(body): Json<Presence>,
) -> Result<Response> {
    let user = member(&st, &headers, &room).await?;
    if !uuid(&body.client_id) {
        return Err(bad("Invalid meeting client."));
    }
    let room = room.to_ascii_lowercase();
    let client = body.client_id.to_ascii_lowercase();
    match body.state {
        Mode::Watch => {}
        Mode::Leave => {
            sqlx::query(
                "delete from section_presence where room=$1 and user_id=$2 and client_id=$3",
            )
            .bind(&room)
            .bind(&user.id)
            .bind(&client)
            .execute(&st.db)
            .await?;
        }
        Mode::Joined => {
            let portal = body.portal.map(|p| p.normalized()).transpose()?;
            // Serialize admission for this room across instances. A concurrent seventh join must see the sixth.
            let mut tx = st.db.begin().await?;
            sqlx::query("select pg_advisory_xact_lock(4421, hashtext($1))")
                .bind(&room)
                .execute(&mut *tx)
                .await?;
            let now = now_ms();
            sqlx::query("delete from section_presence where seen_at <= $1")
                .bind(now - TIMEOUT_MS)
                .execute(&mut *tx)
                .await?;
            let active = sqlx::query_as::<_, (String, String)>(
                "select user_id,client_id from section_presence where room=$1",
            )
            .bind(&room)
            .fetch_all(&mut *tx)
            .await?;
            if active
                .iter()
                .any(|(id, c)| (id == &user.id) != (c == &client))
            {
                return Err(http(
                    StatusCode::CONFLICT,
                    "Leave the other meeting window or wait 14 seconds before joining.",
                ));
            }
            if active.len() >= SEATS && !active.iter().any(|(id, _)| id == &user.id) {
                return Err(http(
                    StatusCode::CONFLICT,
                    "All six places in this meeting are taken.",
                ));
            }
            sqlx::query(
                "insert into section_presence(room,user_id,client_id,joined_at,seen_at,mic,cam,portal) values($1,$2,$3,$4,$4,$5,$6,$7)
                 on conflict(room,user_id) do update set seen_at=$4,mic=$5,cam=$6,portal=$7",
            ).bind(&room).bind(&user.id).bind(&client).bind(now).bind(body.mic).bind(body.cam).bind(portal)
                .execute(&mut *tx).await?;
            tx.commit().await?;
        }
    }
    snapshot(&st, &room, &user).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Note {
    #[serde(rename = "clientId")]
    client_id: String,
    request_id: String,
    text: String,
}

pub async fn notes(
    State(st): State<St>,
    headers: HeaderMap,
    Path(room): Path<String>,
    Json(body): Json<Note>,
) -> Result<Response> {
    let user = member(&st, &headers, &room).await?;
    let text = body.text.trim();
    if !uuid(&body.request_id)
        || !uuid(&body.client_id)
        || text.is_empty()
        || text.contains('\0')
        || text.chars().count() > 2000
    {
        return Err(bad(
            "Send a request ID and a note between 1 and 2000 characters.",
        ));
    }
    let room = room.to_ascii_lowercase();
    let now = now_ms();
    let joined = sqlx::query_scalar::<_, bool>(
        "with active as (select user_id from section_presence where room=$1 and user_id=$2 and seen_at>$3 and client_id=$7),
          saved as (insert into section_notes(room,user_id,request_id,body,created_at)
            select $1,user_id,$4,$5,$6 from active on conflict(room,user_id,request_id) do nothing)
         select exists(select 1 from active)",
    ).bind(&room).bind(&user.id).bind(now - TIMEOUT_MS).bind(body.request_id.to_ascii_lowercase()).bind(text).bind(now)
        .bind(body.client_id.to_ascii_lowercase())
        .fetch_one(&st.db).await?;
    if !joined {
        return Err(forbidden("Join this meeting before adding a note."));
    }
    snapshot(&st, &room, &user).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn section_accounts_and_fields() {
        assert!(team("fixture@FORMINDUSTRIES.CO", false));
        assert!(!team("fixture@formindustries.co.invalid", false));
        assert!(!team("fixture@normal.dev", false));
        assert!(team("fixture@normal.dev", true));
        assert!(uuid("00000000-0000-4000-8000-000000000001"));
        assert!(!uuid("00000000-0000-4000-80000000000000001"));
        assert_eq!(
            Portal { x: -2., y: 3. }.normalized().unwrap(),
            json!({"x":0., "y":1.})
        );
        assert!(Portal { x: f64::NAN, y: 1. }.normalized().is_err());
    }
}
