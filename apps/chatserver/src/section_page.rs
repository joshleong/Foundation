//! A hosted section only needs the team's existing browser session. The URL
//! identifies the section, never its membership or an authentication token.
use axum::{
    http::header,
    response::{Html, IntoResponse, Response},
};

pub async fn landing() -> Response {
    ([
        (header::CONTENT_SECURITY_POLICY, "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' wss: ws:; img-src 'self' data:; media-src blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::CACHE_CONTROL, "no-store"),
    ], Html(include_str!("section.html"))).into_response()
}

fn asset(mime: &'static str, body: &'static str) -> Response {
    ([(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, "no-cache")], body).into_response()
}

pub async fn client() -> Response {
    asset("text/javascript; charset=utf-8", include_str!("sectionClient.js"))
}
pub async fn peer() -> Response {
    asset("text/javascript; charset=utf-8", include_str!("sectionPeer.js"))
}
pub async fn css() -> Response {
    asset("text/css; charset=utf-8", include_str!("section.css"))
}
pub async fn tokens() -> Response {
    asset("text/css; charset=utf-8", include_str!("sectionTokens.css"))
}
