//! Reaching someone who isn't looking: the Node server's routes and JSON (`apps/server/src/reach.ts`); the rules and
//! the words are `reach_rules.rs`. What a message asks of each person it concerns is a row in `reach_queue`.
//!
//! - **Devices** (Web Push, RFC 8030 and 8292): a device is on a person's list by their own press on it, and stays
//!   while the session it was added from does. A push carries no words, only a wake-up; the device's service worker
//!   asks `GET /api/chat/reach/waiting` as its person.
//! - **Email** (Resend): only what a person wrote, only to the address its reader signs in with, and only with
//!   `RESEND_API_KEY` and `REACH_MAIL_FROM` set. It is handed over at once with when to send it (`scheduled_at`), and
//!   taken back when they read, so nothing here needs to be running when it goes.
//! - **When this runs.** No process is sure to be alive later, and a timer in the database would keep it awake. So
//!   `work` follows every write to ChatForm, after its answer (`after_writes`), and stays for what falls due within
//!   the minute; an instance that holds a socket looks every 20 seconds (`whereabouts::start_heartbeat`). Rows are
//!   claimed as they are taken, so two instances never tell the same thing twice.

use std::{
    collections::{HashMap, HashSet},
    future::Future,
    pin::Pin,
    sync::Arc,
    time::Duration,
};

use axum::{
    Json,
    extract::{Path, Query, Request, State},
    http::{HeaderMap, Method, StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use futures_util::{StreamExt, future::join_all, stream};
use ring::{
    hmac,
    rand::SystemRandom,
    signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, KeyPair},
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    St, access,
    auth::{User, page_headers, require_user, session_hash},
    chat::{ChannelRow, is_open, is_viewer, message_row},
    error::{Error, Result, bad, forbidden, http, not_found},
    grids,
    hub::ONLINE_MS,
    reach_rules::{Ask, DEVICES_MAX, Line, MAIL_GAP_MS, Mail, Prefs, Why, asks_into_huddle, mail, notice, one, plan, push_address_ok, read_prefs, sentence},
    util::{hash_token, new_id, now_ms, random_token},
};

/// a call is about now: a huddle's invitation this old is not told any more
const HUDDLE_STALE_MS: i64 = 30 * 60_000;
/// what a device woken now may still show
const WAITING_MS: i64 = 24 * 3_600_000;
const KEEP_MS: i64 = 30 * 86_400_000;
const MAIL_TRIES: i32 = 4;
const PUSH_TRIES: i32 = 4;
const ASKED_AN_HOUR: i64 = 20;
/// after a write, work waits for what falls due this soon, and this long in all
const SOON_MS: i64 = 60_000;
const STAY_MS: i64 = 150_000;
/// how long one look at a person's email may take before another instance may take it over
const LEASE_MS: i64 = 60_000;
/// several messages in a row change a scheduled email once, not each time
const SETTLE_MS: i64 = 15_000;

/// the mail service's key and address, and a check's own stand-in for the mail and push services (config.rs)
#[derive(Clone, Debug, Default)]
pub struct Settings {
    pub mail_key: Option<String>,
    pub mail_from: Option<String>,
    pub standin: Option<String>,
}

/// what an instance keeps: a client that follows no redirect, and the server's two keys once read
pub struct Reach {
    http: reqwest::Client,
    keys: tokio::sync::OnceCell<Keys>,
}

impl Reach {
    pub fn new() -> Result<Self> {
        let http = reqwest::Client::builder().timeout(Duration::from_secs(8)).redirect(reqwest::redirect::Policy::none()).build().map_err(|e| Error::Other(e.to_string()))?;
        Ok(Self { http, keys: Default::default() })
    }
}

// ---------- when it runs ----------

type Job = Pin<Box<dyn Future<Output = ()> + Send>>;

/// How work goes on after an answer. Vercel may freeze an instance that has answered unless its runtime is told to
/// wait, so there each request carries the way to say so (api/chatform.rs); anywhere else it is a task of its own.
#[derive(Clone)]
pub struct After(Arc<dyn Fn(Job) + Send + Sync>);

impl After {
    pub fn new(run: impl Fn(Job) + Send + Sync + 'static) -> Self {
        Self(Arc::new(run))
    }
}

/// a write to ChatForm may have given someone something to hear, or taken it back: the list is worked once it answers
pub async fn after_writes(State(st): State<St>, req: Request, next: Next) -> Response {
    let path = req.uri().path();
    let writes = !matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS) && (path.starts_with("/api/chat/") || path == "/api/admin/access");
    let after = req.extensions().get::<After>().cloned();
    let res = next.run(req).await;
    if writes && res.status().is_success() {
        let job: Job = Box::pin(work(st));
        match after {
            Some(a) => (a.0)(job),
            None => {
                tokio::spawn(job);
            }
        }
    }
    res
}

/// what is due now, and what falls due within the minute (the 45 seconds a window has before a phone is told)
async fn work(st: St) {
    let until = now_ms() + STAY_MS;
    loop {
        let next = match pass(&st, now_ms()).await {
            Ok(next) => next,
            Err(e) => return eprintln!("reach: {e}"),
        };
        let now = now_ms();
        match next {
            Some(at) if at <= now + SOON_MS && now < until => tokio::time::sleep(Duration::from_millis((at - now).max(1_000) as u64)).await,
            _ => return,
        }
    }
}

/// Work what is due at `now`, and say when something next is. Nothing due costs two indexed reads.
pub async fn pass(st: &St, now: i64) -> Result<Option<i64>> {
    let next = next_due(st, now).await?;
    if next.is_none_or(|at| at > now) {
        return Ok(next);
    }
    tell_devices(st, now).await?;
    settle_mail(st, now).await?;
    next_due(st, now).await
}

async fn next_due(st: &St, now: i64) -> Result<Option<i64>> {
    Ok(sqlx::query_scalar(
        "select least((select min(push_at) from reach_queue where pushed_at is null and read_at is null),
                      (select min(mail_check) from reach_people where mail_check is not null and mail_lease <= $1))",
    )
    .bind(now)
    .fetch_one(&st.db)
    .await?)
}

// ---------- the server's own keys ----------

struct Keys {
    /// what signs the wake-ups (VAPID), and its public half as a browser subscribes with it
    push: EcdsaKeyPair,
    public: String,
    /// what makes the way out of the emails someone's own
    off: hmac::Key,
}

/// a key made once for this server and read by every instance (README: Reaching people)
async fn kept(st: &St, key: &str, made: String) -> Result<Vec<u8>> {
    sqlx::query("insert into reach_server (key, value) values ($1, $2) on conflict (key) do nothing").bind(key).bind(made).execute(&st.db).await?;
    let value: String = sqlx::query_scalar("select value from reach_server where key = $1").bind(key).fetch_one(&st.db).await?;
    B64.decode(value).map_err(|_| Error::Other(format!("reach_server.{key} can't be read")))
}

async fn keys(st: &St) -> Result<&Keys> {
    st.reach
        .keys
        .get_or_try_init(|| async {
            let rng = SystemRandom::new();
            let unusable = |_| Error::Other("the push key can't be made or read".into());
            let fresh = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &rng).map_err(unusable)?;
            let pkcs8 = kept(st, "push", B64.encode(fresh.as_ref())).await?;
            let push = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &pkcs8, &rng).map_err(|e| Error::Other(format!("the push key: {e}")))?;
            let public = B64.encode(push.public_key().as_ref());
            let off = hmac::Key::new(hmac::HMAC_SHA256, &kept(st, "off", random_token()).await?);
            Ok::<_, Error>(Keys { push, public, off })
        })
        .await
}

/// the signed claim a push service checks (RFC 8292): for this push service, for the next twelve hours
fn push_claim(st: &St, keys: &Keys, address: &str, now: i64) -> Result<String> {
    let origin = |s: &str| url::Url::parse(s).map(|u| u.origin().ascii_serialization()).map_err(|e| Error::Other(e.to_string()));
    let part = |v: Value| B64.encode(v.to_string());
    let head = format!("{}.{}", part(json!({ "typ": "JWT", "alg": "ES256" })), part(json!({ "aud": origin(address)?, "exp": now / 1000 + 12 * 3600, "sub": origin(&st.cfg.public_url)? })));
    let sig = keys.push.sign(&SystemRandom::new(), head.as_bytes()).map_err(|_| Error::Other("the wake-up couldn't be signed".into()))?;
    Ok(format!("vapid t={head}.{}, k={}", B64.encode(sig.as_ref()), keys.public))
}

fn off_url(st: &St, keys: &Keys, user: &str) -> String {
    let key = B64.encode(hmac::sign(&keys.off, format!("off:{user}").as_bytes()).as_ref());
    format!("{}/api/chat/reach/off?who={user}&key={key}", st.cfg.public_url)
}

// ---------- going out ----------

/// "ready", or what is missing: the key and the from address, or an address of this server's own to link back to
fn mail_state(st: &St) -> &'static str {
    let r = &st.cfg.reach;
    let shared = url::Url::parse(&st.cfg.public_url).is_ok_and(|u| u.scheme() == "https" && !matches!(u.host_str(), None | Some("localhost" | "0.0.0.0" | "[::1]")) && !u.host_str().is_some_and(|h| h.starts_with("127.")));
    match (&r.mail_key, &r.mail_from) {
        (Some(_), Some(_)) if shared || r.standin.is_some() => "ready",
        (Some(_), Some(_)) => "needs-address",
        _ => "needs-setup",
    }
}

#[derive(PartialEq)]
enum Woke {
    Told,
    Gone,
    Failed,
}

async fn push(st: &St, keys: &Keys, address: &str, urgent: bool) -> Woke {
    // checked as it was added, and again before this server calls it
    let (true, Ok(claim)) = (push_address_ok(address), push_claim(st, keys, address, now_ms())) else { return Woke::Failed };
    let to = match &st.cfg.reach.standin {
        Some(s) => format!("{s}/push?to={}", url::form_urlencoded::byte_serialize(address.as_bytes()).collect::<String>()),
        None => address.to_string(),
    };
    let sent = st.reach.http.post(to).header(header::AUTHORIZATION, claim).header("ttl", if urgent { "600" } else { "86400" }).header("urgency", if urgent { "high" } else { "normal" }).header(header::CONTENT_LENGTH, "0").send().await;
    match sent.map(|r| r.status()) {
        Ok(s) if s.is_success() => Woke::Told,
        Ok(StatusCode::NOT_FOUND | StatusCode::GONE) => Woke::Gone,
        _ => Woke::Failed,
    }
}

/// wake this person's devices; how many were told, and how many a push service was too busy or down to tell. One its push service has let go is dropped, and all of them when
/// their address may no longer sign in
async fn wake(st: &St, user: &str, urgent: bool) -> Result<(usize, usize)> {
    let rows: Vec<(String, String, String)> = sqlx::query_as(
        "select d.id, d.address, u.email from reach_devices d join sessions s on s.token_hash = d.session and s.expires_at > $2 join users u on u.id = d.user_id where d.user_id = $1",
    )
    .bind(user)
    .bind(now_ms())
    .fetch_all(&st.db)
    .await?;
    let Some((_, _, email)) = rows.first() else { return Ok((0, 0)) };
    if !access::allowed(st, email).await {
        sqlx::query("delete from reach_devices where user_id = $1").bind(user).execute(&st.db).await?;
        return Ok((0, 0));
    }
    let keys = keys(st).await?;
    let said = join_all(rows.iter().map(|(_, address, _)| push(st, keys, address, urgent))).await;
    let which = |w: Woke| rows.iter().zip(&said).filter(|(_, s)| **s == w).map(|((id, _, _), _)| id.clone()).collect::<Vec<_>>();
    let (told, gone) = (which(Woke::Told), which(Woke::Gone));
    if !gone.is_empty() {
        sqlx::query("delete from reach_devices where id = any($1)").bind(&gone).execute(&st.db).await?;
    }
    if !told.is_empty() {
        sqlx::query("update reach_devices set told_at = $2 where id = any($1)").bind(&told).bind(now_ms()).execute(&st.db).await?;
    }
    Ok((told.len(), which(Woke::Failed).len()))
}

enum Handed {
    /// taken, with the service's own id for it ("" when it went but the id isn't known)
    Taken(String),
    /// busy or down
    Again,
    /// refused for good: a bad key, an unverified address
    Refused,
}

/// a time as ISO 8601 in UTC, as the mail service reads `scheduled_at`
fn iso(ms: i64) -> String {
    let (days, rest) = (ms.div_euclid(86_400_000) + 719_468, ms.rem_euclid(86_400_000));
    // days since 0000-03-01 to a date (Howard Hinnant's civil_from_days)
    let (era, of_era) = (days.div_euclid(146_097), days.rem_euclid(146_097));
    let year = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year + year / 4 - year / 100);
    let m = (5 * of_year + 2) / 153;
    let (day, month) = (of_year - (153 * m + 2) / 5 + 1, if m < 10 { m + 3 } else { m - 9 });
    let year = year + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60, rest % 1000)
}

fn mail_service(st: &St, path: &str) -> reqwest::RequestBuilder {
    let base = st.cfg.reach.standin.as_deref().unwrap_or("https://api.resend.com");
    st.reach.http.post(format!("{base}{path}")).bearer_auth(st.cfg.reach.mail_key.as_deref().unwrap_or(""))
}

async fn hand_over(st: &St, to: &str, m: &Mail, off: Option<&str>, at: Option<i64>, once: &str) -> Handed {
    let mut body = json!({ "from": format!("ChatForm <{}>", st.cfg.reach.mail_from.as_deref().unwrap_or("")), "to": [to], "subject": m.subject, "text": m.text, "html": m.html });
    if let Some(off) = off {
        body["headers"] = json!({ "List-Unsubscribe": format!("<{off}>"), "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    }
    if let Some(at) = at {
        body["scheduled_at"] = json!(iso(at));
    }
    let Ok(res) = mail_service(st, "/emails").header("idempotency-key", once).json(&body).send().await else { return Handed::Again };
    let status = res.status();
    let said: Value = res.json().await.unwrap_or(Value::Null);
    if status.is_success() {
        return Handed::Taken(said["id"].as_str().unwrap_or("").into());
    }
    // an earlier try with this key did arrive, and its answer was lost
    if said["name"] == "invalid_idempotent_request" {
        return Handed::Taken(String::new());
    }
    eprintln!("reach: the mail service answered {status} ({})", said["name"].as_str().unwrap_or("no name"));
    if status == StatusCode::CONFLICT || status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error() { Handed::Again } else { Handed::Refused }
}

#[derive(PartialEq)]
enum Taken {
    Back,
    /// it has gone out already
    Late,
    /// this key may send and nothing else, so what is scheduled goes
    NotAllowed,
    Unknown,
}

async fn take_back(st: &St, provider_id: &str) -> Taken {
    // the id goes in a path: only the service's own kind of id does
    if provider_id.is_empty() || !provider_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Taken::Late;
    }
    match mail_service(st, &format!("/emails/{provider_id}/cancel")).send().await.map(|r| r.status()) {
        Ok(s) if s.is_success() => Taken::Back,
        Ok(StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) => {
            eprintln!("reach: this RESEND_API_KEY can't cancel an email; it needs full access (README: Reaching people)");
            Taken::NotAllowed
        }
        Ok(s) if s.is_client_error() && s != StatusCode::TOO_MANY_REQUESTS => Taken::Late,
        _ => Taken::Unknown,
    }
}

// ---------- the list ----------

/// what was just posted, as the list needs it
pub struct Posted<'a> {
    pub id: &'a str,
    pub seq: i64,
    pub author: &'a str,
    pub kind: &'a str,
    pub place: Option<&'a Value>,
    pub mentions: &'a [String],
}

/// Put a new message on the list of everyone it concerns. Nothing here may fail the post it follows.
pub async fn put(st: &St, c: &ChannelRow, m: Posted<'_>) {
    if let Err(e) = list(st, c, m).await {
        eprintln!("reach: {e}");
    }
}

#[derive(sqlx::FromRow)]
struct Reader {
    #[sqlx(flatten)]
    user: User,
    /// how they asked to hear about the channel; None: not a member
    notify: Option<String>,
    prefs: Value,
    device: bool,
    online: bool,
    last_mail: Option<i64>,
    last_call: Option<i64>,
}

async fn list(st: &St, c: &ChannelRow, m: Posted<'_>) -> Result<()> {
    let everyone = matches!(c.kind.as_str(), "dm" | "group") || m.mentions.iter().any(|x| x == "channel" || x == "here");
    if m.kind == "system" || (m.mentions.is_empty() && !everyone) {
        return Ok(());
    }
    let now = now_ms();
    let readers: Vec<Reader> = sqlx::query_as(
        "select u.id, u.email, u.name, u.color, u.role, x.notify, coalesce(p.prefs, '{}') as prefs,
                exists (select 1 from reach_devices d join sessions s on s.token_hash = d.session and s.expires_at > $5 where d.user_id = u.id) as device,
                exists (select 1 from chat_online o where o.user_id = u.id and o.seen_at > $5 - $6) as online,
                (select max(r.send_at) from reach_mails r where r.user_id = u.id and not r.huddle and r.provider_id is not null and r.cancelled_at is null and r.send_at <= $5) as last_mail,
                (select max(q.mail_at) from reach_queue q join chat_messages y on y.id = q.message_id
                  where q.user_id = u.id and q.why = 'huddle' and y.author_id = $2 and (q.read_at is null or q.mail_id is not null)) as last_call
           from users u
           left join chat_members x on x.channel_id = $1 and x.user_id = u.id
           left join reach_people p on p.user_id = u.id
          where u.id <> $2 and (u.id = any($3) or ($4 and x.user_id is not null))",
    )
    .bind(&c.id)
    .bind(m.author)
    .bind(m.mentions)
    .bind(everyone)
    .bind(now)
    .bind(ONLINE_MS)
    .fetch_all(&st.db)
    .await?;

    let call = asks_into_huddle(m.kind, m.place);
    let (mut ids, mut whys, mut pushes, mut mails) = (vec![], vec![], vec![], vec![]);
    for r in readers {
        // may they see it at all: chat.rs can_see, from the row already read
        if r.notify.is_none() && (!is_open(&c.kind) || is_viewer(&r.user)) {
            continue;
        }
        let Some(noticed) = notice(m.kind, false, c.archived_at.is_some(), &c.kind, m.mentions, &r.user.id, r.notify.as_deref()) else { continue };
        // a huddle calls the people it was started for; in a channel, @channel is a notice, not a call
        let why = if call && noticed != Why::Everyone { Why::Huddle } else { noticed };
        let p = plan(&Ask { why, by: "person", online: r.online, prefs: &read_prefs(&r.prefs, &Prefs::default()), now, last_mail: r.last_mail, last_call: r.last_call });
        let may_mail = p.mail.is_some() && mail_state(st) == "ready" && access::allowed(st, &r.user.email).await;
        ids.push(r.user.id);
        whys.push(why.word());
        pushes.push(p.push.filter(|_| r.device));
        mails.push(p.mail.filter(|_| may_mail));
    }
    if ids.is_empty() {
        return Ok(());
    }
    sqlx::query(
        "insert into reach_queue (message_id, channel_id, seq, created_at, user_id, why, push_at, mail_at)
         select $1, $2, $3, $4, x.* from unnest($5::text[], $6::text[], $7::bigint[], $8::bigint[]) x on conflict do nothing",
    )
    .bind(m.id)
    .bind(&c.id)
    .bind(m.seq)
    .bind(now)
    .bind(&ids)
    .bind(&whys)
    .bind(&pushes)
    .bind(&mails)
    .execute(&st.db)
    .await?;
    // what reached them a month ago is only history now
    sqlx::query("delete from reach_queue where user_id = any($1) and created_at < $2").bind(&ids).bind(now - KEEP_MS).execute(&st.db).await?;
    sqlx::query("delete from reach_mails where user_id = any($1) and send_at < $2").bind(&ids).bind(now - KEEP_MS).execute(&st.db).await?;
    let mailed: Vec<String> = ids.into_iter().zip(&mails).filter(|(_, at)| at.is_some()).map(|(id, _)| id).collect();
    look(st, &mailed).await
}

/// these people's email is due a look: what is scheduled may no longer be what they should get
pub async fn look(st: &St, users: &[String]) -> Result<()> {
    if !users.is_empty() {
        sqlx::query(
            "insert into reach_people (user_id, mail_check) select id, $2 from users where id = any($1) order by id
             on conflict (user_id) do update set mail_check = least(reach_people.mail_check, excluded.mail_check)",
        )
        .bind(users)
        .bind(now_ms())
        .execute(&st.db)
        .await?;
    }
    Ok(())
}

/// they have read this far, in the channel or in one thread of it: nothing here is told any more, and an email
/// scheduled about it is looked at again
pub async fn seen(st: &St, user: &str, channel: &str, seq: i64, thread: Option<&str>) -> Result<()> {
    let mails: Vec<Option<String>> = sqlx::query_scalar(
        "update reach_queue q set read_at = $4 where user_id = $1 and channel_id = $2 and seq <= $3 and read_at is null
            and ($5::text is null or exists (select 1 from chat_messages m where m.id = q.message_id and (m.id = $5 or m.root = $5))) returning mail_id",
    )
        .bind(user)
        .bind(channel)
        .bind(seq)
        .bind(now_ms())
        .bind(thread)
        .fetch_all(&st.db)
        .await?;
    if mails.iter().any(Option::is_some) { look(st, &[user.to_string()]).await } else { Ok(()) }
}

/// a message was removed or edited: an email still waiting with it is looked at again
pub async fn changed(st: &St, message: &str) -> Result<()> {
    let users: Vec<String> = sqlx::query_scalar(
        "with q as (select user_id, mail_id from reach_queue where message_id = $1 and mail_id is not null and read_at is null),
              s as (update reach_mails set stale = true where words and id in (select mail_id from q))
         select distinct user_id from q",
    )
    .bind(message)
    .fetch_all(&st.db)
    .await?;
    look(st, &users).await
}

/// a row still theirs to hear, with its message: not read, not removed, somewhere they can see and haven't muted.
/// $1 is when a huddle's invitation has gone stale
const HEARD: &str = "select q.message_id, q.user_id, q.channel_id, q.seq, q.why, q.created_at, q.mail_at,
        m.author_name, m.text, m.files, m.place, c.kind, c.name,
        case when c.kind = 'group' then (select string_agg(o.name, ', ' order by y.joined_at, o.id) from chat_members y join users o on o.id = y.user_id where y.channel_id = c.id and y.user_id <> q.user_id) end as people
   from reach_queue q
   join chat_messages m on m.id = q.message_id and m.deleted_at is null
   join chat_channels c on c.id = q.channel_id
   join users u on u.id = q.user_id
   left join chat_members x on x.channel_id = q.channel_id and x.user_id = q.user_id
  where q.read_at is null and (q.why <> 'huddle' or q.created_at > $1)
    and case when x.user_id is null then c.kind = 'open' and u.role in ('admin', 'member') else x.read_seq < q.seq and x.notify <> 'none' end";

#[derive(sqlx::FromRow)]
struct Row {
    message_id: String,
    user_id: String,
    channel_id: String,
    seq: i64,
    why: String,
    created_at: i64,
    mail_at: Option<i64>,
    author_name: String,
    text: String,
    files: Value,
    place: Option<Value>,
    kind: String,
    name: String,
    people: Option<String>,
}

/// where its button goes: a huddle on a grid they can open, to its own page; anything else opens at the message
async fn line_of(st: &St, r: &Row, words: bool) -> Result<Line> {
    let why = Why::of(&r.why).unwrap_or(Why::Mention);
    let place = r.place.as_ref().filter(|_| why == Why::Huddle);
    let mut url = format!("{}/m/c/{}/{}", st.cfg.public_url, r.channel_id, r.seq);
    if let Some((board, object)) = place.and_then(|p| Some((p["board"].as_str()?, p["object"].as_str()?))) {
        let person: Option<User> = sqlx::query_as("select id, email, name, color, role from users where id = $1").bind(&r.user_id).fetch_optional(&st.db).await?;
        if let Some(person) = person
            && crate::section_page::huddle_links(&st.cfg)
            && grids::huddles::ticket_path(&format!("/huddle/{board}/{object}"))
            && grids::sees(st, &person, board).await?
        {
            url = huddle_url(st, board, object);
        }
    }
    Ok(Line {
        who: r.author_name.clone(),
        place: match r.kind.as_str() {
            "dm" => String::new(),
            "open" | "private" => format!("#{}", r.name),
            _ if r.name.is_empty() => r.people.clone().unwrap_or_default(),
            _ => r.name.clone(),
        },
        why,
        huddle: place.and_then(|p| p["label"].as_str()).map(str::to_string),
        words: words.then(|| r.text.clone()),
        url,
    })
}

fn huddle_url(st: &St, board: &str, object: &str) -> String {
    format!("{}/grid/huddle/{board}/{object}", st.cfg.public_url)
}

/// what a device woken for this person shows: what it was woken for and they still haven't read, newest first
async fn waiting_for(st: &St, user: &User) -> Result<Vec<Value>> {
    let now = now_ms();
    let rows: Vec<Row> = sqlx::query_as(&format!("{HEARD} and q.user_id = $2 and q.pushed_at > $3 order by q.created_at desc, q.seq desc limit 5")).bind(now - HUDDLE_STALE_MS).bind(&user.id).bind(now - WAITING_MS).fetch_all(&st.db).await?;
    let mut out = vec![];
    for r in &rows {
        let l = line_of(st, r, true).await?;
        let said = Some(r.text.as_str()).filter(|t| !t.is_empty()).or(r.files[0]["name"].as_str()).unwrap_or("");
        let body = if l.why == Why::Huddle { "Tap to join".into() } else { one(said, 180) };
        out.push(json!({ "id": r.message_id, "title": sentence(&l), "body": body, "url": l.url, "why": r.why, "at": r.created_at }));
    }
    Ok(out)
}

async fn tell_devices(st: &St, now: i64) -> Result<()> {
    // marked before the wake-up leaves: the device asks at once, and is told only what is marked
    let claimed: Vec<(String, String)> = sqlx::query_as(
        "update reach_queue q set pushed_at = $1
           from (select message_id, user_id from reach_queue where pushed_at is null and read_at is null and push_at <= $1 order by push_at limit 200 for update skip locked) due
          where q.message_id = due.message_id and q.user_id = due.user_id returning q.message_id, q.user_id",
    )
    .bind(now)
    .fetch_all(&st.db)
    .await?;
    if claimed.is_empty() {
        return Ok(());
    }
    let (messages, users): (Vec<String>, Vec<String>) = claimed.iter().cloned().unzip();
    let heard: Vec<Row> = sqlx::query_as(&format!("{HEARD} and (q.message_id, q.user_id) in (select * from unnest($2::text[], $3::text[]))")).bind(now - HUDDLE_STALE_MS).bind(&messages).bind(&users).fetch_all(&st.db).await?;
    let theirs: HashSet<(&str, &str)> = heard.iter().map(|r| (r.message_id.as_str(), r.user_id.as_str())).collect();
    let mut people: HashMap<String, bool> = HashMap::new();
    for r in &heard {
        *people.entry(r.user_id.clone()).or_default() |= r.why == Why::Huddle.word();
    }
    let went: HashMap<String, (usize, usize)> = stream::iter(people)
        .map(|(user, urgent)| async move {
            let n = wake(st, &user, urgent).await.unwrap_or_else(|e| {
                eprintln!("reach: {e}");
                (0, 1)
            });
            (user, n)
        })
        .buffer_unordered(4)
        .collect()
        .await;
    // not theirs to hear after all, or no device took it: it was not told. When a push service was busy or down it is
    // tried again in a while, as an email is
    let (mut messages, mut users, mut again) = (vec![], vec![], vec![]);
    for (m, u) in &claimed {
        let (told, failed) = went.get(u).copied().filter(|_| theirs.contains(&(m.as_str(), u.as_str()))).unwrap_or((0, 0));
        if told == 0 {
            messages.push(m.as_str());
            users.push(u.as_str());
            again.push(failed > 0);
        }
    }
    if !messages.is_empty() {
        sqlx::query(
            "update reach_queue q set pushed_at = null, push_tries = q.push_tries + 1,
                    push_at = case when x.again and q.push_tries + 1 < $5 then $4 + (60000::bigint << q.push_tries) end
               from unnest($1::text[], $2::text[], $3::bool[]) x(m, u, again) where q.message_id = x.m and q.user_id = x.u",
        ).bind(&messages).bind(&users).bind(&again).bind(now).bind(PUSH_TRIES).execute(&st.db).await?;
    }
    Ok(())
}

// ---------- email ----------

#[derive(sqlx::FromRow)]
struct Scheduled {
    id: String,
    huddle: bool,
    messages: sqlx::types::Json<Vec<String>>,
    words: bool,
    stale: bool,
    created_at: i64,
    send_at: i64,
    tries: i32,
    provider_id: Option<String>,
}

/// one email: a huddle's invitation, or everything else of theirs still unread
struct Bundle {
    huddle: bool,
    rows: Vec<Row>,
}

/// look at the email of everyone who is due a look, each by one instance at a time
async fn settle_mail(st: &St, now: i64) -> Result<()> {
    let due: Vec<(String, Value)> = sqlx::query_as(
        "update reach_people p set mail_lease = $1 + $2, mail_check = $1 + $2
           from (select user_id from reach_people where mail_check <= $1 and mail_lease <= $1 order by mail_check limit 20 for update skip locked) due
          where p.user_id = due.user_id returning p.user_id, p.prefs",
    )
    .bind(now)
    .bind(LEASE_MS)
    .fetch_all(&st.db)
    .await?;
    stream::iter(due)
        .for_each_concurrent(3, |(user, prefs)| async move {
            let next = settle(st, &user, &read_prefs(&prefs, &Prefs::default()), now).await.unwrap_or_else(|e| {
                eprintln!("reach: {e}");
                Some(now + 30_000)
            });
            // something that changed in the meantime asked for a look of its own, sooner than the lease: it stays asked
            let done = sqlx::query("update reach_people set mail_lease = 0, mail_check = case when mail_check = $2 then $3 else least(mail_check, $3) end where user_id = $1").bind(&user).bind(now + LEASE_MS).bind(next).execute(&st.db).await;
            if let Err(e) = done {
                eprintln!("reach: {e}");
            }
        })
        .await;
    Ok(())
}

/// Make what is scheduled for this person what they should get: nothing once they have read, one email for all of it
/// while they haven't. Says when to look again.
async fn settle(st: &St, user: &str, prefs: &Prefs, now: i64) -> Result<Option<i64>> {
    let Some(person): Option<User> = sqlx::query_as("select id, email, name, color, role from users where id = $1").bind(user).fetch_optional(&st.db).await? else { return Ok(None) };
    if !prefs.email || mail_state(st) != "ready" || !access::allowed(st, &person.email).await {
        // and turning them on again later doesn't bring these back
        sqlx::query("update reach_queue set mail_at = null where user_id = $1 and mail_at is not null").bind(user).execute(&st.db).await?;
    }
    let scheduled: Vec<Scheduled> = sqlx::query_as(
        "select id, huddle, messages, words, stale, created_at, send_at, tries, provider_id from reach_mails
          where user_id = $1 and cancelled_at is null and failed_at is null and (provider_id is null or send_at > $2) order by created_at",
    )
    .bind(user)
    .bind(now)
    .fetch_all(&st.db)
    .await?;
    let mut last: Option<i64> = sqlx::query_scalar("select max(send_at) from reach_mails where user_id = $1 and not huddle and provider_id is not null and cancelled_at is null and send_at <= $2").bind(user).bind(now).fetch_one(&st.db).await?;
    // a message is in one email: in none yet, or in one that hasn't gone
    let ids: Vec<&str> = scheduled.iter().map(|m| m.id.as_str()).collect();
    let rows: Vec<Row> = sqlx::query_as(&format!("{HEARD} and q.user_id = $2 and q.mail_at is not null and (q.mail_id is null or q.mail_id = any($3)) order by q.created_at, q.seq")).bind(now - HUDDLE_STALE_MS).bind(user).bind(&ids).fetch_all(&st.db).await?;
    let (calls, said): (Vec<Row>, Vec<Row>) = rows.into_iter().partition(|r| r.why == Why::Huddle.word());
    let mut bundles: Vec<Bundle> = calls.into_iter().map(|r| Bundle { huddle: true, rows: vec![r] }).chain([Bundle { huddle: false, rows: said }]).filter(|b| !b.rows.is_empty()).collect();

    let mut next: Option<i64> = None;
    let mut look_at = |at: Option<i64>| next = [next, at].into_iter().flatten().min();
    for s in scheduled {
        let has = |r: &Row| s.messages.contains(&r.message_id);
        let found = bundles.iter().position(|b| b.huddle == s.huddle && (!b.huddle || has(&b.rows[0])));
        if let Some(i) = found {
            let kept = !s.stale && s.words == prefs.words && s.messages.iter().all(|m| bundles[i].rows.iter().any(|r| r.message_id == *m));
            if kept && bundles[i].rows.len() == s.messages.len() {
                let b = bundles.remove(i);
                if s.provider_id.is_none() {
                    look_at(send(st, &person, prefs, &b, &s, now).await?);
                }
                continue;
            }
            // more of the same, just now: once they have stopped typing, as long as it isn't about to go
            if kept && s.provider_id.is_some() && now < s.created_at + SETTLE_MS && s.send_at > now + SOON_MS {
                bundles.remove(i);
                look_at(Some(s.created_at + SETTLE_MS));
                continue;
            }
        }
        let how = match &s.provider_id {
            Some(id) => take_back(st, id).await,
            None => Taken::Back,
        };
        match how {
            Taken::Back => {
                sqlx::query("with c as (update reach_mails set cancelled_at = $2 where id = $1) update reach_queue set mail_id = null where user_id = $3 and mail_id = $1").bind(&s.id).bind(now).bind(user).execute(&st.db).await?;
            }
            Taken::Late => {
                sqlx::query("update reach_mails set send_at = least(send_at, $2) where id = $1").bind(&s.id).bind(now).execute(&st.db).await?;
                if !s.huddle {
                    last = Some(now);
                }
                if let Some(i) = found {
                    bundles[i].rows.retain(|r| !has(r));
                }
            }
            // it stays as it is, and what is new waits until that is known, or until it has gone
            Taken::Unknown | Taken::NotAllowed => {
                look_at(Some(if how == Taken::Unknown { now + 30_000 } else { s.send_at + 1_000 }));
                if let Some(i) = found {
                    bundles.remove(i);
                }
            }
        }
    }

    for b in bundles.into_iter().filter(|b| !b.rows.is_empty()) {
        // the first one's time, and the hour since the last such email
        let first = b.rows.iter().filter_map(|r| r.mail_at).min().unwrap_or(now);
        let at = if b.huddle { first } else { first.max(last.map_or(0, |t| t + MAIL_GAP_MS)) };
        let s = Scheduled { id: new_id("re"), huddle: b.huddle, messages: b.rows.iter().map(|r| r.message_id.clone()).collect::<Vec<_>>().into(), words: prefs.words, stale: false, created_at: now, send_at: at.max(now), tries: 0, provider_id: None };
        sqlx::query("insert into reach_mails (id, user_id, huddle, messages, words, created_at, send_at) values ($1, $2, $3, $4, $5, $6, $7)").bind(&s.id).bind(user).bind(s.huddle).bind(&s.messages).bind(s.words).bind(now).bind(s.send_at).execute(&st.db).await?;
        // from here a read finds which email to take back; one that came first is seen in the count
        let marked = sqlx::query("update reach_queue set mail_id = $1 where user_id = $2 and message_id = any($3) and read_at is null").bind(&s.id).bind(user).bind(&s.messages.0).execute(&st.db).await?;
        look_at(if marked.rows_affected() as usize == b.rows.len() { send(st, &person, prefs, &b, &s, now).await? } else { Some(now) });
    }
    Ok(next)
}

/// hand one email over, to go at its time; says when to try again
async fn send(st: &St, person: &User, prefs: &Prefs, b: &Bundle, s: &Scheduled, now: i64) -> Result<Option<i64>> {
    let mut lines = vec![];
    for r in &b.rows {
        lines.push(line_of(st, r, prefs.words).await?);
    }
    let off = off_url(st, keys(st).await?, &person.id);
    let m = mail(&lines, "Foundation", &format!("{}/m/settings", st.cfg.public_url), &off);
    let later = Some(s.send_at).filter(|at| *at > now + 2_000);
    match hand_over(st, &person.email, &m, Some(&off), later, &s.id).await {
        Handed::Taken(id) => {
            sqlx::query("update reach_mails set provider_id = $2, send_at = $3 where id = $1").bind(&s.id).bind(id).bind(later.unwrap_or(now)).execute(&st.db).await?;
            Ok(None)
        }
        Handed::Again if s.tries + 1 < MAIL_TRIES => {
            sqlx::query("update reach_mails set tries = tries + 1 where id = $1").bind(&s.id).execute(&st.db).await?;
            Ok(Some(now + (60_000_i64 << s.tries)))
        }
        _ => {
            sqlx::query("with f as (update reach_mails set failed_at = $2 where id = $1) update reach_queue set mail_at = null, mail_id = null where user_id = $3 and mail_id = $1").bind(&s.id).bind(now).bind(&person.id).execute(&st.db).await?;
            Ok(None)
        }
    }
}

// ---------- routes ----------

async fn prefs_of(st: &St, user: &str) -> Result<Prefs> {
    let raw: Option<Value> = sqlx::query_scalar("select prefs from reach_people where user_id = $1").bind(user).fetch_optional(&st.db).await?;
    Ok(read_prefs(&raw.unwrap_or(Value::Null), &Prefs::default()))
}

async fn set_prefs(st: &St, user: &str, raw: &Value) -> Result<()> {
    let next = read_prefs(raw, &prefs_of(st, user).await?);
    sqlx::query("insert into reach_people (user_id, prefs, updated_at) values ($1, $2, $3) on conflict (user_id) do update set prefs = excluded.prefs, updated_at = excluded.updated_at").bind(user).bind(json!(next)).bind(now_ms()).execute(&st.db).await?;
    look(st, &[user.to_string()]).await
}

async fn view_of(st: &St, user: &User, headers: &HeaderMap) -> Result<Json<Value>> {
    let devices: Vec<(String, String, i64, Option<i64>, bool)> = sqlx::query_as(
        "select d.id, d.label, d.created_at, d.told_at, d.session = $3 from reach_devices d join sessions s on s.token_hash = d.session and s.expires_at > $2 where d.user_id = $1 order by d.created_at, d.id",
    )
    .bind(&user.id)
    .bind(now_ms())
    .bind(session_hash(headers))
    .fetch_all(&st.db)
    .await?;
    let devices: Vec<Value> = devices
        .into_iter()
        .map(|(id, label, at, told, here)| {
            let mut d = json!({ "id": id, "label": label, "createdAt": at, "toldAt": told });
            // added from this session, so a browser that has lost its own word for it still knows
            if here {
                d["here"] = json!(true);
            }
            d
        })
        .collect();
    Ok(Json(json!({ "prefs": prefs_of(st, &user.id).await?, "pushKey": keys(st).await?.public, "devices": devices, "mail": { "state": mail_state(st), "address": user.email } })))
}

/// GET /api/chat/reach
pub async fn view(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    view_of(&st, &user, &headers).await
}

/// POST /api/chat/reach { prefs }
pub async fn choose(State(st): State<St>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    set_prefs(&st, &user.id, &body["prefs"]).await?;
    view_of(&st, &user, &headers).await
}

/// POST /api/chat/reach/devices { address, label }: this device, by the person's own press on it
pub async fn add_device(State(st): State<St>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let address = body["address"].as_str().filter(|a| push_address_ok(a)).ok_or_else(|| bad("This browser's push service isn't one Foundation knows."))?;
    let label = Some(one(body["label"].as_str().unwrap_or(""), 60)).filter(|l| !l.is_empty()).unwrap_or_else(|| "A browser".into());
    sqlx::query(
        "insert into reach_devices (id, user_id, session, address, label, created_at) values ($1, $2, $3, $4, $5, $6)
         on conflict (address) do update set user_id = excluded.user_id, session = excluded.session, label = excluded.label",
    )
    .bind(new_id("rd"))
    .bind(&user.id)
    .bind(session_hash(&headers))
    .bind(address)
    .bind(label)
    .bind(now_ms())
    .execute(&st.db)
    .await?;
    sqlx::query("delete from reach_devices where user_id = $1 and id not in (select id from reach_devices where user_id = $1 order by created_at desc, id desc limit $2)").bind(&user.id).bind(DEVICES_MAX as i64).execute(&st.db).await?;
    view_of(&st, &user, &headers).await
}

/// POST /api/chat/reach/devices/remove { id | address }
pub async fn remove_device(State(st): State<St>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    sqlx::query("delete from reach_devices where user_id = $1 and (id = $2 or address = $3)").bind(&user.id).bind(body["id"].as_str()).bind(body["address"].as_str()).execute(&st.db).await?;
    view_of(&st, &user, &headers).await
}

/// POST /api/chat/reach/devices/test: wakes the person's own devices with nothing waiting, and each says so
pub async fn try_devices(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    // written down first: a device may ask before this has answered
    sqlx::query("insert into reach_people (user_id, tried_at) values ($1, $2) on conflict (user_id) do update set tried_at = excluded.tried_at").bind(&user.id).bind(now_ms()).execute(&st.db).await?;
    Ok(Json(json!({ "told": wake(&st, &user.id, true).await?.0 })))
}

/// GET /api/chat/reach/waiting. `trying`: they pressed "Try it" in the last minute, so being woken for nothing is that
/// and not something read in the moment between
pub async fn waiting(State(st): State<St>, headers: HeaderMap) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let trying = sqlx::query_scalar::<_, bool>("select tried_at > $2 from reach_people where user_id = $1").bind(&user.id).bind(now_ms() - 60_000).fetch_optional(&st.db).await?.unwrap_or(false);
    Ok(Json(json!({ "notes": waiting_for(&st, &user).await?, "trying": trying })))
}

/// GET /api/chat/messages/:id/reach: for who asked people into a huddle, and nobody else, how each was told
pub async fn told(State(st): State<St>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    message_row(&st, &id).await?.filter(|m| m.author_id == user.id && m.deleted_at.is_none() && asks_into_huddle(&m.kind, m.place.as_ref())).ok_or_else(|| not_found("no such invitation of yours"))?;
    let now = now_ms();
    let people: Vec<(String, String, String)> = sqlx::query_as(
        "select u.id, u.name, case
                  when q.read_at is not null or x.read_seq >= q.seq then 'seen'
                  when r.provider_id is not null and r.send_at <= $2 then 'mail'
                  when q.pushed_at is not null then 'device'
                  when exists (select 1 from chat_online o where o.user_id = u.id and o.seen_at > $2 - $3) then 'window'
                  when q.push_at is not null or q.mail_at is not null then 'waiting'
                  else 'none' end
           from reach_queue q join users u on u.id = q.user_id
           left join chat_members x on x.channel_id = q.channel_id and x.user_id = q.user_id
           left join reach_mails r on r.id = q.mail_id and r.cancelled_at is null
          where q.message_id = $1 order by u.id",
    )
    .bind(&id)
    .bind(now)
    .bind(ONLINE_MS)
    .fetch_all(&st.db)
    .await?;
    let people: Vec<Value> = people.into_iter().map(|(id, name, state)| json!({ "id": id, "name": name, "state": state })).collect();
    Ok(Json(json!({ "people": people })))
}

/// one plain address: nothing that could name a second one, or anything but where it goes
fn plain_address(email: &str) -> bool {
    email.split_once('@').is_some_and(|(who, host)| {
        (1..=64).contains(&who.chars().count())
            && !who.chars().any(|c| c.is_whitespace() || c.is_control() || r#"<>"',;@"#.contains(c))
            && (3..=190).contains(&host.len())
            && host.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
    })
}

/// POST /api/chat/reach/ask { email, board, object, request_id }: a colleague into a huddle by their address, before
/// they have ever opened Foundation. Only an address that may sign in here, and only a huddle that is there
pub async fn ask(State(st): State<St>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>> {
    let user = require_user(&st, &headers).await?;
    let said = |k: &str, max: usize| body[k].as_str().unwrap_or("").trim().chars().take(max).collect::<String>();
    let (request_id, email, board, object) = (said("request_id", 100), said("email", 254).to_lowercase(), said("board", 80), said("object", 80));
    if request_id.is_empty() {
        return Err(bad("an invitation needs a request_id"));
    }
    if is_viewer(&user) {
        return Err(forbidden("View only: your account can't invite people"));
    }
    if !plain_address(&email) {
        return Err(bad("That isn't an email address"));
    }
    // its name is the grid's to say, not the request's: the words of this email are the server's own
    let name = grids::huddles::named(&st, &user, &board, &object).await?.ok_or_else(|| not_found("no such huddle"))?;
    // its button is the huddle's own page, which only answers at the address the app knows
    if !crate::section_page::huddle_links(&st.cfg) {
        return Err(http(StatusCode::CONFLICT, "This server's address has no huddle links, so an email can't bring them in. Ask them in ChatForm."));
    }
    if !access::allowed(&st, &email).await {
        return Err(forbidden("Only an address that can sign in to Foundation can be asked in. An admin adds it first."));
    }
    if mail_state(&st) != "ready" {
        return Err(http(StatusCode::CONFLICT, "This server can't send email yet. An admin sets it up in Settings."));
    }
    let now = now_ms();
    let had: Option<Option<i64>> = sqlx::query_scalar("select sent_at from reach_asked where user_id = $1 and request_id = $2").bind(&user.id).bind(&request_id).fetch_optional(&st.db).await?;
    if had.flatten().is_some() {
        return Ok(Json(json!({ "sent": true })));
    }
    if had.is_none() {
        let made = sqlx::query(
            "insert into reach_asked (user_id, request_id, email, board, object, at) select $1, $2, $3, $4, $5, $6
              where (select count(*) from reach_asked where user_id = $1 and at > $6::bigint - 3600000) < $7 on conflict do nothing",
        )
        .bind(&user.id)
        .bind(&request_id)
        .bind(&email)
        .bind(&board)
        .bind(&object)
        .bind(now)
        .bind(ASKED_AN_HOUR)
        .execute(&st.db)
        .await?;
        if made.rows_affected() == 0 {
            return Err(http(StatusCode::TOO_MANY_REQUESTS, "That's a lot of invitations. Try again in an hour."));
        }
    }
    let known: Option<String> = sqlx::query_scalar("select id from users where email = $1").bind(&email).fetch_optional(&st.db).await?;
    let mut off = String::new();
    if let Some(id) = &known {
        if !prefs_of(&st, id).await?.email {
            return Err(http(StatusCode::CONFLICT, "They've turned these emails off. Ask them in ChatForm."));
        }
        off = off_url(&st, keys(&st).await?, id);
    }
    let line = Line { who: user.name.clone(), place: String::new(), why: Why::Huddle, huddle: Some(name), words: None, url: huddle_url(&st, &board, &object) };
    let m = mail(&[line], "Foundation", &format!("{}/m/settings", st.cfg.public_url), &off);
    let once = format!("ask-{}", &hash_token(&format!("{}:{request_id}", user.id))[..40]);
    if !matches!(hand_over(&st, &email, &m, Some(off.as_str()).filter(|o| !o.is_empty()), None, &once).await, Handed::Taken(_)) {
        return Err(http(StatusCode::BAD_GATEWAY, "The email didn't go. Try again in a moment."));
    }
    sqlx::query("update reach_asked set sent_at = $3 where user_id = $1 and request_id = $2").bind(&user.id).bind(&request_id).bind(now_ms()).execute(&st.db).await?;
    Ok(Json(json!({ "sent": true })))
}

#[derive(Deserialize)]
pub struct Off {
    #[serde(default)]
    who: String,
    #[serde(default)]
    key: String,
}

impl Off {
    /// the way out of the emails, from an email: no sign-in, one person, one thing
    async fn person(self, st: &St) -> Result<String> {
        let tag = B64.decode(&self.key).unwrap_or_default();
        let ours = hmac::verify(&keys(st).await?.off, format!("off:{}", self.who).as_bytes(), &tag).is_ok();
        let there: Option<String> = sqlx::query_scalar("select id from users where id = $1").bind(&self.who).fetch_optional(&st.db).await?;
        there.filter(|_| ours).ok_or_else(|| not_found("This link isn't one of ours."))
    }
}

fn off_page(words: &str, form: &str) -> Response {
    let html = format!(
        r#"<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>ChatForm's emails</title><body style="font:16px/1.5 system-ui;margin:16vh auto;max-width:28em;padding:0 20px;color-scheme:light dark"><h1 style="font-size:20px">ChatForm's emails</h1><p>{words}</p>{form}</body></html>"#
    );
    let mut res = html.into_response();
    page_headers(&mut res);
    res
}

/// GET /api/chat/reach/off: opening it changes nothing (mail programs open links on their own)
pub async fn off(State(st): State<St>, Query(q): Query<Off>) -> Result<Response> {
    q.person(&st).await?;
    Ok(off_page(
        "Stop the emails about messages and huddles you haven't seen? You can turn them on again in Settings.",
        r#"<form method="post"><button style="font:inherit;font-weight:600;padding:12px 20px;border-radius:8px;border:1px solid;cursor:pointer">Stop these emails</button></form>"#,
    ))
}

pub async fn turn_off(State(st): State<St>, Query(q): Query<Off>) -> Result<Response> {
    let who = q.person(&st).await?;
    set_prefs(&st, &who, &json!({ "email": false })).await?;
    Ok(off_page("Done. ChatForm won't email you. You can turn it on again in Settings.", ""))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_time_is_said_as_the_mail_service_reads_it() {
        for (ms, said) in [(0, "1970-01-01T00:00:00.000Z"), (951_782_399_999, "2000-02-28T23:59:59.999Z"), (951_782_400_000, "2000-02-29T00:00:00.000Z"), (1_798_761_599_001, "2026-12-31T23:59:59.001Z"), (4_107_542_400_000, "2100-03-01T00:00:00.000Z")] {
            assert_eq!(iso(ms), said);
        }
    }

    #[test]
    fn an_invitation_goes_to_one_plain_address() {
        assert!(plain_address("new.person+x@formindustries.co"));
        for no in ["", "x", "@formindustries.co", "a@b", "a b@x.co", "a@x.co,b@y.co", "a@x.co\nbcc: b@y.co", "<a@x.co>", "a@x@y.co", "a;b@x.co"] {
            assert!(!plain_address(no), "{no}");
        }
    }
}
