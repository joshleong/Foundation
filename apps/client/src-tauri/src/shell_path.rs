//! The PATH a person's terminal has, for the programs the app starts on a Mac.
//!
//! An app opened from the Dock or Finder gets macOS's own PATH (/usr/bin:/bin:/usr/sbin:/sbin), not the
//! one the person's shell sets up. The server the app starts would then say Claude Code, gh, T3 or QEMU
//! isn't installed, and a checkout's server would find no Node. So the login shell is asked for its PATH
//! (nothing else of its environment is read), once, and the usual folders stand in if it can't say.
//! Opened from a terminal the app already has that PATH, and no shell is asked. Windows and Linux: nothing.

use std::ffi::OsString;

/// the PATH to give a program the app starts, or None to leave it the app's own
#[cfg(not(target_os = "macos"))]
pub fn get() -> Option<OsString> {
    None
}

/// the PATH to give a program the app starts, or None to leave it the app's own. The first call can wait
/// on the person's shell: never on the window's thread, nor holding a lock that thread takes.
#[cfg(target_os = "macos")]
pub fn get() -> Option<OsString> {
    static PATH: std::sync::OnceLock<Option<OsString>> = std::sync::OnceLock::new();
    PATH.get_or_init(|| {
        let own = std::env::var("PATH").unwrap_or_default();
        if !mac::bare(&own) {
            return None;
        }
        let home = std::env::var("HOME").unwrap_or_default();
        let usual = [format!("{home}/.local/bin"), "/opt/homebrew/bin".into(), "/opt/homebrew/sbin".into(), "/usr/local/bin".into()];
        let shell = mac::ask(&std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into()), mac::PATIENCE).unwrap_or_default();
        Some(mac::joined(&[&shell, &usual.join(":"), &own]).into())
    })
    .clone()
}

#[cfg(target_os = "macos")]
mod mac {
    use std::io::{BufRead, BufReader};
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::sync::mpsc::channel;
    use std::time::Duration;

    /// a profile that takes longer than this is not waited for
    pub const PATIENCE: Duration = Duration::from_secs(5);
    /// said before and after, since a profile may print things of its own
    const MARK: &str = "__foundation_path__";

    /// macOS's own PATH and nothing of the person's
    pub fn bare(path: &str) -> bool {
        path.split(':').filter(|d| !d.is_empty()).all(|d| ["/usr/bin", "/bin", "/usr/sbin", "/sbin"].contains(&d))
    }

    /// every folder once, in the order first named; only full paths
    pub fn joined(paths: &[&str]) -> String {
        let mut out: Vec<&str> = Vec::new();
        for d in paths.iter().flat_map(|p| p.split(':')).filter(|d| d.starts_with('/')) {
            if !out.contains(&d) {
                out.push(d);
            }
        }
        out.join(":")
    }

    /// the PATH of `shell` as a terminal starts it (login and interactive: zsh, bash and fish all take these)
    pub fn ask(shell: &str, patience: Duration) -> Option<String> {
        let mut child = Command::new(shell)
            .args(["-ilc", &format!("echo {MARK}; /usr/bin/printenv PATH; echo {MARK}")])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            // its own group: an interactive shell must not take a terminal the app was started from
            .process_group(0)
            .spawn()
            .ok()?;
        let out = child.stdout.take()?;
        let (tx, rx) = channel();
        // read to the second mark, not to the end: a profile may leave something running that holds the output
        std::thread::spawn(move || {
            let mut lines = BufReader::new(out).lines().map_while(Result::ok).skip_while(|l| l != MARK).skip(1);
            let _ = tx.send(lines.next().filter(|l| l != MARK));
        });
        let path = rx.recv_timeout(patience).ok().flatten();
        let _ = child.kill();
        let _ = child.wait();
        path
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::mac::{ask, bare, joined};
    use std::os::unix::fs::PermissionsExt;
    use std::time::{Duration, Instant};

    /// a stand-in shell: a script that is handed `-ilc <command>`
    fn shell(name: &str, body: &str) -> String {
        let f = std::env::temp_dir().join(format!("fdn-shell-{name}-{}", std::process::id()));
        std::fs::write(&f, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&f, std::fs::Permissions::from_mode(0o755)).unwrap();
        f.display().to_string()
    }

    #[test]
    fn only_a_dock_start_is_bare() {
        assert!(bare("/usr/bin:/bin:/usr/sbin:/sbin"));
        assert!(bare(""));
        assert!(!bare("/opt/homebrew/bin:/usr/bin:/bin"));
    }

    #[test]
    fn folders_once_in_order_and_only_full_paths() {
        assert_eq!(joined(&["/a:/b", "/b:/c:.::rel", "/a:/usr/bin"]), "/a:/b:/c:/usr/bin");
        assert_eq!(joined(&["", "/usr/bin"]), "/usr/bin");
    }

    #[test]
    fn the_shells_path_past_what_its_profile_prints() {
        let s = shell("chatty", "echo welcome; echo PATH=/not/this; export PATH=\"/mine/bin:$PATH\"; eval \"$2\"");
        assert!(ask(&s, Duration::from_secs(5)).unwrap().starts_with("/mine/bin:"));
    }

    #[test]
    fn a_shell_that_hangs_or_is_missing_is_not_waited_for() {
        let s = shell("slow", "exec sleep 30");
        let t0 = Instant::now();
        assert_eq!(ask(&s, Duration::from_millis(300)), None);
        assert!(t0.elapsed() < Duration::from_secs(5));
        assert_eq!(ask("/no/such/shell", Duration::from_secs(1)), None);
    }
}
