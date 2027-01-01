//! ChatForm's server in Rust (2026-11-21, Josh: "Host it on vercel for now. build a rust based server there").
//!
//! The same ChatForm the Foundation app draws, served from Vercel until it moves to HyperForm: accounts (the company's
//! own Google client, an allowlist of work domains), channels, direct messages, messages and threads, reactions,
//! read marks, search, and the live socket. Its routes and JSON are the Node server's (`apps/server/src/chat.ts`,
//! `packages/protocol/src/chat.ts`), so the ChatForm client talks to either. Grids and their live huddles are shared here. Agents, bridges and the
//! Slack import stay on Foundation's own server.
//!
//! - **Storage**: Postgres (`DATABASE_URL`; Neon on Vercel). A function's disk doesn't last.
//! - **Live**: a socket at `/chat` (Vercel's WebSockets). A socket lives on one instance and closes at the function's
//!   time limit; the client reconnects and catches up. What one instance writes reaches every instance's sockets
//!   through Postgres `LISTEN/NOTIFY` (`hub.rs`; `DATABASE_URL_UNPOOLED` for the listener, which a pooler can't hold).
//! - **Invariants** (as Foundation's): session tokens are stored hashed and never travel in URLs (a socket from another
//!   origin takes a one-time 30-second ticket); who wrote a message is the session's to say; a DM or private channel
//!   reaches only its members, admins included; writes carry `request_id`; removing a message needs `confirm` and
//!   keeps the row; a page elsewhere can't use the cookie (Origin checked on writes and sockets).
//! - **Files** live in Postgres too (`files.rs`, `big_files.rs`): a file reaches its uploader and the readers of a message
//!   that carries it, and is archived, never deleted. **Link previews** (`preview.rs`) never fetch a private,
//!   loopback or link-local address. **Who is where** (`whereabouts.rs`) is what each window says of itself, named by
//!   its account. **The sign-in exchange** (`exchange.rs`) takes a Google ID token made for a trusted client.
//! - **Reaching people** (`reach.rs`): a message that concerns someone who isn't looking wakes their devices (Web Push)
//!   and is emailed if it stays unread.
//! - **An app signs in like a device** (`app_signin.rs`): Google in the system browser, a code shown on both screens,
//!   and a person's press on this server's own page before the app's poll gets a bearer, once.

mod access;
pub mod app_signin;
pub mod auth;
pub mod big_files;
pub mod calendar;
pub mod chat;
pub mod config;
pub mod db;
pub mod error;
pub mod exchange;
pub mod files;
mod grid_media;
pub mod grids;
pub mod hub;
pub mod meet;
mod section_page;
mod signin_page;
pub mod preview;
pub mod phone;
pub mod reach;
pub mod reach_rules;
pub mod section;
pub mod util;
pub mod whereabouts;
pub mod ws;

use std::sync::Arc;

use axum::{
    Router, middleware,
    routing::{get, post},
};
pub use config::Config;
use tower_http::cors::{AllowHeaders, AllowMethods, AllowOrigin, CorsLayer};

pub struct AppState {
    pub cfg: Config,
    pub db: sqlx::PgPool,
    pub hub: hub::Hub,
    /// the grid sockets this instance holds (grids.rs)
    pub grids: grids::Live,
    pub http: reqwest::Client,
    /// Google's signing keys, as last read (exchange.rs)
    pub jwks: tokio::sync::Mutex<exchange::Keys>,
    pub exchange_limit: std::sync::Mutex<exchange::Limiter>,
    /// pictures being scaled at once (files.rs): two, so a burst of thumbnails can't take the instance's memory
    pub decodes: tokio::sync::Semaphore,
    pub reach: reach::Reach,
}
pub type St = Arc<AppState>;

/// connect to Postgres, bring the tables up to date, and start listening for other instances' events
pub async fn state(cfg: Config) -> Result<St, error::Error> {
    let db = db::connect(&cfg.database_url).await?;
    // a preview is checked against the database it reached before a single table is touched
    if let Some(want) = Config::preview_database_here() {
        db::must_be_named(&db, &want).await.map_err(error::Error::Other)?;
    }
    db::migrate(&db).await?;
    let st = state_with(cfg, db)?;
    hub::start_listener(st.clone());
    whereabouts::start_heartbeat(st.clone());
    Ok(st)
}

/// the state around a pool as it is: nothing migrated, nothing listening (`state` does those; a test that needs no
/// database hands in a pool that hasn't connected)
pub fn state_with(cfg: Config, db: sqlx::PgPool) -> Result<St, error::Error> {
    Ok(Arc::new(AppState {
        http: reqwest::Client::builder().timeout(std::time::Duration::from_secs(15)).build().map_err(|e| error::Error::Other(e.to_string()))?,
        hub: hub::Hub::default(),
        grids: Default::default(),
        jwks: Default::default(),
        exchange_limit: Default::default(),
        decodes: tokio::sync::Semaphore::new(2),
        reach: reach::Reach::new()?,
        db,
        cfg,
    }))
}

pub fn app(st: St) -> Router {
    let origins: Vec<axum::http::HeaderValue> = st.cfg.allowed_origins().iter().filter_map(|o| o.parse().ok()).collect();
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_credentials(true)
        .allow_methods(AllowMethods::mirror_request())
        .allow_headers(AllowHeaders::mirror_request())
        // a page on another origin (the Foundation app's window) reads a picture's level and size from these
        .expose_headers(["etag", "content-range", "accept-ranges", "content-disposition", "x-image-level", "x-image-natural-width", "x-image-natural-height", "x-image-width", "x-image-height", "x-image-alpha"].map(axum::http::HeaderName::from_static));
    Router::new()
        .route("/", get(chat::home))
        .route("/admin/access", get(access::page))
        .route("/admin/access.css", get(access::css))
        .route("/admin/access.js", get(access::script))
        .route("/api/admin/access", get(access::list).post(access::change))
        .route("/api/health", get(chat::health))
        .route("/auth/config", get(auth::config_route))
        .route("/auth/google/start", get(auth::google_start))
        .route("/auth/google/callback", get(auth::google_callback))
        .route("/auth/app/begin", post(app_signin::begin))
        .route("/auth/app/poll", post(app_signin::poll))
        .route("/auth/app/confirm/{answer}", post(app_signin::confirm))
        // the Foundation app's own names for the same sign-in (lib/api.ts flowformBegin, flowformPoll): with this
        // server as its Foundation server it signs in as it does to any other
        .route("/auth/flowform/begin", post(app_signin::begin))
        .route("/auth/flowform/poll", post(app_signin::poll))
        .route("/auth/exchange", post(exchange::exchange))
        .route("/auth/dev", post(auth::dev_login))
        .route("/auth/logout", post(auth::logout))
        .route("/api/me", get(auth::me))
        .route("/api/ws-ticket", post(auth::ws_ticket))
        .route("/api/chat", get(chat::list))
        .route("/api/chat/channels", post(chat::create_channel))
        .route("/api/chat/channels/{id}", get(chat::get_channel))
        .route("/api/chat/channels/{id}/join", post(chat::join))
        .route("/api/chat/channels/{id}/leave", post(chat::leave))
        .route("/api/chat/channels/{id}/messages", get(chat::page).post(chat::post_message))
        .route("/api/chat/channels/{id}/read", post(chat::read))
        .route("/api/chat/messages/{id}", post(chat::edit_message).delete(chat::remove_message))
        .route("/api/chat/messages/{id}/react", post(chat::react))
        .route("/api/chat/messages/{id}/pin", post(chat::pin))
        .route("/api/chat/reach", get(reach::view).post(reach::choose))
        .route("/api/chat/reach/devices", post(reach::add_device))
        .route("/api/chat/reach/devices/remove", post(reach::remove_device))
        .route("/api/chat/reach/devices/test", post(reach::try_devices))
        .route("/api/chat/reach/waiting", get(reach::waiting))
        .route("/api/chat/reach/ask", post(reach::ask))
        .route("/api/chat/reach/off", get(reach::off).post(reach::turn_off))
        .route("/api/chat/messages/{id}/reach", get(reach::told))
        .route("/api/chat/search", get(chat::search))
        .route("/api/chat/mentions", get(chat::mentions))
        // the upload reads its own body, to its own limit (4 MB), so the 2 MB default isn't what refuses it
        .route("/api/files", post(files::upload).layer(axum::extract::DefaultBodyLimit::disable()))
        // a bigger file, in parts (big_files.rs): each part is read to its own exact length
        .route("/api/files/parts", post(big_files::begin))
        .route("/api/files/parts/{id}/{n}", axum::routing::put(big_files::part))
        .route("/api/files/parts/{id}/finish", post(big_files::finish))
        .route("/files/{id}", get(files::serve))
        .route("/api/whereabouts", get(whereabouts::route))
        .route("/chat", get(ws::upgrade))
        // grids (grids.rs): Foundation's own routes and sync socket, so the app shares a grid through this server
        .route("/api/capabilities", get(grids::capabilities))
        .route("/api/server", get(grids::server_info))
        .route("/api/boards", get(grids::list).post(grids::create))
        .route("/api/boards/import", post(grids::import).layer(axum::extract::DefaultBodyLimit::max(grids::IMPORT_MAX * 2)))
        .route("/api/boards/{id}", post(grids::update))
        .route("/api/boards/{id}/epoch", get(grids::epoch))
        .route("/api/boards/{id}/people", get(grids::people).post(grids::set_role))
        .route("/api/boards/{id}/presence", get(grids::presence))
        .route("/api/boards/{id}/export", get(grids::export))
        .route("/api/boards/{id}/import-media", post(grid_media::stage))
        .route("/api/boards/{id}/timeline", get(grids::history::timeline))
        .route("/api/boards/{id}/history", get(grids::history::frames))
        .route("/api/boards/{id}/members", get(grids::members).post(grids::set_members))
        .route("/api/boards/{id}/archive", post(grids::archive))
        .route("/api/boards/{id}/restore", post(grids::restore))
        .route("/api/agents/available", get(grids::council::available))
        .route("/api/boards/{id}/agents", post(grids::council::add))
        .route("/api/boards/{id}/agents/role", post(grids::council::role))
        .route("/api/boards/{id}/agents/remove", post(grids::council::remove))
        .route("/api/grids/archived", get(grids::archived))
        .route("/api/grids/active", get(grids::active_grids::list))
        .route("/api/grids/{board}/huddle-history", get(grids::huddles::history::list).post(grids::huddles::history::save))
        .route("/api/grids/{board}/restore-review", post(grids::huddles::restore::request))
        .route("/sync/{board}", get(grids::upgrade))
        .route("/huddle/{board}/{id}", get(grids::huddles::upgrade))
        .route("/api/huddles/{id}", get(grids::huddles::details))
        // ChatForm on a phone (phone.rs)
        .route("/m", get(phone::page))
        .route("/m/{*place}", get(phone::page))
        .route("/m/assets/{name}", get(phone::file))
        .route("/m/foundation.webmanifest", get(phone::manifest))
        .route("/icons/{name}", get(phone::icon))
        .route("/sw.js", get(phone::worker))
        .route("/meet/{host}/{room}", get(meet::landing))
        .route("/grid/company/meetings", get(section_page::landing))
        .route("/grid/huddle/{board}/{portal}", get(section_page::huddle))
        .route("/grid/assets/huddle.css", get(section_page::huddle_css))
        .route("/grid/assets/meeting.js", get(section_page::client))
        .route("/grid/assets/peer.js", get(section_page::peer))
        .route("/grid/assets/meeting.css", get(section_page::css))
        .route("/grid/assets/tokens.css", get(section_page::tokens))
        .route("/meet/client.js", get(meet::script))
        .route("/meet/style.css", get(meet::style))
        .route("/api/meet", get(meet::account))
        .route("/api/meet/calendar", post(calendar::begin))
        .route("/api/meet/calendar/status", post(calendar::status))
        .route("/api/sections/{room}", get(section::read))
        .route("/api/sections/{room}/profiles", post(section::profiles))
        .route("/api/sections/{room}/presence", post(section::presence))
        .route("/api/sections/{room}/notes", post(section::notes))
        .layer(middleware::from_fn_with_state(st.clone(), reach::after_writes))
        .layer(middleware::from_fn_with_state(st.clone(), auth::cookie_origin_guard))
        .layer(cors)
        .with_state(st)
}
