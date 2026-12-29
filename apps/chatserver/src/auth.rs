//! Accounts: who a request is, and how a person signs in.
//!
//! - **Google**, with the company's own OAuth client (GOOGLE_CLIENT_ID/SECRET), returning to
//!   `<public url>/auth/google/callback`. Google must verify an address on CHATFORM_ALLOWLIST or approved by an admin. Someone new
//!   arrives as a member, the CHATFORM_ADMIN_EMAILS as admins. The sign-in's state is bound to the browser (a cookie)
//!   and to this server (its hash, kept ten minutes, used once).
//! - **Dev login** (email alone) only off Vercel, with CHATFORM_DEV_LOGIN=1, from this computer: local runs and tests.
//! - **A session** is a random token: the browser holds it in an HttpOnly cookie, an app as a bearer it keeps itself.
//!   The server keeps only its SHA-256. It never travels in a URL: a socket opened from another origin takes a
//!   one-time ticket (30 s, hashed, for one path).
//! - **The cookie only from this server's pages**: a write or a socket signed in by the cookie must come from an
//!   allowed origin (Origin, or Sec-Fetch-Site same-origin when there's none). A bearer is never sent by a browser on
//!   its own, so a bearer request needs no Origin.

use std::net::SocketAddr;

use axum::{
    Json,
    extract::{ConnectInfo, Query, Request, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Redirect, Response},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    signin_page::Tone,
    St,
    error::{Error, Result, bad, forbidden, http},
    util::{color_for, hash_token, new_id, now_ms, random_token},
};

pub const COOKIE: &str = "chatform_session";
/// what of ChatForm this server has; a client leaves the rest out (huddles, agents, portals… stay on Foundation's own)
pub const FEATURES: [&str; 11] = ["channels", "direct", "threads", "reactions", "search", "files", "pins", "previews", "mentions", "where", "reach"];
const STATE_COOKIE: &str = "chatform_oauth";
const SESSION_DAYS: i64 = 30;
const TICKET_MS: i64 = 30_000;

#[derive(Clone, Debug, Serialize, sqlx::FromRow)]
pub struct User {
    pub id: String,
    pub email: String,
    pub name: String,
    pub color: String,
    pub role: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AuthKind {
    Bearer,
    Cookie,
}

pub fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    for h in headers.get_all(header::COOKIE) {
        let Ok(s) = h.to_str() else { continue };
        for part in s.split(';') {
            let mut kv = part.trim().splitn(2, '=');
            if kv.next() == Some(name)
                && let Some(v) = kv.next()
                    && !v.is_empty() {
                        return Some(v.to_string());
                    }
        }
    }
    None
}

pub fn bearer(headers: &HeaderMap) -> Option<String> {
    let v = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let t = v.strip_prefix("Bearer ").or_else(|| v.strip_prefix("bearer "))?.trim();
    (!t.is_empty()).then(|| t.to_string())
}

pub async fn user_by_token(st: &St, token: &str) -> Result<Option<User>> {
    Ok(sqlx::query_as::<_, User>("select u.id, u.email, u.name, u.color, u.role from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > $2")
        .bind(hash_token(token))
        .bind(now_ms())
        .fetch_optional(&st.db)
        .await?)
}

pub async fn user_from(st: &St, headers: &HeaderMap) -> Result<Option<(User, AuthKind)>> {
    if let Some(t) = bearer(headers) {
        return Ok(user_by_token(st, &t).await?.map(|u| (u, AuthKind::Bearer)));
    }
    if let Some(t) = cookie_value(headers, COOKIE) {
        return Ok(user_by_token(st, &t).await?.map(|u| (u, AuthKind::Cookie)));
    }
    Ok(None)
}

/// the session this request presents, as `sessions` keeps it (its hash): what a socket opened by it lives under
pub fn session_hash(headers: &HeaderMap) -> Option<String> {
    bearer(headers).or_else(|| cookie_value(headers, COOKIE)).map(|t| hash_token(&t))
}

/// Is a socket's person still who they were when it opened: the account as it is now, or `None` when the session
/// the socket was opened with has ended (signed out, expired) or the account is gone. A socket is asked this as it
/// lives (ws.rs, grids.rs): what it was allowed when it opened is not what it is allowed for good.
pub async fn still_signed_in(st: &St, user_id: &str, session: Option<&str>) -> Result<Option<User>> {
    let Some(session) = session else { return Ok(None) };
    Ok(sqlx::query_as::<_, User>("select u.id, u.email, u.name, u.color, u.role from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.user_id = $2 and s.expires_at > $3")
        .bind(session)
        .bind(user_id)
        .bind(now_ms())
        .fetch_optional(&st.db)
        .await?)
}

pub async fn require_user(st: &St, headers: &HeaderMap) -> Result<User> {
    match user_from(st, headers).await? {
        Some((u, _)) => Ok(u),
        None => Err(http(StatusCode::UNAUTHORIZED, "Sign in first.")),
    }
}

/// does this request say it comes from one of the pages allowed to use the cookie
pub fn origin_allowed(st: &St, headers: &HeaderMap) -> bool {
    match headers.get(header::ORIGIN).and_then(|o| o.to_str().ok()) {
        Some(o) => st.cfg.allowed_origins().iter().any(|a| a == o),
        None => matches!(headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()), Some("same-origin") | Some("none")),
    }
}

/// a write or a socket signed in by the cookie must come from an allowed page (cross-site forgery, socket hijacking)
pub async fn cookie_origin_guard(State(st): State<St>, req: Request, next: Next) -> Response {
    let safe = matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    let upgrade = req.headers().get(header::UPGRADE).is_some();
    let by_cookie = bearer(req.headers()).is_none() && cookie_value(req.headers(), COOKIE).is_some();
    // these pages' forms come with Origin "null" and carry their own proof: the press on the app sign-in's page
    // (app_signin::confirm), and the way out of the emails, which its own key opens and the cookie doesn't (reach::off)
    let own_check = req.uri().path().starts_with("/auth/app/confirm/") || req.uri().path() == "/api/chat/reach/off";
    if (!safe || upgrade) && by_cookie && !own_check && !origin_allowed(&st, req.headers()) {
        return forbidden("A page elsewhere can't use your ChatForm sign-in. Open ChatForm itself.").into_response();
    }
    next.run(req).await
}

fn session_cookie(st: &St, token: &str, max_age: i64) -> HeaderValue {
    let secure = if st.cfg.secure_cookie() { "; Secure" } else { "" };
    HeaderValue::from_str(&format!("{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}")).expect("cookie")
}

pub async fn create_session(st: &St, user: &User, kind: &str) -> Result<String> {
    let token = random_token();
    let now = now_ms();
    let insert = sqlx::query("insert into sessions (token_hash, user_id, kind, created_at, expires_at) values ($1, $2, $3, $4, $5)")
        .bind(hash_token(&token))
        .bind(&user.id)
        .bind(kind)
        .bind(now)
        .bind(now + SESSION_DAYS * 86_400_000);
    if st.cfg.allowed(&user.email) {
        insert.execute(&st.db).await?;
    } else {
        // A grant may have ended while a desktop waited for its browser confirmation.
        let mut tx = st.db.begin().await?;
        crate::access::require_grant(st, &mut tx, user).await?;
        insert.execute(&mut *tx).await?;
        tx.commit().await?;
    }
    Ok(token)
}

/// the person with this verified address, made on first sign-in (a member, or an admin if listed)
pub async fn upsert_user(st: &St, email: &str, name: &str) -> Result<User> {
    let email = email.trim().to_lowercase();
    let name = if name.trim().is_empty() { email.split('@').next().unwrap_or("someone").to_string() } else { name.trim().chars().take(80).collect() };
    let role = if st.cfg.is_admin_email(&email) { "admin" } else { "member" };
    let u = sqlx::query_as::<_, User>(
        "insert into users (id, email, name, color, role, created_at) values ($1, $2, $3, $4, $5, $6)
         on conflict (email) do update set name = excluded.name, role = case when excluded.role = 'admin' then 'admin' else users.role end
         returning id, email, name, color, role",
    )
    .bind(new_id("u"))
    .bind(&email)
    .bind(&name)
    .bind(color_for(&email))
    .bind(role)
    .bind(now_ms())
    .fetch_one(&st.db)
    .await?;
    Ok(u)
}

// The meeting view shows only an authenticated Google profile picture. A user
// supplied image URL must never cause requests to an arbitrary server.
fn google_picture(value: &str) -> bool {
    value.len() <= 2048 && value.starts_with("https://lh3.googleusercontent.com/") &&
        url::Url::parse(value).is_ok_and(|u| u.host_str() == Some("lh3.googleusercontent.com") &&
            u.username().is_empty() && u.password().is_none() && u.fragment().is_none())
}

pub async fn update_picture(st: &St, id: &str, info: &Value) -> Result<()> {
    let picture = info.get("picture").and_then(Value::as_str).filter(|s| google_picture(s));
    sqlx::query("update users set meeting_picture=$1 where id=$2 and meeting_picture is distinct from $1")
        .bind(picture).bind(id).execute(&st.db).await?;
    Ok(())
}

#[test]
fn google_photos_only() {
    assert!(google_picture("https://lh3.googleusercontent.com/a/avatar=s96-c"));
    assert!(!google_picture("https://lh3.googleusercontent.com.invalid/avatar"));
    assert!(!google_picture("https://lh3.googleusercontent.com@other.invalid/avatar"));
    assert!(!google_picture("http://lh3.googleusercontent.com/avatar"));
}

pub async fn config_route(State(st): State<St>) -> Json<Value> {
    Json(json!({
        "google": st.cfg.google_ready(),
        "devLogin": st.cfg.dev_login,
        "provider": "google",
        "hosted": st.cfg.on_vercel,
        // an app can sign in here (app_signin.rs), and what of ChatForm this server has
        "app": st.cfg.google_ready(),
        // Foundation's own Google sign-in can sign ChatForm in (POST /auth/exchange with its ID token: exchange.rs)
        "exchange": !st.cfg.exchange_audiences().is_empty(),
        "features": FEATURES,
        // the most one file sent whole may be, in bytes (files.rs); a bigger one goes in parts (big_files.rs)
        "maxUpload": crate::files::FILE_MAX,
        "fileParts": crate::big_files::said(),
        "server": "chatform-rust",
        "version": env!("CARGO_PKG_VERSION"),
    }))
}

#[derive(Deserialize)]
pub struct SignInPage {
    section: Option<String>,
    to: Option<String>,
}

pub async fn google_start(State(st): State<St>, Query(page): Query<SignInPage>) -> Result<Response> {
    let Some(client_id) = st.cfg.google_client_id.clone().filter(|_| st.cfg.google_ready()) else {
        return Err(http(StatusCode::SERVICE_UNAVAILABLE, "Google sign-in isn't set up on this server yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)."));
    };
    // Bind this one in-app destination to the one-time, browser-bound state.
    // A query string can never supply a redirect address: the phone page's `to` is one of that page's own places or nothing.
    let to = page.to.filter(|t| crate::phone::is_place(t));
    let state = if page.section.as_deref() == Some("meetings") {
        format!("grid_meetings.{}", random_token())
    } else {
        random_token()
    };
    let now = now_ms();
    sqlx::query("delete from oauth_states where expires_at <= $1").bind(now).execute(&st.db).await?;
    sqlx::query("insert into oauth_states (state_hash, created_at, expires_at, to_place) values ($1, $2, $3, $4)").bind(hash_token(&state)).bind(now).bind(now + 600_000).bind(to).execute(&st.db).await?;
    let u = google_url(&st, &client_id, &state)?;
    let secure = if st.cfg.secure_cookie() { "; Secure" } else { "" };
    let mut res = Redirect::to(u.as_str()).into_response();
    res.headers_mut().append(header::SET_COOKIE, HeaderValue::from_str(&format!("{STATE_COOKIE}={state}; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=600{secure}")).expect("cookie"));
    Ok(res)
}

/// Google's sign-in page for this state; it comes back to `<public url>/auth/google/callback`
pub fn google_url(st: &St, client_id: &str, state: &str) -> Result<url::Url> {
    let mut u = url::Url::parse(&st.cfg.google_auth_url).map_err(|e| Error::Other(format!("google url: {e}")))?;
    u.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", &format!("{}/auth/google/callback", st.cfg.public_url))
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("state", state)
        .append_pair("prompt", "select_account");
    Ok(u)
}

#[derive(Deserialize)]
pub struct Callback {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

/// these pages may hold a press: never framed, no script, forms only to this server
pub fn page_headers(res: &mut Response) {
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    h.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"));
    h.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
}

/// a plain page for a sign-in that ended in the browser (its words are escaped there: signin_page.rs)
pub fn page_with(status: StatusCode, title: &str, body: &str) -> Response {
    end_page(status, title, body, if status.is_success() { Tone::Ok } else { Tone::Bad })
}

/// one where the person said no, so nothing was done
pub fn quiet_page(title: &str, body: &str) -> Response {
    end_page(StatusCode::OK, title, body, Tone::Quiet)
}

fn end_page(status: StatusCode, title: &str, body: &str, tone: Tone) -> Response {
    let mut res = (status, crate::signin_page::end(title, body, tone)).into_response();
    page_headers(&mut res);
    res
}

fn page(title: &str, body: &str) -> Response {
    page_with(StatusCode::FORBIDDEN, title, body)
}

/// Who Google says this code is: the person (a verified address on the allowlist, made here on first sign-in), or
/// the page to show instead (its title and words).
pub async fn google_person(st: &St, code: &str) -> Result<std::result::Result<User, (&'static str, String)>> {
    let (Some(id), Some(secret)) = (st.cfg.google_client_id.clone(), st.cfg.google_client_secret.clone()) else {
        return Err(http(StatusCode::SERVICE_UNAVAILABLE, "Google sign-in isn't set up on this server yet."));
    };
    let redirect = format!("{}/auth/google/callback", st.cfg.public_url);
    let tok: Value = st
        .http
        .post(&st.cfg.google_token_url)
        .form(&[("code", code), ("client_id", id.as_str()), ("client_secret", secret.as_str()), ("redirect_uri", redirect.as_str()), ("grant_type", "authorization_code")])
        .send()
        .await
        .map_err(|e| Error::Other(format!("google token: {e}")))?
        .json()
        .await
        .map_err(|e| Error::Other(format!("google token: {e}")))?;
    let Some(access) = tok.get("access_token").and_then(|v| v.as_str()) else {
        return Ok(Err(("Not signed in", "Google didn't accept this sign-in. Start again from ChatForm.".into())));
    };
    let info: Value = st
        .http
        .get(&st.cfg.google_userinfo_url)
        .bearer_auth(access)
        .send()
        .await
        .map_err(|e| Error::Other(format!("google userinfo: {e}")))?
        .json()
        .await
        .map_err(|e| Error::Other(format!("google userinfo: {e}")))?;
    let email = info.get("email").and_then(|v| v.as_str()).unwrap_or("");
    let verified = info.get("email_verified").and_then(|v| v.as_bool()).unwrap_or(false);
    if email.is_empty() || !verified {
        return Ok(Err(("Not signed in", "Google didn't give a verified address for this account.".into())));
    }
    if !crate::access::allowed(st, email).await {
        return Ok(Err(("Not on this ChatForm", format!("{email} isn't on this server's list of who may sign in. Ask an admin."))));
    }
    let user = upsert_user(st, email, info.get("name").and_then(|v| v.as_str()).unwrap_or("")).await?;
    update_picture(st, &user.id, &info).await?;
    Ok(Ok(user))
}

pub async fn google_callback(State(st): State<St>, headers: HeaderMap, Query(q): Query<Callback>) -> Result<Response> {
    if let Some(s) = q.state.as_deref().filter(|s| s.starts_with("calendar_")) {
        return crate::calendar::complete(&st, s, q.code.as_deref()).await;
    }
    // an app began this one and is polling (app_signin.rs): it ends on a page that asks for a press, not in a cookie
    if let Some(state) = q.state.as_deref()
        && crate::app_signin::is_attempt(&st, state).await? {
            return crate::app_signin::google_done(&st, state, q.code.as_deref(), q.error.as_deref()).await;
        }
    if let Some(e) = q.error {
        return Ok(page("Not signed in", &format!("Google said: {e}.")));
    }
    let (Some(code), Some(state)) = (q.code, q.state) else { return Err(bad("This sign-in is missing its code.")) };
    // the state must be this browser's and this server's, and used once
    if cookie_value(&headers, STATE_COOKIE).as_deref() != Some(state.as_str()) {
        return Ok(page("Not signed in", "This sign-in was started in another browser, or it expired. Start again from ChatForm."));
    }
    let used: Option<(Option<String>,)> = sqlx::query_as("delete from oauth_states where state_hash = $1 and expires_at > $2 returning to_place").bind(hash_token(&state)).bind(now_ms()).fetch_optional(&st.db).await?;
    let Some((to,)) = used else {
        return Ok(page("Not signed in", "This sign-in expired or was already used. Start again from ChatForm."));
    };
    let user = match google_person(&st, &code).await? {
        Ok(u) => u,
        Err((title, words)) => return Ok(page(title, &words)),
    };
    let token = create_session(&st, &user, "browser").await?;
    let destination = match to.as_deref().filter(|t| crate::phone::is_place(t)) {
        Some(place) => place,
        None if state.starts_with("grid_meetings.") => "/grid/company/meetings",
        None => "/",
    };
    let mut res = Redirect::to(destination).into_response();
    res.headers_mut().append(header::SET_COOKIE, session_cookie(&st, &token, SESSION_DAYS * 86_400));
    res.headers_mut().append(header::SET_COOKIE, HeaderValue::from_static("chatform_oauth=; Path=/auth/google; Max-Age=0"));
    Ok(res)
}

pub fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

#[derive(Deserialize)]
struct DevLogin {
    email: Option<String>,
    name: Option<String>,
    bearer: Option<bool>,
}

/// email alone, for local runs and tests: off unless CHATFORM_DEV_LOGIN=1, never on Vercel, only from this computer
pub async fn dev_login(State(st): State<St>, req: Request) -> Result<Response> {
    if !st.cfg.dev_login {
        return Err(forbidden("Dev login is off on this server."));
    }
    let loopback = req.extensions().get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip().is_loopback()).unwrap_or(false);
    if !loopback {
        return Err(forbidden("Dev login answers only this computer."));
    }
    let bytes = axum::body::to_bytes(req.into_body(), 64 * 1024).await.map_err(|_| bad("too big"))?;
    let body: DevLogin = serde_json::from_slice(&bytes).map_err(|_| bad("expected JSON"))?;
    let email = body.email.unwrap_or_default();
    if !email.contains('@') {
        return Err(bad("enter an email"));
    }
    if !st.cfg.allowed(&email) {
        return Err(forbidden(format!("{email} is not on this server's allowlist")));
    }
    let user = upsert_user(&st, &email, body.name.as_deref().unwrap_or("")).await?;
    if body.bearer == Some(true) {
        let token = create_session(&st, &user, "app").await?;
        return Ok(Json(json!({ "user": user, "session": token })).into_response());
    }
    let token = create_session(&st, &user, "browser").await?;
    let mut res = Json(json!({ "user": user })).into_response();
    res.headers_mut().append(header::SET_COOKIE, session_cookie(&st, &token, SESSION_DAYS * 86_400));
    Ok(res)
}

pub async fn logout(State(st): State<St>, headers: HeaderMap) -> Result<Response> {
    if let Some(t) = bearer(&headers).or_else(|| cookie_value(&headers, COOKIE)) {
        let hash = hash_token(&t);
        sqlx::query("delete from sessions where token_hash = $1").bind(&hash).execute(&st.db).await?;
        // the sockets this session opened close now, on every instance (the hash of a session that no longer exists)
        crate::hub::publish(&st, json!({ "t": "session-ended", "s": hash })).await;
    }
    let mut res = Json(json!({ "ok": true })).into_response();
    res.headers_mut().append(header::SET_COOKIE, session_cookie(&st, "", 0));
    Ok(res)
}

pub async fn me(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let u = require_user(&st, &headers).await?;
    Ok(Json(json!({ "user": u })))
}

#[derive(Deserialize)]
pub struct TicketAsk {
    path: Option<String>,
}

/// a one-time pass for a socket opened from another origin (a bearer can't ride a browser's socket)
pub async fn ws_ticket(State(st): State<St>, headers: HeaderMap, Json(ask): Json<TicketAsk>) -> Result<Json<Value>> {
    let u = require_user(&st, &headers).await?;
    let path = ask.path.unwrap_or_default();
    // The socket checks access to the grid and its huddle again when the ticket is spent.
    let grid = path.strip_prefix("/sync/").is_some_and(|b| !b.is_empty() && b.len() <= 80 && !b.contains('/'));
    if path != "/chat" && !grid && !crate::grids::huddles::ticket_path(&path) {
        return Err(bad("path: the socket's path (/chat, /sync/<grid>, or /huddle/<grid>/<panel>)"));
    }
    let ticket = random_token();
    let now = now_ms();
    sqlx::query("delete from ws_tickets where expires_at <= $1").bind(now).execute(&st.db).await?;
    sqlx::query("insert into ws_tickets (ticket_hash, user_id, path, expires_at, session_hash) values ($1, $2, $3, $4, $5)").bind(hash_token(&ticket)).bind(&u.id).bind(&path).bind(now + TICKET_MS).bind(session_hash(&headers)).execute(&st.db).await?;
    Ok(Json(json!({ "ticket": ticket, "expiresIn": TICKET_MS / 1000 })))
}

/// spend a ticket for `path`: who it was for and the session it was made with, once, within its 30 seconds
pub async fn spend_ticket(st: &St, ticket: &str, path: &str) -> Result<Option<(User, Option<String>)>> {
    let row: Option<(String, Option<String>)> = sqlx::query_as("delete from ws_tickets where ticket_hash = $1 and path = $2 and expires_at > $3 returning user_id, session_hash").bind(hash_token(ticket)).bind(path).bind(now_ms()).fetch_optional(&st.db).await?;
    let Some((id, session)) = row else { return Ok(None) };
    // the session may have ended in the ticket's 30 seconds
    still_signed_in(st, &id, session.as_deref()).await.map(|u| u.map(|u| (u, session)))
}

