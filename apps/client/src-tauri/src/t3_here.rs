//! T3 on this computer, for a window signed in to a server on another one (2026-12-31). T3 runs coding agents here, in
//! this computer's folders and with its sign-ins, so a server elsewhere can't have it: the app runs Foundation's own
//! host for it (apps/server/src/t3here-cli.ts) in the built-in server's data folder, whose T3 and threads these are.
//!
//! The page asks for one of five things and names at most a thread. It never gives a path, a program or an address.

use std::time::Duration;

use tauri::Manager;

use crate::helper::{only_main, Helper};

#[derive(Default, Clone)]
pub struct T3Here(pub Helper);

/// what is asked, as one line for the helper; nothing else passes
fn line(does: &str, thread: Option<&str>) -> Option<String> {
    let known = ["look", "start", "stop", "open", "archive"].contains(&does);
    let plain = |t: &str| !t.is_empty() && t.len() <= 120 && t.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-:.".contains(&b));
    match thread {
        _ if !known => None,
        None => Some(format!(r#"{{"does":"{does}"}}"#)),
        Some(t) => plain(t).then(|| format!(r#"{{"does":"{does}","thread":"{t}"}}"#)),
    }
}

#[tauri::command]
pub async fn t3_here(window: tauri::WebviewWindow, does: String, thread: Option<String>) -> Result<String, String> {
    only_main(&window)?;
    let line = line(&does, thread.as_deref()).ok_or("T3 here has no such thing to do.")?;
    let app = window.app_handle().clone();
    let t3 = window.state::<T3Here>().0.clone();
    t3.ask(line, Duration::from_secs(30), move || {
        let resources = app.path().resource_dir().map_err(|e| e.to_string())?;
        let home = crate::server::plain(&crate::local_server::builtin_home(&app)?);
        std::fs::create_dir_all(home.join("data")).map_err(|e| format!("Foundation can't make its data folder {}: {e}.", home.display()))?;
        let log = crate::server::open_log(&app.path().app_log_dir().map_err(|e| e.to_string())?.join("t3-here.log"))?;
        let mut cmd = crate::helper::carried(&resources, "t3-here.mjs")?;
        cmd.current_dir(&home)
            .env("FOUNDATION_ROOT", &home)
            .env("FOUNDATION_DATA_DIR", home.join("data"))
            .env("FOUNDATION_CLIENT_URL", format!("http://localhost:{}", crate::PORT))
            // the app's window may frame T3's page, as when it starts the server (origins.ts)
            .env("FOUNDATION_EXIT_WITH_PARENT", "1")
            .env_remove("FOUNDATION_PUBLIC_URL");
        // Claude, Codex and the rest are found where the person's terminal finds them
        if let Some(path) = crate::shell_path::get() {
            cmd.env("PATH", path);
        }
        Ok((cmd, Some(log)))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::line;

    #[test]
    fn one_of_five_things_and_at_most_a_thread() {
        assert_eq!(line("look", None).as_deref(), Some(r#"{"does":"look"}"#));
        assert_eq!(line("open", Some("calm-otter_1")).as_deref(), Some(r#"{"does":"open","thread":"calm-otter_1"}"#));
        for (does, thread) in [("run", None), ("", None), ("open", Some("")), ("open", Some("a\"b")), ("open", Some("a\nb")), ("archive", Some("../a"))] {
            assert_eq!(line(does, thread), None, "{does} {thread:?}");
        }
    }
}
