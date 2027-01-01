//! The coding sessions on this computer, for the side menu's Sessions (2026-12-24): Claude Code, Codex,
//! Antigravity, Devin and T3, read from the records each keeps here, whichever server the window is signed in to.
//!
//! The reading is the server's own (apps/server/src/codesessions.ts), run by the Node the app carries as a small
//! program of its own (`server/code-sessions.mjs`): a line in, a line of JSON out. An empty line asks for the list, and
//! one naming a session asks for a page of what was said in it. It opens no port, runs nothing, writes nothing, and
//! ends with the app. Nothing starts until a person presses *Show sessions* in the menu, and what it finds goes to the
//! app's own window only.

use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::Manager;

struct Reader {
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<String>,
    #[cfg(windows)]
    _job: Option<crate::server::job::Job>,
}

impl Drop for Reader {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default, Clone)]
pub struct CodeSessions(Arc<Mutex<Option<Reader>>>);

fn only_main(window: &tauri::WebviewWindow) -> Result<(), String> {
    let url = window.url().map_err(|e| e.to_string())?;
    let app = url.scheme() == "http" && url.host_str() == Some("localhost") && url.port() == Some(crate::PORT);
    if window.label() == "main" && app { Ok(()) } else { Err("Use Foundation desktop.".into()) }
}

fn start(resources: &Path) -> Result<Reader, String> {
    let missing = "This copy of Foundation was built without its sessions reader.";
    let (node, index) = crate::server::builtin(resources).ok_or(missing)?;
    let script = index.with_file_name("code-sessions.mjs");
    if !script.is_file() {
        return Err(missing.into());
    }
    let mut child = crate::local_server::hidden(&mut Command::new(node))
        .arg("--no-warnings")
        .arg(script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let job = crate::server::job::Job::holding(&child);
    let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
        let _ = child.kill();
        return Err("The sessions reader didn't start.".into());
    };
    let (tx, lines) = channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    Ok(Reader {
        child,
        stdin,
        lines,
        #[cfg(windows)]
        _job: job,
    })
}

/// a line to the reader, and the line it answers with
async fn ask(window: tauri::WebviewWindow, line: String) -> Result<String, String> {
    only_main(&window)?;
    let resources = window.path().resource_dir().map_err(|e| e.to_string())?;
    let state = window.state::<CodeSessions>().inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut slot = state.0.lock().unwrap_or_else(|e| e.into_inner());
        if slot.as_mut().is_some_and(|r| !matches!(r.child.try_wait(), Ok(None))) {
            *slot = None;
        }
        if slot.is_none() {
            *slot = Some(start(&resources)?);
        }
        let reader = slot.as_mut().ok_or("The sessions reader didn't start.")?;
        // the first look at months of sessions takes some seconds; one that never answers is let go
        let said = writeln!(reader.stdin, "{line}").and_then(|_| reader.stdin.flush()).ok().and_then(|_| reader.lines.recv_timeout(Duration::from_secs(45)).ok());
        said.ok_or_else(|| {
            *slot = None;
            "The sessions reader stopped answering. It starts again at the next look.".to_string()
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// one look: what the reader found, as the JSON it wrote
#[tauri::command]
pub async fn code_sessions(window: tauri::WebviewWindow) -> Result<String, String> {
    ask(window, String::new()).await
}

/// a session by its tool and id as one line for the reader, which looks it up among those it lists; nothing else passes
fn naming(tool: &str, id: &str, before: Option<u64>) -> Option<String> {
    let known = ["claude", "codex", "antigravity", "devin", "t3"].contains(&tool);
    let plain = !id.is_empty() && id.len() <= 120 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-:.".contains(&b));
    (known && plain).then(|| match before {
        Some(n) => format!(r#"{{"tool":"{tool}","id":"{id}","before":{n}}}"#),
        None => format!(r#"{{"tool":"{tool}","id":"{id}"}}"#),
    })
}

/// a page of what was said in one of them, from its end or from before an earlier page
#[tauri::command]
pub async fn code_session(window: tauri::WebviewWindow, tool: String, id: String, before: Option<u64>) -> Result<String, String> {
    let line = naming(&tool, &id, before).ok_or("That isn't a coding session.")?;
    ask(window, line).await
}

/// The links a session row may open, and no other: the same rule as `CODE_LINK` in packages/protocol/src/codesessions.ts.
fn allowed(link: &str) -> bool {
    let word = |s: &str, max: usize| !s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let uuid = |s: &str| s.len() == 36 && s.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-');
    let path = |s: &str| !s.is_empty() && s.len() <= 1500 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_%/:.~!'()*-".contains(&b));
    link.strip_prefix("claude://code/continue?session=local_").is_some_and(|s| word(s, 80))
        || link.strip_prefix("claude://resume?session=").is_some_and(uuid)
        || link.strip_prefix("codex://threads/").is_some_and(uuid)
        || link == "t3code://"
        || ["antigravity://file/", "devin://file/"].iter().any(|p| link.strip_prefix(p).is_some_and(path))
}

/// open a session in its own app, on a person's press
#[tauri::command]
pub fn open_code_session(window: tauri::WebviewWindow, link: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    only_main(&window)?;
    if !allowed(&link) {
        return Err("That isn't a link to a coding session.".into());
    }
    window.opener().open_url(link, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::{allowed, naming};

    #[test]
    fn a_session_is_named_in_one_line() {
        assert_eq!(naming("codex", "calm-otter_1", None).as_deref(), Some(r#"{"tool":"codex","id":"calm-otter_1"}"#));
        assert_eq!(naming("claude", "a", Some(9)).as_deref(), Some(r#"{"tool":"claude","id":"a","before":9}"#));
        for (tool, id) in [("sh", "a"), ("claude", ""), ("claude", "a\"b"), ("claude", "a\nb"), ("claude", "../a")] {
            assert_eq!(naming(tool, id, None), None, "{tool} {id}");
        }
    }

    #[test]
    fn only_session_links() {
        for ok in [
            "claude://code/continue?session=local_made-up-01",
            "claude://resume?session=00000000-0000-4000-8000-000000000001",
            "codex://threads/00000000-0000-4000-8000-000000000001",
            "antigravity://file/C:/Dev/a%20b",
            "devin://file/C:/Dev/x",
            "t3code://",
        ] {
            assert!(allowed(ok), "{ok}");
        }
        for bad in ["https://example.com", "file:///C:/x", "claude://resume?session=1&x=2", "claude://code/continue?session=local_a&prompt=b", "codex://new?prompt=x", "devin://file/C:/x?y", "antigravity://open?prompt=x", "t3code://x", ""] {
            assert!(!allowed(bad), "{bad}");
        }
    }
}
