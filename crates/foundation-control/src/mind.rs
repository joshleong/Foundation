//! Who plans. A mind is shown a look and answers in lines; it has no other way to act.

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Who {
    /// a plan written here, on a made-up window: nothing is seen, sent or touched
    Practice,
    /// the person's own Claude Code, with the sign-in it has
    Claude,
}

pub trait Mind {
    /// `stopped` is asked while it waits
    fn reply(&mut self, says: &str, jpeg: &[u8], stopped: &dyn Fn() -> bool) -> Result<String, String>;
}

pub struct Practice;

impl Mind for Practice {
    fn reply(&mut self, _: &str, _: &[u8], stopped: &dyn Fn() -> bool) -> Result<String, String> {
        for _ in 0..10 {
            if stopped() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        Ok("think \"There is a search field, so I would start there.\"\nsay \"This is practice, on a made-up window. Here is how a plan looks.\"\npress #1\ntype #1 \"train times\"\nkeys enter\npress #3".into())
    }
}

const PATIENCE: Duration = Duration::from_secs(120);

/// Claude Code where a person has it: where they said, on the PATH, or where its installer puts it
pub fn find_claude() -> Option<PathBuf> {
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    let said = std::env::var_os("CONTROL_CLAUDE").map(PathBuf::from);
    let path = std::env::var_os("PATH").unwrap_or_default();
    let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(|h| PathBuf::from(h).join(".local").join("bin"));
    said.into_iter().chain(std::env::split_paths(&path).chain(home).map(|d| d.join(name))).find(|p| p.is_absolute() && p.is_file())
}

/// One Claude Code for the whole run, so it remembers what it has seen and each look is one message.
pub struct Claude {
    child: Child,
    ask: ChildStdin,
    lines: Receiver<String>,
}

/// It has no tools, no servers, none of the person's own settings, hooks or instructions, and nothing it is told is kept.
pub const CLAUDE_ARGS: [&str; 17] = [
    "--print", "--verbose", "--input-format", "stream-json", "--output-format", "stream-json", "--tools", "", "--strict-mcp-config", "--safe-mode", "--disable-slash-commands",
    "--no-session-persistence", "--permission-mode", "default", "--model", "sonnet", "--system-prompt",
];

impl Claude {
    pub fn start(exe: &Path, dir: &Path, how: &str) -> Result<Claude, String> {
        let mut cmd = Command::new(exe);
        cmd.args(CLAUDE_ARGS).arg(how).current_dir(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        // its own sign-in, never a key that happens to be set, and not as a part of a Claude Code this was started from
        for (k, _) in std::env::vars_os() {
            let name = k.to_string_lossy().to_uppercase();
            if name.starts_with("ANTHROPIC_") || name.starts_with("CLAUDE_CODE_") || name == "CLAUDECODE" {
                cmd.env_remove(&k);
            }
        }
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000);
        let mut child = cmd.spawn().map_err(|e| format!("Claude Code didn't start: {e}"))?;
        let (ask, out) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
        let (tx, lines) = channel();
        std::thread::spawn(move || BufReader::new(out).lines().map_while(Result::ok).take_while(|l| tx.send(l.clone()).is_ok()).for_each(drop));
        Ok(Claude { child, ask, lines })
    }
}

/// what a line of its output ends the turn with, if it does
fn ended(line: &str) -> Option<Result<String, String>> {
    let v: Value = serde_json::from_str(line).ok()?;
    if v["type"] != "result" {
        return None;
    }
    let words = v["result"].as_str().unwrap_or("").trim().to_string();
    if v["is_error"] == true || v["subtype"].as_str().is_some_and(|s| s != "success") {
        return Some(Err(if words.is_empty() { "Claude ended without an answer.".into() } else { format!("Claude said: {}", words.chars().take(300).collect::<String>()) }));
    }
    Some(Ok(words))
}

impl Mind for Claude {
    fn reply(&mut self, says: &str, jpeg: &[u8], stopped: &dyn Fn() -> bool) -> Result<String, String> {
        let picture = json!({ "type": "image", "source": { "type": "base64", "media_type": "image/jpeg", "data": base64::engine::general_purpose::STANDARD.encode(jpeg) } });
        let message = json!({ "type": "user", "message": { "role": "user", "content": [picture, { "type": "text", "text": says }] } });
        writeln!(self.ask, "{message}").and_then(|_| self.ask.flush()).map_err(|_| "Claude Code closed. Is it signed in?".to_string())?;
        let begun = Instant::now();
        while !stopped() {
            match self.lines.recv_timeout(Duration::from_millis(100)) {
                Ok(line) => {
                    if let Some(end) = ended(&line) {
                        return end;
                    }
                }
                Err(RecvTimeoutError::Timeout) if begun.elapsed() < PATIENCE => {}
                Err(RecvTimeoutError::Timeout) => return Err("Claude took more than two minutes to answer.".into()),
                Err(RecvTimeoutError::Disconnected) => return Err("Claude Code closed. Is it signed in?".into()),
            }
        }
        Err("stopped".into())
    }
}

impl Drop for Claude {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_result_ends_a_turn_and_an_error_is_told() {
        assert_eq!(ended(r#"{"type":"assistant","message":{}}"#), None);
        assert_eq!(ended("not json"), None);
        assert_eq!(ended(r#"{"type":"result","subtype":"success","is_error":false,"result":" press #1\n"}"#), Some(Ok("press #1".into())));
        assert!(ended(r#"{"type":"result","subtype":"success","is_error":true,"result":"Not logged in"}"#).unwrap().unwrap_err().contains("Not logged in"));
        assert!(ended(r#"{"type":"result","subtype":"error_max_turns"}"#).unwrap().is_err());
    }
}
