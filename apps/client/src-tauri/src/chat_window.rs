//! ChatForm's Windows shortcut, tray item and in-app button all share one window.
//! Only the two app pages exchange destinations. The OS can ask to show chat, never
//! supply an address, a conversation, a server or credentials.

use crate::chat_identity;
use serde::{Deserialize, Serialize};
use std::ffi::OsStr;
use std::sync::{mpsc, Mutex};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LABEL: &str = "chatform";
const PATH: &str = "/chatform/index.html";

/// Registered only for the regular app with its own localhost server.
#[derive(Default)]
pub struct ChatWindow(Mutex<()>);

pub fn available(app: &AppHandle) -> bool {
    app.try_state::<ChatWindow>().is_some()
}

pub fn requested<T: AsRef<OsStr>>(mut args: impl Iterator<Item = T>) -> bool {
    args.next().is_some_and(|a| a.as_ref() == "--chatform") && args.next().is_none()
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Target {
    Chat {
        hash: String,
    },
    Show {},
    Settings {},
    Grid {
        board: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        object: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        section: Option<String>,
    },
}

fn id(s: &str, limit: usize) -> bool {
    (1..=limit).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}

// chat/window.ts chatPlace, without the leading '#'.
fn chat_route(fragment: &str) -> bool {
    let mut parts = fragment.split('/');
    parts.next() == Some("") && parts.next() == Some("chat") && parts.enumerate().all(|(i, part)| i < 8 && id(part, 80))
}

impl Target {
    fn allowed(&self, sender: &str) -> bool {
        match self {
            Self::Chat { hash } => sender == "main" && hash.strip_prefix('#').is_some_and(chat_route),
            Self::Show {} | Self::Settings {} => sender == LABEL,
            Self::Grid { board, object, section } => sender == LABEL && id(board, 200) && object.iter().chain(section).all(|s| id(s, 200)),
        }
    }
}

fn port() -> u16 {
    if tauri::is_dev() {
        1430
    } else {
        crate::PORT
    }
}

fn own_origin(url: &Url) -> bool {
    url.scheme() == "http"
        && url.host_str() == Some("localhost")
        && url.port() == Some(port())
        && url.username().is_empty()
        && url.password().is_none()
}

pub fn own_page(url: &Url) -> bool {
    // A local search can contain encoded words. This fragment stays in this window.
    // Only a validated chat_route can cross from Foundation to ChatForm.
    own_origin(url)
        && url.path() == PATH
        && url.query().is_none()
        && url.fragment().is_none_or(|part| part == "/chat" || part.starts_with("/chat/"))
}

fn page(hash: &str) -> Url {
    format!("http://localhost:{}{PATH}{hash}", port())
        .parse()
        .expect("ChatForm loopback URL")
}

// ChatForm.tsx supplies the unread count. No account, grid or message text in the taskbar.
fn title(text: &str) -> &str {
    let count = text.strip_prefix('(').and_then(|s| s.strip_suffix(") ChatForm"));
    if count.is_some_and(|n| n.parse::<u32>().is_ok()) {
        text
    } else {
        "ChatForm"
    }
}

fn build(app: &AppHandle, url: Url) -> tauri::Result<WebviewWindow> {
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("ChatForm")
        .icon(tauri::image::Image::from_icon_resource(32513u16, 64, 64)?)?
        .inner_size(1120.0, 800.0)
        .min_inner_size(420.0, 480.0)
        .center()
        .visible(false)
        .decorations(true)
        .disable_drag_drop_handler()
        .on_navigation(own_page)
        .on_document_title_changed(|win, text| {
            let _ = win.set_title(title(&text));
        })
        .on_permission_request(|webview, kind| match kind {
            PermissionKind::Notifications if webview.url().is_ok_and(|url| own_page(&url)) => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .build()
        .inspect(|w| crate::revive::watch(app, w))
}

/// WebView2 creation can deadlock from a synchronous window or tray callback. Only
/// workers enter here, one at a time, including two launches while the first loads.
fn open(app: &AppHandle, hash: Option<&str>) -> Result<(), String> {
    let state = app.try_state::<ChatWindow>().ok_or("ChatForm is unavailable.")?;
    let _opening = state.0.lock().map_err(|_| "Could not open ChatForm.")?;
    let win = if let Some(win) = app.get_webview_window(LABEL) {
        // A tray press or another launch leaves the conversation and any draft alone.
        if let Some(hash) = hash {
            let target = page(hash);
            if win.url().map_err(|e| e.to_string())? != target {
                win.navigate(target).map_err(|e| e.to_string())?;
            }
        }
        win
    } else {
        let win = build(app, page(hash.unwrap_or("#/chat"))).map_err(|e| e.to_string())?;
        // Set shell properties in the window's COM apartment before it first appears.
        let (tx, rx) = mpsc::channel();
        let new = win.clone();
        win.run_on_main_thread(move || {
            let _ = tx.send(chat_identity::identify(&new));
        })
        .map_err(|e| e.to_string())?;
        if let Err(error) = rx.recv().map_err(|e| e.to_string())? {
            let _ = win.destroy();
            return Err(error);
        }
        win
    };
    win.unminimize()
        .and_then(|_| win.show())
        .and_then(|_| win.set_focus())
        .map_err(|e| e.to_string())
}

pub fn launch(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = open(&app, None) {
            eprintln!("[chatform] couldn't open the window: {error}");
            crate::reopen(&app, None);
        }
    });
}

pub fn clear(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(LABEL) {
        chat_identity::clear(&win);
    }
}

#[tauri::command]
pub async fn chat_window(window: WebviewWindow, target: Target) -> Result<(), String> {
    let app = window.app_handle().clone();
    let url = window.url().map_err(|e| e.to_string())?;
    if !available(&app) || !target.allowed(window.label()) || !own_origin(&url) || (window.label() == LABEL && !own_page(&url)) {
        return Err("Use the Foundation or ChatForm window.".into());
    }
    if let Target::Chat { hash } = target {
        return tauri::async_runtime::spawn_blocking(move || open(&app, Some(&hash)))
            .await
            .map_err(|e| e.to_string())?;
    }
    if !matches!(target, Target::Show {}) {
        app.emit_to("main", "chatform-open", target).map_err(|e| e.to_string())?;
    }
    crate::reopen(&app, None);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn accepts(sender: &str, value: Value) -> bool {
        serde_json::from_value::<Target>(value).is_ok_and(|target| target.allowed(sender))
    }

    #[test]
    fn shortcut_takes_only_the_one_switch() {
        assert!(requested(["--chatform"].into_iter()));
        assert!(!requested(std::iter::empty::<String>()));
        for other in ["--chat", "--chatform=general", "--chatform ", "foundation://chat/room/1"] {
            assert!(!requested([other].into_iter()));
            assert!(!requested([other, "--chatform"].into_iter()));
            assert!(!requested(["--chatform", other].into_iter()));
        }
    }

    #[test]
    fn taskbar_title_shows_only_the_unread_count() {
        assert_eq!(title("(27) ChatForm"), "(27) ChatForm");
        assert_eq!(title("Private group - ChatForm"), "ChatForm");
        assert_eq!(title("(private) ChatForm"), "ChatForm");
        assert_eq!(title("ChatForm"), "ChatForm");
    }

    #[test]
    fn only_main_can_open_a_bounded_chat_route() {
        for hash in [
            "#/chat",
            "#/chat/chat/work-4/t/a_8/at/17",
            &format!("#/chat{}", format!("/{}", "a".repeat(80)).repeat(8)),
        ] {
            let chat = json!({"kind":"chat","hash":hash});
            assert!(accepts("main", chat.clone()));
            assert!(!accepts(LABEL, chat.clone()));
            assert!(!accepts("clipboard", chat));
            assert!(own_page(&page(hash)));
        }
        for hash in [
            "",
            "/chat",
            "#/chatting",
            "#/chat/",
            "#/chat//x",
            "#/chat/%2F",
            "#/chat/a?token=x",
            "#/chat/..",
            "#/chat/a\n",
            "#/chat/x#foo",
            "#/board",
            "https://other.test/",
            "#/chat/1/2/3/4/5/6/7/8/9",
            &format!("#/chat/{}", "a".repeat(81)),
        ] {
            assert!(!accepts("main", json!({"kind":"chat","hash":hash})), "{hash:?}");
        }
    }

    #[test]
    fn only_chat_can_show_foundation_or_open_a_typed_place() {
        for target in [
            json!({"kind":"show"}),
            json!({"kind":"settings"}),
            json!({"kind":"grid","board":"studio_1"}),
            json!({"kind":"grid","board":"a","object":"item-1","section":"s"}),
            json!({"kind":"grid","board":"x".repeat(200),"section":"y".repeat(200)}),
        ] {
            assert!(accepts(LABEL, target.clone()));
            assert!(!accepts("main", target.clone()));
            assert!(!accepts("capture", target.clone()));
            // The main page gets exactly the typed fields, no nulls or defaults.
            let event = serde_json::from_value::<Target>(target.clone()).unwrap();
            assert_eq!(serde_json::to_value(event).unwrap(), target);
        }
        for bad in [
            json!({"kind":"show","hash":"#/board"}),
            json!({"kind":"settings","url":"https://other.test/"}),
            json!({"kind":"grid","board":"b","label":"not shared"}),
            json!({"kind":"grid","section":"s"}),
            json!({"kind":"grid","board":""}),
            json!({"kind":"grid","board":"a&focus=b"}),
            json!({"kind":"grid","board":"g","object":"../x"}),
            json!({"kind":"grid","board":"g","section":"x".repeat(201)}),
            json!({"kind":"grid","board":"g","section":"#","object":"x"}),
        ] {
            assert!(!accepts(LABEL, bad));
        }
    }

    #[test]
    fn chat_page_stays_on_the_app_origin_and_entry_point() {
        let search = "#/chat/chat/search/a%20phrase";
        assert!(own_page(&page(search)));
        assert!(!accepts("main", json!({"kind":"chat","hash":search})));
        for wrong in [
            format!("http://user@localhost:{}{PATH}", port()),
            format!("http://localhost:{}/index.html#/chat", port()),
            format!("http://localhost:{}{PATH}?token=x", port()),
            format!("http://localhost:{}{PATH}#/board", port()),
            format!("http://remote.test:{}{PATH}", port()),
            format!("https://localhost:{}{PATH}", port()),
            format!("http://localhost:4410{PATH}"),
        ] {
            assert!(!own_page(&wrong.parse().unwrap()), "{wrong}");
        }
    }
}
