//! Which browser profile a sign-in opens in (2026-12-28, Josh: "ask which chrome client the user wants to login
//! with"). A person is often signed in to Google as their company in one Chrome profile and as themself in another,
//! and the system opens whichever was used last. So the sign-in page asks.
//!
//! The profiles are what the browser itself lists: its `Local State` file, beside the profiles, which names each one
//! and the Google account it is signed in to. That file is the only one read: no cookie, history or password. The
//! list goes to Foundation's own window, which shows it and sends it nowhere. A page is opened with the browser's
//! own `--profile-directory`, only in a profile that is on the list and only on a person's press.

use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;

struct Browser {
    id: &'static str,
    name: &'static str,
    /// where it keeps its profiles, from the person's own data folder
    data: &'static str,
    /// the program: under Program Files or the person's own programs (Windows), an app's name (macOS), a command (Linux)
    program: &'static str,
}

#[cfg(windows)]
const BROWSERS: [Browser; 3] = [
    Browser { id: "chrome", name: "Chrome", data: r"Google\Chrome\User Data", program: r"Google\Chrome\Application\chrome.exe" },
    Browser { id: "edge", name: "Edge", data: r"Microsoft\Edge\User Data", program: r"Microsoft\Edge\Application\msedge.exe" },
    Browser { id: "brave", name: "Brave", data: r"BraveSoftware\Brave-Browser\User Data", program: r"BraveSoftware\Brave-Browser\Application\brave.exe" },
];
#[cfg(target_os = "macos")]
const BROWSERS: [Browser; 3] = [
    Browser { id: "chrome", name: "Chrome", data: "Library/Application Support/Google/Chrome", program: "Google Chrome" },
    Browser { id: "edge", name: "Edge", data: "Library/Application Support/Microsoft Edge", program: "Microsoft Edge" },
    Browser { id: "brave", name: "Brave", data: "Library/Application Support/BraveSoftware/Brave-Browser", program: "Brave Browser" },
];
#[cfg(all(unix, not(target_os = "macos")))]
const BROWSERS: [Browser; 3] = [
    Browser { id: "chrome", name: "Chrome", data: ".config/google-chrome", program: "google-chrome" },
    Browser { id: "edge", name: "Edge", data: ".config/microsoft-edge", program: "microsoft-edge" },
    Browser { id: "brave", name: "Brave", data: ".config/BraveSoftware/Brave-Browser", program: "brave-browser" },
];

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    browser: &'static str,
    browser_name: &'static str,
    /// the profile's folder, which is how the browser is told which one
    dir: String,
    name: String,
    /// the Google (or Microsoft) account it is signed in to; empty when it is signed in to none
    email: String,
    /// when it was last used, in seconds
    active: f64,
}

/// a profile's folder is one plain name inside the browser's own: "Default", "Profile 3"
fn plain(dir: &str) -> bool {
    !dir.is_empty() && dir.len() <= 80 && dir.chars().all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '_' || c == '-') && !dir.starts_with(['-', ' '])
}

fn listed(browser: &Browser, state: &Value) -> Vec<Profile> {
    let Some(cache) = state.pointer("/profile/info_cache").and_then(Value::as_object) else { return vec![] };
    let text = |p: &Value, key: &str| p.get(key).and_then(Value::as_str).unwrap_or("").trim().chars().take(120).collect::<String>();
    cache
        .iter()
        .filter(|(dir, _)| plain(dir))
        .map(|(dir, p)| {
            let name = [text(p, "name"), text(p, "gaia_name"), dir.clone()].into_iter().find(|n| !n.is_empty()).unwrap_or_default();
            Profile { browser: browser.id, browser_name: browser.name, dir: dir.clone(), name, email: text(p, "user_name"), active: p.get("active_time").and_then(Value::as_f64).unwrap_or(0.0) }
        })
        .collect()
}

fn home() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "LOCALAPPDATA" } else { "HOME" }).map(PathBuf::from)
}

#[cfg(windows)]
fn program(browser: &Browser) -> Option<PathBuf> {
    ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].iter().filter_map(std::env::var_os).map(|root| Path::new(&root).join(browser.program)).find(|p| p.is_file())
}
#[cfg(target_os = "macos")]
fn program(browser: &Browser) -> Option<PathBuf> {
    let app = format!("Applications/{}.app", browser.program);
    [PathBuf::from("/"), home()?].into_iter().map(|root| root.join(&app)).find(|p| p.is_dir())
}
#[cfg(all(unix, not(target_os = "macos")))]
fn program(browser: &Browser) -> Option<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH")?).map(|dir| dir.join(browser.program)).find(|p| p.is_file())
}

fn profiles() -> Vec<Profile> {
    let Some(home) = home() else { return vec![] };
    BROWSERS
        .iter()
        .filter(|b| program(b).is_some())
        .filter_map(|b| {
            let file = home.join(b.data).join("Local State");
            let state = serde_json::from_slice::<Value>(&std::fs::read(file).ok()?).ok()?;
            Some(listed(b, &state))
        })
        .flatten()
        .collect()
}

/// a page a sign-in opens: https, or this computer's own server
fn page(url: &str) -> bool {
    let Ok(u) = url.parse::<tauri::Url>() else { return false };
    let here = matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    u.username().is_empty() && u.password().is_none() && (u.scheme() == "https" || (u.scheme() == "http" && here))
}

fn sign_in_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    let url = window.url().map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if window.label() == crate::chat_window::LABEL && crate::chat_window::own_page(&url) {
        return Ok(());
    }
    let port = url.port();
    let own = url.scheme() == "http" && url.host_str() == Some("localhost") && (port == Some(crate::PORT) || (tauri::is_dev() && port == Some(1430)));
    if window.label() == "main" && own { Ok(()) } else { Err("Use Foundation desktop.".into()) }
}

/// the profiles of the browsers on this computer, for the sign-in page to ask with
#[tauri::command]
pub async fn browser_profiles(window: tauri::WebviewWindow) -> Result<Vec<Profile>, String> {
    sign_in_window(&window)?;
    tauri::async_runtime::spawn_blocking(profiles).await.map_err(|e| e.to_string())
}

/// open a sign-in page in the profile a person pressed
#[tauri::command]
pub async fn open_in_profile(window: tauri::WebviewWindow, browser: String, dir: String, url: String) -> Result<(), String> {
    sign_in_window(&window)?;
    if !page(&url) {
        return Err("That isn't a page to open.".into());
    }
    let url = url.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        if !profiles().iter().any(|p| p.browser == browser && p.dir == dir) {
            return Err("That profile isn't on this computer any more.".to_string());
        }
        let found = BROWSERS.iter().find(|b| b.id == browser).and_then(program).ok_or("That browser isn't on this computer any more.")?;
        let which = format!("--profile-directory={dir}");
        // the address goes as one argument, never through a shell
        #[cfg(target_os = "macos")]
        let started = std::process::Command::new("open").arg("-na").arg(&found).arg("--args").arg(which).arg(url.as_str()).spawn();
        #[cfg(not(target_os = "macos"))]
        let started = std::process::Command::new(&found).arg(which).arg(url.as_str()).spawn();
        started.map(|_| ()).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_browsers_own_list_is_read() {
        let state = serde_json::json!({ "profile": { "info_cache": {
            "Default": { "name": "Ada", "user_name": "ada@example.com", "active_time": 12.5, "gaia_name": "Ada L" },
            "Profile 1": { "name": "", "gaia_name": "Work", "user_name": "" },
            "../elsewhere": { "name": "no" },
            "--flag": { "name": "no" }
        } } });
        let got = listed(&BROWSERS[0], &state);
        assert_eq!(got.len(), 2);
        assert_eq!((got[0].dir.as_str(), got[0].name.as_str(), got[0].email.as_str(), got[0].active), ("Default", "Ada", "ada@example.com", 12.5));
        assert_eq!((got[1].name.as_str(), got[1].email.as_str()), ("Work", ""));
        assert!(listed(&BROWSERS[0], &serde_json::json!({})).is_empty());
    }

    #[test]
    fn only_a_page_is_opened() {
        for ok in ["https://accounts.google.com/o/oauth2/v2/auth?x=1", "http://localhost:4410/auth", "http://127.0.0.1:4410/"] {
            assert!(page(ok), "{ok}");
        }
        for bad in ["http://example.com/", "file:///C:/x", "javascript:alert(1)", "chrome://settings", "--load-extension=x", "https://a:b@example.com/", ""] {
            assert!(!page(bad), "{bad}");
        }
    }
}
