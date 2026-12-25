//! ChatForm on a phone, at `/m`: a page to sign in on, read and write from, and put on a Home Screen, where the
//! desktop app isn't (src/phone/). Hand-written and built into the server, as the meeting pages are.
//!
//! The page itself holds nothing of anyone's: it is the same for everyone, and asks `/api/chat` as the person signed in
//! to it. It is never kept by the service worker, which only shows notifications (src/phone/sw.js).

use axum::{
    extract::{Path, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};

use crate::{St, util::hash_token};

/// An address of this page, and so one a sign-in may return to: `/m`, `/m/new`, `/m/settings`, `/m/c/<channel>`, a
/// message in it (`/<seq>`) or a thread (`/t/<message>`). Nothing else passes: no host, query, dot or encoded
/// character, so what comes in a sign-in's address can only ever lead back here. words.js `placeOf` reads the same.
pub fn is_place(path: &str) -> bool {
    let id = |s: &str| (1..=80).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let seq = |s: &str| (1..=15).contains(&s.len()) && !s.starts_with('0') && s.bytes().all(|b| b.is_ascii_digit());
    let Some(rest) = path.strip_prefix("/m") else { return false };
    match rest.split('/').collect::<Vec<_>>()[..] {
        [""] | ["", "new" | "settings"] => true,
        ["", "c", channel] => id(channel),
        ["", "c", channel, n] => id(channel) && seq(n),
        ["", "c", channel, "t", root] => id(channel) && id(root),
        _ => false,
    }
}

/// the page, for any address of its own; one that isn't goes to the conversations
pub async fn page(State(st): State<St>, uri: axum::http::Uri) -> Response {
    if !is_place(uri.path()) {
        return axum::response::Redirect::to("/m").into_response();
    }
    let socket = st.cfg.public_url.replacen("http", "ws", 1);
    let policy = format!(
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' {socket}; img-src 'self' blob:; media-src 'self' blob:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    );
    (
        [
            (header::CONTENT_TYPE, "text/html; charset=utf-8"),
            (header::CONTENT_SECURITY_POLICY, policy.as_str()),
            (header::REFERRER_POLICY, "no-referrer"),
            (header::CACHE_CONTROL, "no-cache"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::HeaderName::from_static("permissions-policy"), "camera=(), microphone=(), geolocation=(), display-capture=()"),
            (header::HeaderName::from_static("x-robots-tag"), "noindex, nofollow"),
        ],
        include_str!("phone/page.html"),
    )
        .into_response()
}

/// a file of the page's, asked for again each time and sent again only when it changed
fn asset(headers: &HeaderMap, mime: &'static str, body: &'static [u8]) -> Response {
    let tag = format!("\"{}\"", &hash_token(&String::from_utf8_lossy(body))[..32]);
    let same = headers.get(header::IF_NONE_MATCH).is_some_and(|v| v.as_bytes() == tag.as_bytes());
    let mut res = if same { StatusCode::NOT_MODIFIED.into_response() } else { body.into_response() };
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static(mime));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.insert(header::ETAG, HeaderValue::from_str(&tag).expect("hex"));
    res
}

pub async fn file(headers: HeaderMap, Path(name): Path<String>) -> Response {
    match name.as_str() {
        "app.js" => asset(&headers, "text/javascript; charset=utf-8", include_bytes!("phone/app.js")),
        "words.js" => asset(&headers, "text/javascript; charset=utf-8", include_bytes!("phone/words.js")),
        "style.css" => asset(&headers, "text/css; charset=utf-8", include_bytes!("phone/style.css")),
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

pub async fn manifest(headers: HeaderMap) -> Response {
    asset(&headers, "application/manifest+json", include_bytes!("phone/foundation.webmanifest"))
}

/// at the top of the server, so that it may speak for all of it
pub async fn worker(headers: HeaderMap) -> Response {
    asset(&headers, "text/javascript; charset=utf-8", include_bytes!("phone/sw.js"))
}

/// Foundation's mark on a Home Screen and in a notification
pub async fn icon(headers: HeaderMap, Path(name): Path<String>) -> Response {
    let body: &'static [u8] = match name.as_str() {
        "apple-touch-180.png" => include_bytes!("phone/icons/apple-touch-180.png"),
        "foundation-192.png" => include_bytes!("phone/icons/foundation-192.png"),
        "foundation-512.png" => include_bytes!("phone/icons/foundation-512.png"),
        "foundation-maskable-512.png" => include_bytes!("phone/icons/foundation-maskable-512.png"),
        "mark-96.png" => include_bytes!("phone/icons/mark-96.png"),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    asset(&headers, "image/png", body)
}

#[cfg(test)]
mod tests {
    use super::is_place;

    #[test]
    fn a_sign_in_returns_only_to_a_place_on_this_page() {
        for yes in ["/m", "/m/new", "/m/settings", "/m/c/general", "/m/c/ch_9-Z", "/m/c/general/12", "/m/c/general/t/m_1"] {
            assert!(is_place(yes), "{yes}");
        }
        let long = format!("/m/c/{}", "a".repeat(81));
        for no in [
            "", "/", "/m/", "/mm", "/meet/x/y", "m", "//evil.example", "//evil.example/m", "/m//evil.example", "/m/../admin/access", "/m/c/..", "/m/c/a/../b", "/m/c/a%2fb",
            "/m/c/a/0", "/m/c/a/01", "/m/c/a/1x", "/m/c/a/-1", "/m/c/a/1234567890123456", "/m/c/a/1/", "/m/c/a/t/", "/m/c/a/t/b/c", "/m/c/", "/m?x=1", "/m/c/a#b", "/m/c/a\\b", "https://evil.example/m",
            "/m/settings/x", "/\\evil.example", "/m/c/a\r\nset-cookie: x", &long,
        ] {
            assert!(!is_place(no), "{no}");
        }
    }
}
