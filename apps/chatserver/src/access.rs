//! Exact-address grants for verified Google sign-ins. Server configuration owns domains and admin roles.
use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode, header},
    response::{Html, IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::PgConnection;

use crate::{
    St,
    auth::{User, require_user},
    error::{Result, bad, forbidden, http},
    hub,
    util::now_ms,
};

fn address(value: &str) -> Option<String> {
    let email = value.trim().to_ascii_lowercase();
    let (account, domain) = email.split_once('@')?;
    let valid = email.len() <= 254
        && (1..=64).contains(&account.len())
        && !account.starts_with('.')
        && !account.ends_with('.')
        && !account.contains("..")
        && account
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".!#$%&'+-^_\x60{|}~=".contains(&b))
        && domain.contains('.')
        && domain.split('.').all(|label| {
            (1..=63).contains(&label.len())
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        });
    valid.then_some(email)
}

async fn admin(st: &St, headers: &HeaderMap) -> Result<User> {
    let actor = require_user(st, headers).await?;
    if actor.role != "admin" {
        return Err(forbidden("Only server admins can manage sign-in access."));
    }
    Ok(actor)
}

const ACTIVE: &str =
    "select approved from sign_in_decisions where email=$1 order by id desc limit 1";

pub async fn allowed(st: &St, email: &str) -> bool {
    if st.cfg.allowed(email) {
        return true;
    }
    let Some(email) = address(email) else {
        return false;
    };
    if st.cfg.is_admin_email(&email) {
        return false;
    }
    match sqlx::query_scalar(ACTIVE)
        .bind(email)
        .fetch_optional(&st.db)
        .await
    {
        Ok(grant) => grant.unwrap_or(false),
        Err(_) => {
            eprintln!("Could not check individual sign-in access.");
            false
        }
    }
}

// Order grants, revocations and session creation for the same account across instances.
async fn lock_email(db: &mut PgConnection, email: &str) -> Result<()> {
    sqlx::query("select pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(email)
        .execute(db)
        .await?;
    Ok(())
}

pub async fn require_grant(st: &St, db: &mut PgConnection, user: &User) -> Result<()> {
    lock_email(db, &user.email).await?;
    if user.role == "admin"
        || st.cfg.is_admin_email(&user.email)
        || !sqlx::query_scalar::<_, bool>(ACTIVE)
            .bind(&user.email)
            .fetch_optional(db)
            .await?
            .unwrap_or(false)
    {
        return Err(forbidden(
            "Sign-in access is no longer approved. Ask a server admin.",
        ));
    }
    Ok(())
}

pub async fn list(State(st): State<St>, headers: HeaderMap) -> Result<Response> {
    admin(&st, &headers).await?;
    let mut emails = sqlx::query_scalar::<_, String>(
        "select email from (
            select distinct on (email) email, approved from sign_in_decisions order by email, id desc
         ) latest where approved order by email",
    ).fetch_all(&st.db).await?;
    emails.retain(|email| !st.cfg.allowed(email) && !st.cfg.is_admin_email(email));
    Ok((
        [(header::CACHE_CONTROL, "private, no-store")],
        Json(json!({"emails": emails})),
    )
        .into_response())
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Action {
    Approve,
    Revoke,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Change {
    email: String,
    action: Action,
    request_id: String,
    #[serde(default)]
    confirm: bool,
}

pub async fn change(
    State(st): State<St>,
    headers: HeaderMap,
    Json(change): Json<Change>,
) -> Result<Json<Value>> {
    let actor = admin(&st, &headers).await?;
    let Some(email) = address(&change.email) else {
        return Err(bad("Enter a single email address."));
    };
    if change.request_id.trim().is_empty() || change.request_id.len() > 128 {
        return Err(bad("A request_id is required."));
    }
    let approve = change.action == Action::Approve;
    if !approve && !change.confirm {
        return Err(bad("Confirm before revoking access."));
    }
    if st.cfg.allowed(&email) || st.cfg.is_admin_email(&email) {
        return Err(bad("The server settings already manage this address."));
    }

    let mut tx = st.db.begin().await?;
    lock_email(&mut tx, &email).await?;
    let is_admin = sqlx::query_scalar::<_, bool>(
        "select exists(select 1 from users where email=$1 and role='admin')",
    )
    .bind(&email)
    .fetch_one(&mut *tx)
    .await?;
    if is_admin {
        return Err(bad("Only the server settings can manage an admin account."));
    }
    let active = sqlx::query_scalar::<_, bool>(ACTIVE)
        .bind(&email)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or(false);
    let inserted = sqlx::query(
        "insert into sign_in_decisions(email, approved, actor, request_id, created_at)
         values($1,$2,$3,$4,$5) on conflict(actor, request_id) do nothing",
    )
    .bind(&email)
    .bind(approve)
    .bind(&actor.id)
    .bind(&change.request_id)
    .bind(now_ms())
    .execute(&mut *tx)
    .await?
    .rows_affected();
    let mut ended = Vec::new();
    if inserted == 0 {
        let same = sqlx::query_scalar::<_, bool>(
            "select email=$3 and approved=$4 from sign_in_decisions where actor=$1 and request_id=$2",
        ).bind(&actor.id).bind(&change.request_id).bind(&email).bind(approve).fetch_one(&mut *tx).await?;
        if !same {
            return Err(http(
                StatusCode::CONFLICT,
                "This request_id was already used for another decision.",
            ));
        }
    } else if !approve {
        if !active {
            return Err(bad("This address has no individual approval."));
        }
        ended = sqlx::query_scalar::<_, String>(
            "delete from sessions where user_id=(select id from users where email=$1) returning token_hash",
        ).bind(&email).fetch_all(&mut *tx).await?;
    }
    tx.commit().await?;
    if !approve {
        // their devices went with their sessions; an email scheduled for them is taken back too
        let them = sqlx::query_scalar::<_, String>("select id from users where email=$1").bind(&email).fetch_all(&st.db).await?;
        crate::reach::look(&st, &them).await?;
    }
    for hash in ended {
        hub::publish(&st, json!({ "t":"session-ended", "s":hash })).await;
    }
    Ok(Json(json!({"ok":true})))
}

pub async fn page(State(st): State<St>, headers: HeaderMap) -> Result<Response> {
    admin(&st, &headers).await?;
    Ok(server_page(include_str!("access.html")))
}

pub fn server_page(html: impl Into<String>) -> Response {
    ([
        (header::CONTENT_SECURITY_POLICY, "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::CACHE_CONTROL, "private, no-store"),
    ], Html(html.into())).into_response()
}

pub async fn css() -> Response {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        include_str!("access.css"),
    )
        .into_response()
}

pub async fn script() -> Response {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        include_str!("access.js"),
    )
        .into_response()
}

#[test]
fn grants_name_one_account() {
    assert_eq!(
        address("  Jo+CAD@Example.NET  ").as_deref(),
        Some("jo+cad@example.net")
    );
    for email in [
        "@domain.org",
        "*@domain.org",
        "joe@*.org",
        "a@localhost",
        "a@x.y@z",
        "foo@a.-b",
        "joe@domain.org,me@domain.org",
        "Joe <joe@domain.org>",
        "a@b.c\nmail",
        "a..b@domain.org",
    ] {
        assert_eq!(address(email), None, "{email}");
    }
}
