//! Foundation's desktop shell.
//!
//! In `tauri dev` the window shows the Vite dev server (:1430), which proxies the
//! Foundation server, so everything is same-origin.
//!
//! Packaged, the window is served by the app itself from http://localhost:31440
//! (tauri-plugin-localhost) instead of Tauri's own scheme (http://tauri.localhost
//! on Windows, tauri://localhost on macOS). Cookies are matched by host, not port,
//! so a Foundation server on http://localhost:4410 is the same site: its
//! SameSite=Lax session cookie, the sync WebSocket and SSE all reach it, and its
//! CORS admits this window's fixed origin by name (apps/server/src/origins.ts; not
//! any other localhost port). The bundled client still opens when
//! the server is down, so the device's board copies keep working offline.

mod board_output;
mod browsers;
mod camera_follow;
mod capture;
mod carried;
#[cfg(windows)]
mod chat_identity;
#[cfg(windows)]
mod chat_window;
mod clipboard;
mod control;
mod code_sessions;
#[cfg(target_os = "macos")]
mod full_screen;
mod helper;
mod local_server;
#[cfg(windows)]
mod notify_permission;
mod revive;
mod send;
mod server;
mod shell_path;
mod t3_here;
mod team_link;
mod tucked;
mod vault;
mod window_size;

use std::net::TcpListener;
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};
use team_link::{Destination, TeamLink};

/// The packaged window's origin. Fixed, because the origin keys the device's offline
/// board copies (IndexedDB) and localStorage: change it and they're left behind.
/// Above 15000 and below 32768 on purpose: Windows reserves blocks of its dynamic
/// port range for Hyper-V and WSL at boot (bind fails with WSAEACCES), and that range
/// is 49152+ by default but 1024–15000 on some machines; Linux and macOS hand out
/// ephemeral ports from 32768 and 49152.
/// `FOUNDATION_DESKTOP_PORT` at build time moves it, for a check build installed beside
/// the real app (its own origin, so its own offline copies); release builds never set it.
const PORT: u16 = match option_env!("FOUNDATION_DESKTOP_PORT") {
    Some(p) => parse_port(p),
    None => 31440,
};

const fn parse_port(s: &str) -> u16 {
    let b = s.as_bytes();
    let mut i = 0;
    let mut n: u32 = 0;
    while i < b.len() {
        assert!(b[i] >= b'0' && b[i] <= b'9', "FOUNDATION_DESKTOP_PORT must be a number");
        n = n * 10 + (b[i] - b'0') as u32;
        i += 1;
    }
    assert!(n > 0 && n < 65536, "FOUNDATION_DESKTOP_PORT must be a port");
    n as u16
}

/// Whether nothing else serves http://localhost:PORT. "localhost" can mean 127.0.0.1 or
/// ::1, and a server on one family doesn't stop a bind on the other: the window would
/// then load whichever the WebView resolves first, which can be another app's page (an
/// installed Foundation of another version did exactly that, 2026-11-08). So both must
/// be free; a family this computer doesn't have (no IPv6) doesn't count against it.
fn port_free(port: u16) -> bool {
    use std::io::ErrorKind::{AddrInUse, PermissionDenied};
    for host in ["127.0.0.1", "::1"] {
        if let Err(e) = TcpListener::bind((host, port)) {
            if matches!(e.kind(), AddrInUse | PermissionDenied) {
                return false;
            }
        }
    }
    true
}

#[tauri::command]
fn take_team_link(state: tauri::State<'_, TeamLink>) -> serde_json::Value {
    match state.take() {
        Some(Destination::Meetings) => serde_json::json!(true),
        Some(Destination::Huddle { board, portal }) => serde_json::json!({ "board": board, "portal": portal }),
        Some(Destination::Chat { channel, seq }) => serde_json::json!({ "channel": channel, "seq": seq }),
        None => serde_json::json!(false),
    }
}

fn reopen(app: &tauri::AppHandle, link: Option<Destination>) {
    if let Some(link) = link {
        app.state::<TeamLink>().request(link);
        // A wake-up only. The page reads the pending destination after subscribing,
        // so a launch before the first webview loads is also handled.
        let _ = app.emit_to("main", "foundation-team-link", ());
    }
    #[cfg(target_os = "macos")]
    let _ = app.show();
    if revive::wanted(app, "main") {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let dev = tauri::is_dev();
    let team_link = TeamLink::default();
    if let Some(link) = team_link::destination(std::env::args_os().skip(1)) {
        team_link.request(link);
    }
    // carried on a drive, it runs beside the Foundation installed here: its own port, and neither its
    // single window nor its place on the network (src/carried.rs)
    let is_carried = carried::home().is_some();
    let port = if is_carried { carried::PORT } else { PORT };
    let mut builder = tauri::Builder::default().manage(team_link);
    if !is_carried {
        // a second launch shows the open window: two copies can't share the port
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            #[cfg(windows)]
            if chat_window::requested(args.iter().skip(1)) && chat_window::available(app) {
                return chat_window::launch(app);
            }
            reopen(app, team_link::destination(args.into_iter().skip(1)));
        }));
    }
    builder = builder
        // a window that streams one grid shows only that grid (src/board_output.rs)
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("board-output")
                .on_navigation(move |webview, url| board_output::allows(webview.label(), url, if dev { 1430 } else { port }))
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        // updates (SPEC: Desktop updates): the page asks the signed feed and a person presses Update
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // the server switch, bottom right: a person can start Foundation's server from a checkout here
        .manage(local_server::LocalServer::default())
        .manage(local_server::MeetingModels::default())
        .manage(code_sessions::CodeSessions::default())
        .manage(t3_here::T3Here::default())
        // the capture clipboard: the tray, the stage over a screen, Win+Shift+S (src/capture.rs)
        .manage(capture::Capture::default())
        // the clipboard's own window: its place, its size and its glass (src/clipboard.rs)
        .manage(clipboard::ClipboardWindow::default())
        // a window whose page is gone is put away and made again (src/revive.rs)
        .manage(revive::Revive::default())
        // Control: what a person asks to have done on this computer, from the clipboard (src/control.rs)
        .manage(control::Control::default())
        // the window's size and place, kept between starts (src/window_size.rs)
        .manage(window_size::WindowSize::default())
        // the clipboard's vault: passwords and keys (src/vault.rs, docs/vault.md)
        .plugin(vault::plugin())
        .invoke_handler(tauri::generate_handler![
            #[cfg(windows)]
            chat_window::chat_window,
            take_team_link,
            camera_follow::camera_follow,
            camera_follow::set_camera_follow,
            local_server::local_server_status,
            local_server::start_meeting_models,
            code_sessions::code_sessions,
            code_sessions::code_session,
            code_sessions::open_code_session,
            t3_here::t3_here,
            local_server::start_local_server,
            local_server::stop_local_server,
            capture::capture_shell,
            capture::capture_set_hotkey,
            capture::capture_start,
            capture::capture_info,
            capture::capture_frame,
            capture::capture_ready,
            capture::capture_strip,
            capture::capture_end,
            capture::clip_save,
            capture::clip_drag,
            capture::clip_forget,
            clipboard::clipboard_window,
            clipboard::clipboard_room,
            clipboard::clipboard_quit,
            tucked::ready_for_update,
            control::control_start,
            control::control_stop,
            control::control_answer,
            control::control_runs,
            control::control_clear,
            control::control_watch,
            control::control_note,
            capture::open_foundation,
            send::send_open,
            browsers::browser_profiles,
            browsers::open_in_profile
        ])
        // Closing the window puts Foundation in the tray, where its clipboard and the capture
        // shortcut still answer; Quit is in the tray's menu. Without the tray (the port-taken
        // page) a close is a close.
        .on_window_event(|window, event| {
            if window.label() == "main"
                && matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) | tauri::WindowEvent::CloseRequested { .. })
            {
                window_size::changed(window.app_handle());
            }
            if window.label() == capture::WIDGET && matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)) {
                clipboard::changed(window.app_handle());
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // Closing a streamed grid ends it: it must never go on being shared from the tray.
                if board_output::is(window.label()) || window.app_handle().tray_by_id("foundation").is_none() {
                    #[cfg(windows)]
                    if window.label() == chat_window::LABEL {
                        chat_window::clear(window.app_handle());
                    }
                    return;
                }
                api.prevent_close();
                if window.label() == capture::WIDGET {
                    return clipboard::show(window.app_handle(), false);
                }
                #[cfg(target_os = "macos")]
                full_screen::hide(window);
                #[cfg(not(target_os = "macos"))]
                let _ = window.hide();
            }
        });
    // Send: files, pictures and text to other devices (src/send.rs, docs/send.md)
    if !is_carried {
        builder = builder.plugin(send::plugin());
    }
    // the plugin's server panics on its own thread if it can't bind; check first and say why instead
    let port_free = dev || port_free(port);
    #[cfg(windows)]
    if port_free && !is_carried {
        if !dev {
            chat_identity::foundation();
        }
        builder = builder.manage(chat_window::ChatWindow::default());
    }
    if !dev && port_free {
        builder = builder.plugin(tauri_plugin_localhost::Builder::new(port).build());
    }
    builder
        .setup(move |app| {
            if is_carried && port_free {
                capture::setup(app.handle())?;
                return Ok(());
            }
            // Consume the update marker even when the pin started us. Keep both windows
            // tucked on an updater restart, which can replay the original launch arguments.
            let hidden = port_free && tucked::take_start_hidden(app.handle());
            #[cfg(windows)]
            let start_chat = !hidden && chat_window::available(app.handle()) && chat_window::requested(std::env::args_os().skip(1));
            #[cfg(windows)]
            let hidden = hidden || start_chat;
            let win = main_window(app.handle(), port, port_free, hidden)?;
            if port_free {
                window_size::watch(app.handle().clone());
                capture::setup(app.handle())?;
                if !dev {
                    tucked::watch_for_updates(app.handle().clone());
                }
            }
            // a refusal WebView2 saved before the window answered for itself is forgotten (notify_permission.rs)
            #[cfg(windows)]
            if port_free {
                let origin = if dev { "http://localhost:1430".to_string() } else { format!("http://localhost:{PORT}") };
                notify_permission::forget_refused(&win, origin);
                if start_chat {
                    chat_window::launch(app.handle());
                }
            }
            #[cfg(not(windows))]
            let _ = win;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Foundation")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let RunEvent::Opened { urls } = &event {
                if let Some(link) = team_link::destination(urls.iter().map(|url| url.as_str())) {
                    reopen(app, Some(link));
                }
            }
            // a click on the Dock's icon: the window may be closed to the menu bar, which macOS doesn't undo itself
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen { .. } = &event {
                reopen(app, None);
            }
            // the window's last size and place, written as Foundation quits
            if let RunEvent::ExitRequested { .. } = event {
                window_size::save(app);
                #[cfg(windows)]
                chat_window::clear(app);
            }
            if let RunEvent::Exit = event {
                stop_started(app);
            }
        });
}

/// The main window, open or still hidden: made as Foundation starts, and again if its page is lost (src/revive.rs).
pub(crate) fn main_window(app: &tauri::AppHandle, port: u16, port_free: bool, hidden: bool) -> tauri::Result<tauri::WebviewWindow> {
    let dev = tauri::is_dev();
    let url = if dev {
        WebviewUrl::App("index.html".into())
    } else if port_free {
        WebviewUrl::External(format!("http://localhost:{PORT}").parse().expect("loopback url"))
    } else {
        WebviewUrl::External(port_taken_page(port).parse().expect("data url"))
    };
    let win = WebviewWindowBuilder::new(app, "main", url)
        .title("Foundation")
        .min_inner_size(window_size::MIN.0, window_size::MIN.1)
        // files dropped on the window go to the page (uploads), not to Tauri
        .disable_drag_drop_handler()
        // ChatForm's desktop notifications (chat/notify.ts): left alone, WebView2 refuses the web
        // Notification API's question at once with no prompt. The page asks only from a person's
        // press (ChatForm's first-run card or Settings → General), so that press is the answer here,
        // and only while the window shows Foundation's own page. Every other kind keeps the default.
        .on_permission_request(move |webview, kind| {
            let own = webview.url().map(|u| {
                let origin = u.origin().ascii_serialization();
                origin == format!("http://localhost:{PORT}") || (dev && origin == "http://localhost:1430")
            });
            match kind {
                PermissionKind::Notifications if own.unwrap_or(false) => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        });
    // The page's top bar is the title bar: the fold, the tabs and the tools share one line
    // with minimize, maximize and close, which the page draws (shell/WindowControls.tsx).
    // The port-taken page has no bar of its own, so it keeps the system's frame.
    #[cfg(not(target_os = "macos"))]
    let win = win.decorations(!port_free);
    // a Mac keeps its own lights, laid over the bar's left end and centred on its 44 px
    #[cfg(target_os = "macos")]
    let win = if port_free {
        win.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(tauri::LogicalPosition::new(14.0, 24.0))
    } else {
        win
    };
    // large on the first start, where it was left after that (window_size.rs); this size and
    // centring stand only if no screen is known
    let opening = window_size::opening(app);
    let win = match opening {
        Some(o) => win.inner_size(o.size().0, o.size().1).position(o.position().0, o.position().1).maximized(o.maximized),
        None => win.inner_size(1440.0, 900.0).center(),
    };
    let win = if hidden { win.visible(false) } else { win };
    let win = win.build()?;
    #[cfg(target_os = "macos")]
    full_screen::watch(&win);
    if let Some(o) = opening {
        window_size::opened(app, &win, o);
    }
    if port_free {
        revive::watch(app, &win);
    }
    Ok(win)
}

pub(crate) fn showing(app: &tauri::AppHandle, label: &str) -> bool {
    app.get_webview_window(label).and_then(|w| w.is_visible().ok()).unwrap_or(false)
}

/// one of Foundation's own windows is open: the main one, or ChatForm's
pub(crate) fn window_open(app: &tauri::AppHandle) -> bool {
    #[cfg(windows)]
    if showing(app, chat_window::LABEL) {
        return true;
    }
    showing(app, "main")
}

/// The programs this app started end: as it quits, and before an update replaces the files they run from (Windows'
/// updater ends this process at once, past `RunEvent::Exit`).
pub(crate) fn stop_started(app: &tauri::AppHandle) {
    app.state::<code_sessions::CodeSessions>().0.stop();
    app.state::<t3_here::T3Here>().0.stop();
    local_server::shutdown(app);
}

/// Shown when another program holds the window's port (or Windows has reserved it).
fn port_taken_page(port: u16) -> String {
    let find = if cfg!(windows) {
        format!(
            "<code>netstat -ano | findstr :{port}</code> shows what holds it, \
             and <code>netsh int ipv4 show excludedportrange protocol=tcp</code> shows ports Windows has reserved."
        )
    } else {
        format!("In a terminal, <code>lsof -nP -iTCP:{port} -sTCP:LISTEN</code> shows what holds it.")
    };
    let html = format!(
        "<!doctype html><meta charset=utf-8><title>Foundation</title>\
         <body style=\"font:15px/1.5 system-ui,sans-serif;background:#0f1729;color:#dfe6f3;display:grid;place-items:center;height:100vh;margin:0\">\
         <div style=\"max-width:34em\"><h1 style=\"font-size:20px;font-weight:600\">Foundation can't open its window</h1>\
         <p>It serves its page from <code>http://localhost:{port}</code>, and something else on this computer is using that port.</p>\
         <p>Close the other program and start Foundation again. {find}</p></div>"
    );
    format!("data:text/html;charset=utf-8,{}", html.replace('%', "%25").replace('#', "%23").replace(' ', "%20").replace('"', "%22").replace('<', "%3C").replace('>', "%3E"))
}
