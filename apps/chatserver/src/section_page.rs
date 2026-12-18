//! A hosted section only needs the team's existing browser session. The URL
//! identifies the section, never its membership or an authentication token.
use axum::{
    extract::State,
    http::{HeaderValue, StatusCode, Uri, header},
    response::{Html, IntoResponse, Response},
};

pub async fn landing(uri: axum::http::Uri) -> Response {
    // The embedded client never uses cookies. The standalone page cannot be framed.
    let ancestors = if uri.query() == Some("embed=1") {
        "http://localhost:* http://127.0.0.1:* http://tauri.localhost https://tauri.localhost tauri://localhost"
    } else { "'none'" };
    let policy = format!("default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' wss: ws:; img-src 'self' data: https://lh3.googleusercontent.com; media-src blob:; base-uri 'none'; frame-ancestors {ancestors}; form-action 'none'");
    ([
        (header::CONTENT_SECURITY_POLICY, policy.as_str()),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::CACHE_CONTROL, "no-store"),
    ], Html(include_str!("section.html"))).into_response()
}

// The installed app understands one shared origin. Never infer it from a request header.
pub fn huddle_links(cfg: &crate::Config) -> bool {
    cfg.public_url == "https://foundation-chatserver.vercel.app"
        || (cfg.dev_login && !cfg.on_vercel && url::Url::parse(&cfg.public_url).is_ok_and(|url| {
            url.scheme() == "http"
                && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
                && url.origin().ascii_serialization() == cfg.public_url
        }))
}

/// Show the same handoff whether or not the room exists. Only the desktop
/// resolves its name and membership, under the account selected there.
pub async fn huddle(State(st): State<crate::St>, uri: Uri) -> Response {
    let path = uri.path().strip_prefix("/grid").unwrap_or_default();
    // Validate the raw path (including the two IDs) before interpolating it.
    // Encoded separators, punctuation, query strings and extra paths never pass.
    let mut response = if huddle_links(&st.cfg) && uri.query().is_none() && crate::grids::huddles::ticket_path(path) {
        Html(include_str!("huddleLink.html").replace("{{path}}", path)).into_response()
    } else {
        (StatusCode::NOT_FOUND, "Invalid Huddle link. Ask the organizer for a new link.").into_response()
    };
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(
        "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"));
    headers.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert("permissions-policy", HeaderValue::from_static("camera=(), microphone=(), display-capture=()"));
    headers.insert("x-robots-tag", HeaderValue::from_static("noindex, nofollow"));
    response
}

pub async fn huddle_css() -> Response {
    asset("text/css; charset=utf-8", include_str!("huddleLink.css"))
}

fn asset(mime: &'static str, body: &'static str) -> Response {
    ([(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, "no-cache")], body).into_response()
}

pub async fn client() -> Response {
    asset("text/javascript; charset=utf-8", concat!(include_str!("sectionClient.js"), "\n", include_str!("transcriptScroll.js")))
}
pub async fn peer() -> Response {
    asset("text/javascript; charset=utf-8", include_str!("sectionPeer.js"))
}
pub async fn css() -> Response {
    asset("text/css; charset=utf-8", concat!(include_str!("section.css"), "\n", include_str!("transcriptScroll.css")))
}
pub async fn tokens() -> Response {
    asset("text/css; charset=utf-8", include_str!("sectionTokens.css"))
}
