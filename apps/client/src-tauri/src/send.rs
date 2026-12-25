//! Send (docs/send.md) in the desktop shell: the plugin from `crates/foundation-send-tauri`, set up
//! for a computer, and the one thing only a desktop does with what arrived: open it or show it in
//! its folder. What arrives goes to Downloads/Foundation. When another device asks to send something
//! and the window is in the tray, the window comes forward, as for a call.

use foundation_send::DeviceType;
use foundation_send_tauri::{received, Options};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;

fn computer_name() -> String {
    let n = gethostname::gethostname()
        .to_string_lossy()
        .trim()
        .to_string();
    let n = n.strip_suffix(".local").unwrap_or(&n).to_string();
    if n.is_empty() {
        "Foundation".into()
    } else {
        n
    }
}

fn model() -> &'static str {
    if cfg!(target_os = "macos") {
        "macOS"
    } else if cfg!(windows) {
        "Windows"
    } else {
        "Linux"
    }
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    foundation_send_tauri::init(Options {
        device_type: DeviceType::Desktop,
        device_model: model().into(),
        multicast: true,
        save_dir: Box::new(|app: &AppHandle<R>| {
            Ok(match app.path().download_dir() {
                Ok(d) => d.join("Foundation"),
                Err(_) => app
                    .path()
                    .app_local_data_dir()
                    .map_err(|e| e.to_string())?
                    .join("Received"),
            })
        }),
        on_ask: Some(Box::new(|app: &AppHandle<R>| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        })),
        default_alias: computer_name(),
    })
}

/// open a file that arrived, or show it in its folder; nothing outside Downloads/Foundation
#[tauri::command]
pub fn send_open(app: AppHandle, path: String, reveal: bool) -> Result<(), String> {
    let p = received(&app, &path)?;
    if reveal {
        app.opener()
            .reveal_item_in_dir(&p)
            .map_err(|e| e.to_string())
    } else {
        app.opener()
            .open_path(p.display().to_string(), None::<&str>)
            .map_err(|e| e.to_string())
    }
}
