//! Foundation for the iPhone. The app's own page is a small shell (Connect, Sign in); this side does the three
//! things that page cannot:
//!
//! - `check_server`: one GET of `/api/server` at an address the rule accepts (address.rs), to an address that
//!   resolves privately, with no redirects. It tells the shell what the server says it is.
//! - `open_foundation`: navigates this webview to the server's own page. With an invitation, the first page is
//!   the server's `/api/server`, where redeem.js exchanges the invitation same-origin (POST /auth/invite); the
//!   server sets its HttpOnly cookie for its own origin, and the page then moves to `/`.
//! - `take_return`: why the webview came back (the edge control, or a refused sign-in in the server's words).
//!
//! - Send (docs/send.md): the `send` plugin (crates/foundation-send-tauri) for the shell's Send tab, and, once
//!   Foundation has loaded signed in, register.js puts this phone on the team's list from the server's page.
//!
//! - The vault (docs/vault.md): the `vault` plugin (crates/foundation-vault-tauri) for the shell's Vault tab.
//!
//! No command runs code a caller supplies, opens a shell, reads a file or fetches an address a caller picks
//! beyond that one path. Commands answer only the app's own page: no capability names a remote origin, so a
//! server's page has no commands at all (capabilities/default.json).

mod address;

use serde::{Deserialize, Serialize};
use std::io::Read;
use std::net::{SocketAddr, ToSocketAddrs};
use std::sync::Mutex;
use std::time::Duration;
use tauri::plugin::{Builder as PluginBuilder, TauriPlugin};
use tauri::webview::PageLoadEvent;
use tauri::{Manager, Runtime, State, Url, Webview};

/// Runs at the start of every page; does nothing on the app's own (frame.js).
const FRAME_JS: &str = include_str!("frame.js");
const REDEEM_JS: &str = include_str!("redeem.js");
const REGISTER_JS: &str = include_str!("register.js");
/// A page asks to go back to Connect by navigating here. `.invalid` never resolves (RFC 6761), and the
/// navigation is stopped before any request is made.
const RETURN_HOST: &str = "connect.foundation-phone.invalid";

/// The body of POST /auth/invite, exactly (apps/server/src/network.ts redeemInvite). Never `bearer`.
#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
#[serde(untagged, deny_unknown_fields)]
enum Invitation {
    Link { code: String },
    Short { email: String, short: String },
}

impl Invitation {
    /// the shapes the server reads; anything else never reaches a page
    fn well_formed(&self) -> bool {
        match self {
            Invitation::Link { code } => (40..=64).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'),
            Invitation::Short { email, short } => {
                email.len() <= 254
                    && email.contains('@')
                    && !email.chars().any(|c| c.is_whitespace() || c.is_control())
                    && short.len() <= 32
                    && short.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == ' ')
            }
        }
    }
}

/// The server this webview has gone to, and the way back.
struct Visit {
    origin: Url,
    home: Url,
    /// waiting to be exchanged on the server's own page; taken once
    invitation: Option<Invitation>,
}

#[derive(Serialize, Clone)]
struct Returned {
    address: String,
    says: Option<String>,
}

#[derive(Default)]
struct Shell {
    visit: Mutex<Option<Visit>>,
    returned: Mutex<Option<Returned>>,
}

#[derive(Serialize)]
struct Answer {
    status: u16,
    body: String,
}

/// The addresses a host name resolves to, if every one of them is private (address.rs).
fn resolve_private(origin: &Url) -> Result<Vec<SocketAddr>, &'static str> {
    let host = origin.host_str().ok_or("unreachable")?;
    let port = origin.port_or_known_default().ok_or("unreachable")?;
    let found: Vec<SocketAddr> = (host.trim_matches(|c| c == '[' || c == ']'), port).to_socket_addrs().map_err(|_| "unreachable")?.collect();
    if found.is_empty() {
        return Err("unreachable");
    }
    if !found.iter().all(|a| address::private_ip(a.ip())) {
        return Err("not-private");
    }
    Ok(found)
}

fn ask(origin: &Url) -> Result<Answer, &'static str> {
    let pinned = resolve_private(origin)?;
    let agent = ureq::AgentBuilder::new()
        .redirects(0)
        .timeout(Duration::from_secs(6))
        .user_agent("Foundation phone")
        // connect only to what was just checked: a second lookup could answer differently
        .resolver(move |_: &str| Ok(pinned.clone()))
        .build();
    let url = origin.join("/api/server").map_err(|_| "unreachable")?;
    let response = match agent.get(url.as_str()).set("accept", "application/json").call() {
        Ok(r) | Err(ureq::Error::Status(_, r)) => r,
        Err(ureq::Error::Transport(_)) => return Err("unreachable"),
    };
    let status = response.status();
    let mut bytes = Vec::new();
    let _ = response.into_reader().take(64 * 1024).read_to_end(&mut bytes);
    Ok(Answer { status, body: String::from_utf8_lossy(&bytes).into_owned() })
}

/// What the server at `address` says it is: the status and body of its `GET /api/server`.
#[tauri::command]
async fn check_server(address: String) -> Result<Answer, &'static str> {
    let (origin, _) = address::accept(&address).map_err(|_| "not-private")?;
    tauri::async_runtime::spawn_blocking(move || ask(&origin)).await.map_err(|_| "unreachable")?
}

/// Open the server's page in this webview; with an invitation, sign in there first.
#[tauri::command]
fn open_foundation<R: Runtime>(webview: Webview<R>, shell: State<'_, Shell>, address: String, invitation: Option<Invitation>) -> Result<(), String> {
    let (origin, _) = address::accept(&address).map_err(|r| format!("address refused: {}", r.as_str()))?;
    if invitation.as_ref().is_some_and(|i| !i.well_formed()) {
        return Err("malformed invitation".into());
    }
    let mut home = webview.url().map_err(|e| e.to_string())?;
    home.set_query(None);
    home.set_fragment(None);
    // signing in starts on a page of the server's that draws nothing of its own, so the exchange is made
    // before Foundation's page loads; without an invitation the page opens as it is (the cookie may be there)
    let first = if invitation.is_some() { origin.join("/api/server").map_err(|e| e.to_string())? } else { origin.clone() };
    *shell.visit.lock().unwrap() = Some(Visit { origin, home, invitation });
    *shell.returned.lock().unwrap() = None;
    webview.navigate(first).map_err(|e| e.to_string())
}

/// Why the webview came back from a server, once.
#[tauri::command]
fn take_return(shell: State<'_, Shell>) -> Option<Returned> {
    shell.returned.lock().unwrap().take()
}

fn redeem_script(invitation: &Invitation) -> String {
    // serde_json escapes quotes and backslashes; an invitation is ASCII by well_formed's rule or an email
    format!("({REDEEM_JS})({}, window);", serde_json::to_string(invitation).expect("an invitation is plain strings"))
}

fn register_script(device: &foundation_send_tauri::Registration) -> String {
    format!("({REGISTER_JS})({});", serde_json::to_string(device).expect("a registration is plain data"))
}

fn same_origin(a: &Url, b: &Url) -> bool {
    a.origin() == b.origin()
}

/// The hooks on every page this webview loads.
fn frame<R: Runtime>() -> TauriPlugin<R> {
    PluginBuilder::new("phone-frame")
        .js_init_script(FRAME_JS.to_string())
        .on_navigation(|webview, url| {
            if url.host_str() != Some(RETURN_HOST) {
                return true;
            }
            let shell = webview.state::<Shell>();
            if let Some(visit) = shell.visit.lock().unwrap().take() {
                let says = url.query_pairs().find(|(k, _)| k == "says").map(|(_, v)| v.chars().take(300).collect::<String>()).filter(|s| !s.is_empty());
                *shell.returned.lock().unwrap() = Some(Returned { address: address::origin_of(&visit.origin), says });
                let webview = webview.clone();
                // after this navigation has been refused, not inside its decision
                tauri::async_runtime::spawn(async move {
                    let _ = webview.navigate(visit.home);
                });
            }
            false
        })
        .on_page_load(|webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let shell = webview.state::<Shell>();
            // only on the server the person chose, and only once
            let pending = match shell.visit.lock().unwrap().as_mut() {
                Some(visit) if same_origin(&visit.origin, payload.url()) => visit.invitation.take(),
                _ => None,
            };
            if let Some(invitation) = pending {
                let _ = webview.eval(redeem_script(&invitation));
                return;
            }
            // Foundation itself has loaded on the chosen server, signed in or not: if Send is receiving, put this
            // phone on the team's list (a refused request costs nothing; the server answers 401)
            let on_server = shell.visit.lock().unwrap().as_ref().is_some_and(|v| same_origin(&v.origin, payload.url()));
            if on_server && payload.url().path() == "/" {
                let webview = webview.clone();
                tauri::async_runtime::spawn(async move {
                    if let Some(device) = foundation_send_tauri::registration(webview.app_handle()).await {
                        let _ = webview.eval(register_script(&device));
                    }
                });
            }
        })
        .build()
}

/// Send, set up for a phone. Multicast waits for Apple's multicast entitlement, so the iPhone finds
/// devices by scanning its network, at addresses it has met, and by address. What arrives is kept in the
/// app's Documents, which the Files app shows. Someone asking to send something while the server's page has
/// the webview brings the shell back, on its Send tab, as a call would.
fn send<R: Runtime>() -> TauriPlugin<R> {
    foundation_send_tauri::init(foundation_send_tauri::Options {
        device_type: foundation_send::DeviceType::Mobile,
        device_model: if cfg!(target_os = "ios") { "iPhone".into() } else { "Foundation phone".into() },
        multicast: !cfg!(target_os = "ios"),
        save_dir: Box::new(|app: &tauri::AppHandle<R>| {
            let docs = if cfg!(target_os = "ios") { app.path().document_dir() } else { app.path().app_local_data_dir() };
            Ok(docs.map_err(|e| e.to_string())?.join("Received"))
        }),
        on_ask: Some(Box::new(|app: &tauri::AppHandle<R>| {
            let Some(webview) = app.get_webview_window("main") else { return };
            let shell = app.state::<Shell>();
            let home = match shell.visit.lock().unwrap().as_ref() {
                Some(v) if webview.url().is_ok_and(|u| same_origin(&v.origin, &u)) => v.home.clone(),
                _ => return,
            };
            let mut to = home;
            to.set_fragment(Some("send"));
            let _ = webview.navigate(to);
        })),
        default_alias: if cfg!(target_os = "ios") { "iPhone".into() } else { "Foundation phone".into() },
    })
}

/// The vault, kept in the app's own data; this phone's ways into it stay in its keychain.
fn vault<R: Runtime>() -> TauriPlugin<R> {
    use tauri_plugin_opener::OpenerExt;
    let own = |app: &tauri::AppHandle<R>| app.path().app_local_data_dir().map(|d| d.join("vault")).map_err(|e| e.to_string());
    foundation_vault_tauri::init(foundation_vault_tauri::Options {
        vault: Box::new(move |app| own(app).map(|d| d.join(foundation_vault_tauri::drives::FILE))),
        here: Box::new(own),
        carried: false,
        app_goes_along: false,
        open: Box::new(|app, link| app.opener().open_url(link, None::<&str>).map_err(|e| e.to_string())),
        opened: Box::new(|_, _| {}),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Shell::default())
        .plugin(frame())
        .plugin(send())
        .plugin(tauri_plugin_opener::init())
        .plugin(vault())
        .invoke_handler(tauri::generate_handler![check_server, open_foundation, take_return])
        .run(tauri::generate_context!())
        .expect("Foundation could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    const CODE: &str = "q3Vx0dQ3Vx0dq3Vx0dQ3Vx0dq3Vx0dQ3Vx0dq3Vx0d_-";

    #[test]
    fn an_invitation_is_the_servers_body_and_nothing_else() {
        let link: Invitation = serde_json::from_str(&format!(r#"{{"code":"{CODE}"}}"#)).unwrap();
        assert_eq!(serde_json::to_string(&link).unwrap(), format!(r#"{{"code":"{CODE}"}}"#));
        let short: Invitation = serde_json::from_str(r#"{"email":"lin@example.com","short":"HQ7RT-M4KWA"}"#).unwrap();
        assert_eq!(serde_json::to_string(&short).unwrap(), r#"{"email":"lin@example.com","short":"HQ7RT-M4KWA"}"#);
        // never a bearer: the session stays the server's cookie
        assert!(serde_json::from_str::<Invitation>(&format!(r#"{{"code":"{CODE}","bearer":true}}"#)).is_err());
    }

    #[test]
    fn a_malformed_invitation_never_reaches_a_page() {
        assert!(Invitation::Link { code: CODE.into() }.well_formed());
        assert!(!Invitation::Link { code: "short".into() }.well_formed());
        assert!(!Invitation::Link { code: format!("{}\");alert(1);(\"", &CODE[..30]) }.well_formed());
        assert!(Invitation::Short { email: "lin@example.com".into(), short: "HQ7RT-M4KWA".into() }.well_formed());
        assert!(!Invitation::Short { email: "lin@example.com".into(), short: "HQ7RT\");x(\"".into() }.well_formed());
        assert!(!Invitation::Short { email: "lin @example.com".into(), short: "HQ7RT-M4KWA".into() }.well_formed());
    }

    #[test]
    fn the_sign_in_script_carries_the_invitation_as_data() {
        let script = redeem_script(&Invitation::Short { email: "a\"b@example.com".into(), short: "HQ7RT-M4KWA".into() });
        assert!(script.contains(r#"{"email":"a\"b@example.com","short":"HQ7RT-M4KWA"}, window);"#));
        assert!(script.contains("\"/auth/invite\""));
    }

    #[test]
    fn the_register_script_carries_the_device_as_data() {
        let script = register_script(&foundation_send_tauri::Registration {
            fingerprint: "a".repeat(64),
            alias: "Josh's \"iPhone\"</script>".into(),
            device_type: foundation_send::DeviceType::Mobile,
            port: 53317,
            addresses: vec!["192.168.1.20".parse().unwrap()],
        });
        assert!(script.contains("\"/api/devices\""));
        assert!(script.contains(r#""alias":"Josh's \"iPhone\"</script>""#));
        assert!(script.contains(r#""deviceType":"mobile""#));
        assert!(script.ends_with(");"));
    }

    #[test]
    fn a_loopback_or_public_address_is_never_asked() {
        for typed in ["http://127.0.0.1:4410", "http://localhost:4410", "https://foundation.example.com", "http://169.254.1.1"] {
            assert!(address::accept(typed).is_err(), "{typed}");
        }
        // a name the rule accepts by its spelling is still refused when it resolves to this computer
        assert_eq!(resolve_private(&Url::parse("http://localhost:1").unwrap()), Err("not-private"));
    }
}
