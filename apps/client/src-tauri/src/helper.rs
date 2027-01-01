//! A small program of the app's own, run by the Node it carries: a line in, a line of JSON out. The sessions reader
//! (code_sessions.rs) and this computer's T3 (t3_here.rs) are two of them. It starts at the first line asked of it and
//! ends with the app, however the app ends.

use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

struct Running {
    child: Child,
    stdin: Option<ChildStdin>,
    lines: Receiver<String>,
    #[cfg(windows)]
    _job: Option<crate::server::job::Job>,
}

impl Drop for Running {
    fn drop(&mut self) {
        // its input closes first: it ends by itself, and what it started with it
        drop(self.stdin.take());
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_millis(1500) && matches!(self.child.try_wait(), Ok(None)) {
            std::thread::sleep(Duration::from_millis(25));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default, Clone)]
pub struct Helper(Arc<Mutex<Option<Running>>>);

/// only Foundation's own page in the app's main window may ask anything of these
pub fn only_main(window: &tauri::WebviewWindow) -> Result<(), String> {
    let url = window.url().map_err(|e| e.to_string())?;
    let app = url.scheme() == "http" && url.host_str() == Some("localhost") && url.port() == Some(crate::PORT);
    if window.label() == "main" && app { Ok(()) } else { Err("Use Foundation desktop.".into()) }
}

/// the command that runs one of the scripts the app carries beside its server
pub fn carried(resources: &Path, script: &str) -> Result<Command, String> {
    let missing = || format!("This copy of Foundation was built without {script}.");
    let (node, index) = crate::server::builtin(resources).ok_or_else(missing)?;
    let script = index.with_file_name(script);
    if !script.is_file() {
        return Err(missing());
    }
    let mut cmd = Command::new(node);
    cmd.arg("--no-warnings").arg(script);
    Ok(cmd)
}

fn start(mut cmd: Command, log: Option<File>) -> Result<Running, String> {
    let mut child = crate::local_server::hidden(&mut cmd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(log.map_or_else(Stdio::null, Stdio::from))
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let job = crate::server::job::Job::holding(&child);
    let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
        let _ = child.kill();
        return Err("It didn't start.".into());
    };
    let (tx, lines) = channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    Ok(Running {
        child,
        stdin: Some(stdin),
        lines,
        #[cfg(windows)]
        _job: job,
    })
}

impl Helper {
    /// a line to it, and the line it answers with; one that never answers is let go, and starts again at the next
    pub async fn ask(&self, line: String, wait: Duration, how: impl FnOnce() -> Result<(Command, Option<File>), String> + Send + 'static) -> Result<String, String> {
        let slot = self.0.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let mut slot = slot.lock().unwrap_or_else(|e| e.into_inner());
            if slot.as_mut().is_some_and(|r| !matches!(r.child.try_wait(), Ok(None))) {
                *slot = None;
            }
            if slot.is_none() {
                let (cmd, log) = how()?;
                *slot = Some(start(cmd, log)?);
            }
            let said = slot.as_mut().and_then(|r| {
                let to = r.stdin.as_mut()?;
                writeln!(to, "{line}").and_then(|_| to.flush()).ok()?;
                r.lines.recv_timeout(wait).ok()
            });
            said.ok_or_else(|| {
                *slot = None;
                "It stopped answering. It starts again at the next look.".to_string()
            })
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// the app is quitting: it goes now. One still answering is not waited for: its input closes as the app ends
    pub fn stop(&self) {
        if let Ok(mut slot) = self.0.try_lock() {
            slot.take();
        }
    }
}
