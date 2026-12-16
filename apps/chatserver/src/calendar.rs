//! One reviewed meeting, one Google grant. Only a hash of the state goes in
//! Postgres. Neither the OAuth code nor any Google token is written to disk.
use crate::{
    St,
    auth::{page_with, require_user},
    error::{Result, bad, forbidden, http},
    util::{hash_token, now_ms, random_token},
};
use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::Response,
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::hmac;
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

const TTL: i64 = 600_000;
const SCOPE: &str = "https://www.googleapis.com/auth/calendar.events.owned";
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    name: String,
    #[serde(default)]
    agenda: String,
    link: String,
    revision: String,
    starts_at: i64,
    duration_minutes: i64,
    attendees: Vec<String>,
    #[serde(rename = "request_id")]
    request_id: String,
    confirm: bool,
}
#[derive(Deserialize)]
pub struct Poll {
    request_id: String,
}

fn uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, c)| {
            if [8, 13, 18, 23].contains(&i) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}

fn validate(d: &Draft, origin: &str, user: &str, now: i64) -> bool {
    let prefix = format!("{origin}/meet/{user}/");
    d.confirm
        && d.link.strip_prefix(&prefix).is_some_and(uuid)
        && uuid(&d.revision)
        && uuid(&d.request_id)
        && !d.name.trim().is_empty()
        && d.name.len() <= 600
        && !d.name.chars().any(char::is_control)
        && d.agenda.chars().count() <= 500
        && !d.agenda.chars().any(|c| c.is_control() && !matches!(c, '\t' | '\r' | '\n'))
        && d.starts_at > now
        && d.starts_at < 253401300000000
        && (5..=720).contains(&d.duration_minutes)
        && d.attendees.len() <= 40
        && d.attendees.iter().all(|s| {
            s.len() <= 254
                && s.contains('@')
                && !s
                    .chars()
                    .any(|c| c.is_control() || c.is_whitespace() || "<>,;".contains(c))
        })
}

// Recreate the verifier on the server without retaining it between requests.
fn verifier(secret: &str, state: &str) -> String {
    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    URL_SAFE_NO_PAD.encode(hmac::sign(&key, state.as_bytes()).as_ref())
}

pub async fn begin(
    State(st): State<St>,
    headers: HeaderMap,
    Json(d): Json<Draft>,
) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    if !st.cfg.google_ready() || (!st.cfg.secure_cookie() && !st.cfg.dev_login) {
        return Err(bad("Use the Google Calendar draft on this server."));
    }
    let now = now_ms();
    if user.role == "viewer" || !validate(&d, &st.cfg.public_url, &user.id, now) {
        return Err(forbidden(
            "Review a future meeting from your own ChatForm link first.",
        ));
    }
    let state = format!("calendar_{}", random_token());
    let mut url =
        url::Url::parse(&st.cfg.google_auth_url).map_err(|_| bad("Google is unavailable."))?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier(
        st.cfg.google_client_secret.as_deref().unwrap_or_default(),
        &state,
    )));
    url.query_pairs_mut()
        .append_pair(
            "client_id",
            st.cfg.google_client_id.as_deref().unwrap_or_default(),
        )
        .append_pair(
            "redirect_uri",
            &format!("{}/auth/google/callback", st.cfg.public_url),
        )
        .append_pair("response_type", "code")
        .append_pair("scope", &format!("openid email {SCOPE}"))
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state)
        .append_pair("prompt", "consent select_account");
    sqlx::query("delete from meeting_consents where expires_at < $1")
        .bind(now)
        .execute(&st.db)
        .await?;
    let (start, end): (String, String) = sqlx::query_as(
        r#"select
      to_char(to_timestamp($1::bigint / 1000.0) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      to_char(to_timestamp($2::bigint / 1000.0) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')"#,
    )
    .bind(d.starts_at)
    .bind(d.starts_at + d.duration_minutes * 60_000)
    .fetch_one(&st.db)
    .await?;
    let event = json!({
      "id":hash_token(&format!("meeting:{}:{}",d.link,d.revision)),
      "summary":d.name, "location":d.link,
      "description":format!("{}Sign in to ChatForm and wait for the host to admit you. {}",
        if d.agenda.trim().is_empty() { String::new() } else {
          format!("{}\n\n", d.agenda.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;"))
        },d.link),
      "start":{"dateTime":start}, "end":{"dateTime":end},
      "guestsCanInviteOthers":false,
      "attendees":d.attendees.iter().map(|s|json!({"email":s})).collect::<Vec<_>>(),
    });
    // A fresh attempt voids older outstanding grants for this host.
    let mut tx = st.db.begin().await?;
    sqlx::query("select id from users where id=$1 for update")
        .bind(&user.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("update meeting_consents set event=null,result='expired' where actor=$1 and result='pending'").bind(&user.id).execute(&mut *tx).await?;
    let added=sqlx::query("insert into meeting_consents(actor,request_id,state_hash,expires_at,event) values($1,$2,$3,$4,$5) on conflict do nothing")
        .bind(&user.id).bind(d.request_id).bind(hash_token(&state)).bind(now+TTL).bind(event).execute(&mut *tx).await?;
    if added.rows_affected() == 0 {
        return Err(http(
            StatusCode::CONFLICT,
            "Check the earlier calendar request.",
        ));
    }
    tx.commit().await?;
    Ok(Json(json!({"url":url.as_str()})))
}

pub async fn status(
    State(st): State<St>,
    headers: HeaderMap,
    Json(p): Json<Poll>,
) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let value: Option<String> = sqlx::query_scalar(
        "select result from meeting_consents where actor=$1 and request_id=$2 and expires_at>$3",
    )
    .bind(&user.id)
    .bind(p.request_id)
    .bind(now_ms())
    .fetch_optional(&st.db)
    .await?;
    Ok(Json(
        json!({"result":value.as_deref().unwrap_or("expired")}),
    ))
}

pub async fn complete(st: &St, state: &str, code: Option<&str>) -> Result<Response> {
    let key = hash_token(state);
    let mut tx = st.db.begin().await?;
    let row:Option<(Value,String)>=sqlx::query_as("select c.event,u.email from meeting_consents c join users u on c.actor=u.id where c.state_hash=$1 and c.expires_at>$2 and c.result='pending' for update of c")
        .bind(&key).bind(now_ms()).fetch_optional(&mut *tx).await?;
    let Some((event, email)) = row else {
        return Ok(page_with(
            StatusCode::BAD_REQUEST,
            "This approval expired",
            "Return to the meeting to check its status.",
        ));
    };
    sqlx::query("update meeting_consents set event=null,result='working' where state_hash=$1")
        .bind(&key)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    let result = match code {
        Some(c) if crate::access::allowed(st, &email).await => insert(st, c, state, &email, &event)
            .await
            .unwrap_or("failed"),
        _ => "declined",
    };
    sqlx::query("update meeting_consents set result=$1 where state_hash=$2")
        .bind(result)
        .bind(key)
        .execute(&st.db)
        .await?;
    let (title, message) = match result {
        "sent" => ("Meeting saved", "Return to Foundation to continue."),
        "declined" => ("Calendar access declined", "No event was created."),
        "wrong" => (
            "Use your ChatForm account",
            "Return to Foundation and choose the matching Google account.",
        ),
        "uncertain" => (
            "Check Google Calendar",
            "The event may already be on your calendar. Check before sending again.",
        ),
        _ => (
            "Calendar unavailable",
            "Return to Foundation and open the Google Calendar draft to review it yourself.",
        ),
    };
    Ok(page_with(StatusCode::OK, title, message))
}

async fn insert(
    st: &St,
    code: &str,
    state: &str,
    email: &str,
    event: &Value,
) -> Option<&'static str> {
    let secret = st.cfg.google_client_secret.as_deref()?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .ok()?;
    let tokens: Value = client
        .post(&st.cfg.google_token_url)
        .form(&[
            ("code", code),
            ("client_id", st.cfg.google_client_id.as_deref()?),
            ("client_secret", secret),
            (
                "redirect_uri",
                &format!("{}/auth/google/callback", st.cfg.public_url),
            ),
            ("code_verifier", &verifier(secret, state)),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;
    if !tokens["scope"]
        .as_str()?
        .split_whitespace()
        .any(|v| v == SCOPE)
    {
        return None;
    }
    let access = tokens["access_token"].as_str()?;
    let who: Value = client
        .get(&st.cfg.google_userinfo_url)
        .bearer_auth(access)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;
    if who["email_verified"] != true || !who["email"].as_str()?.eq_ignore_ascii_case(email) {
        return Some("wrong");
    }
    let url = if !st.cfg.on_vercel
        && st.cfg.dev_login
        && st.cfg.google_token_url.starts_with("http://127.0.0.1:")
    {
        format!("{}/events", st.cfg.google_token_url.strip_suffix("/token")?)
    } else {
        "https://www.googleapis.com/calendar/v3/calendars/primary/events".to_string()
    };
    let Ok(response) = client
        .post(url)
        .query(&[("sendUpdates", "all")])
        .bearer_auth(access)
        .json(event)
        .send()
        .await
    else {
        return Some("uncertain");
    };
    Some(match response.status().as_u16() {
        200..=299 => "sent",
        409 | 500..=599 => "uncertain",
        _ => "failed",
    })
}
