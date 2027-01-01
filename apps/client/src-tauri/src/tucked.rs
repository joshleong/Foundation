//! Foundation tucked into the tray, its window closed, still takes its updates.
//!
//! With the window open, the page asks the signed feed and a person presses Update
//! (update/updater.ts). With it closed nobody is there to press, and the tray would go on running
//! an old Foundation for as long as the computer stays on. So while the window is hidden, this
//! asks the same feed, takes a new version (the same signature check) and starts again, back in
//! the tray. It never does so while the window is showing or a capture is in hand.

use std::fs;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

const FIRST_LOOK: Duration = Duration::from_secs(10 * 60);
const BETWEEN_LOOKS: Duration = Duration::from_secs(30 * 60);

fn marker(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join("start-in-tray"))
}

/// Whether this start follows an update taken from the tray: the window then stays closed. Read once.
pub fn take_start_hidden(app: &AppHandle) -> bool {
    match marker(app) {
        Some(m) if m.is_file() => fs::remove_file(m).is_ok(),
        _ => false,
    }
}

fn tucked(app: &AppHandle) -> bool {
    !crate::window_open(app) && !crate::showing(app, crate::capture::STAGE) && !crate::capture::recording(app)
}

/// The page is about to install the update a person took (update/updater.ts): what this app started goes first, so
/// nothing of it holds a file the installer replaces. Refused while a recording runs, in the tray's window as in this.
#[tauri::command(async)]
pub fn ready_for_update(app: AppHandle, stop: bool) -> Result<(), String> {
    if crate::capture::recording(&app) {
        return Err("A recording is running, and the update would end it. Stop it first, then try again".into());
    }
    if stop {
        crate::stop_started(&app);
    }
    Ok(())
}

async fn take_update(app: &AppHandle) -> Result<(), String> {
    let Some(update) = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    // looked up over the network: the window may have been opened meanwhile
    if !tucked(app) {
        return Ok(());
    }
    let m = marker(app).ok_or("no data folder")?;
    if let Some(dir) = m.parent() {
        let _ = fs::create_dir_all(dir);
    }
    fs::write(&m, update.version.as_bytes()).map_err(|e| e.to_string())?;
    // on Windows the installer ends this process and starts the new one; elsewhere restart says so
    let taken = match update.download(|_, _| {}, || {}).await {
        // a recording begun, or the window opened, while it came down: the next look takes it
        Ok(_) if !tucked(app) => {
            let _ = fs::remove_file(&m);
            return Ok(());
        }
        Ok(bytes) => {
            crate::stop_started(app);
            update.install(bytes)
        }
        Err(e) => Err(e),
    };
    if let Err(e) = taken {
        let _ = fs::remove_file(&m);
        return Err(e.to_string());
    }
    app.restart();
}

pub fn watch_for_updates(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_LOOK);
        loop {
            if tucked(&app) {
                // a failed look (offline, the feed down) is tried again at the next one
                let _ = tauri::async_runtime::block_on(take_update(&app));
            }
            std::thread::sleep(BETWEEN_LOOKS);
        }
    });
}
