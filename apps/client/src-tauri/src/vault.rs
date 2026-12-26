//! The clipboard's vault (docs/vault.md) in the desktop shell: the plugin from
//! `crates/foundation-vault-tauri`, with where a computer keeps it. Granted only to the clipboard's own
//! window (capabilities/vault.json).

use crate::{capture::WIDGET, carried};
use foundation_vault_tauri::{drives, Options};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    let own = |app: &AppHandle<R>| app.path().app_local_data_dir().map(|d| d.join("vault")).map_err(|e| e.to_string());
    foundation_vault_tauri::init(Options {
        vault: Box::new(move |app| match carried::home() {
            Some(d) => Ok(d.join(drives::FILE)),
            None => own(app).map(|d| d.join(drives::FILE)),
        }),
        here: Box::new(own),
        carried: carried::home().is_some(),
        // one file holds the whole program on Windows; a `tauri dev` build has no pages in it
        app_goes_along: cfg!(windows) && !tauri::is_dev() && carried::home().is_none(),
        open: Box::new(|app, link| app.opener().open_url(link, None::<&str>).map_err(|e| e.to_string())),
        opened: Box::new(|app, open| {
            if let Some(w) = app.get_webview_window(WIDGET) {
                let _ = w.set_content_protected(open);
            }
        }),
    })
}
