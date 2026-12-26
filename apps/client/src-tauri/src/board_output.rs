//! A window that streams one grid (docs/screens.md) may only show that grid. Even a link
//! opened in the webview must not replace a shared display with another page.

const PREFIX: &str = "board-output-";

pub fn is(label: &str) -> bool {
    label.starts_with(PREFIX)
}

pub fn allows(label: &str, url: &tauri::Url, port: u16) -> bool {
    let Some(id) = label.strip_prefix(PREFIX) else {
        return true;
    };
    if !(1..=128).contains(&id.len())
        || !id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b':'))
    {
        return false;
    }
    let mut pairs = url.query_pairs();
    url.scheme() == "http"
        && url.host_str() == Some("localhost")
        && url.port() == Some(port)
        && url.username().is_empty()
        && url.password().is_none()
        && url.path() == "/"
        && pairs.next().is_some_and(|(k, v)| k == "output" && v == "1")
        && pairs.next().is_some_and(|(k, v)| k == "board" && v == id)
        && pairs.next().is_none()
}

#[cfg(test)]
mod tests {
    use super::allows;

    #[test]
    fn navigation_is_bound_to_the_one_output() {
        let accepts = |url: &str| allows("board-output-meeting", &url.parse().unwrap(), 31440);
        assert!(accepts("http://localhost:31440/?output=1&board=meeting#/board"));
        for wrong in [
            "http://localhost:31440/",
            "http://localhost:31440/?output=1&board=other",
            "http://localhost:31440/?output=1&board=meeting&board=other",
            "http://localhost:4410/?output=1&board=meeting",
            "http://localhost:31440/capture.html?output=1&board=meeting",
            "http://other.test:31440/?output=1&board=meeting",
        ] {
            assert!(!accepts(wrong));
        }
        assert!(allows("main", &"http://localhost:31440/".parse().unwrap(), 31440));
    }
}
