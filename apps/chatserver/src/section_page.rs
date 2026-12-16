//! A hosted section only needs the team's existing browser session. The URL
//! identifies the section, never its membership or an authentication token.
use axum::{
    http::header,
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
