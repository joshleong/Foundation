//! Freefall in the clipboard (docs/capture.md): a person's own copy of github.com/walidboulanouar/freefall (MIT),
//! started by their press, followed step by step, and stopped by another.
//!
//! Foundation carries none of it and installs none of it: it is found where it was installed, or it isn't offered.
//! It runs as a program of its own and writes a log, a line of JSON for each thing it does; that log is what is read
//! here, and what the history is. It only plans: it is always started with `--dry-run`, so nothing is clicked or typed.
//!
//! Only the clipboard's own window may start it. The main window shows other people's grids, chat and pages.
//! What it says comes up at the screen's bottom left, over the taskbar, in a window that never takes the keyboard.

use crate::capture::{kept_in, unseen, WIDGET};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

/// the window its words come up in
pub const NOTE: &str = "freefall";
pub const NOTE_W: f64 = 380.0; // freefall.css says the same
const LOOK: Duration = Duration::from_millis(150);
/// as many runs as the history shows
const KEPT: usize = 50;
const LONGEST: usize = 2000;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Step {
    /// seconds since it began
    pub t: f64,
    /// look, think, say, act, refused, done
    pub kind: &'static str,
    pub text: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Running,
    Done,
    Stopped,
    Failed,
}

/// What the shell keeps beside a run's log.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Head {
    pub id: String,
    /// milliseconds since 1970
    pub at: u64,
    pub task: String,
    pub model: String,
    pub state: State,
    /// why it failed, in its own words
    pub why: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Run {
    #[serde(flatten)]
    pub head: Head,
    pub steps: Vec<Step>,
}

struct Going {
    id: String,
    child: Child,
    #[cfg(windows)]
    _job: Option<crate::server::job::Job>,
}

#[derive(Default)]
pub struct Freefall {
    going: Mutex<Option<Going>>,
    /// its section is on screen in the clipboard: what it says is read there
    watched: AtomicBool,
}

/// Freefall as it is installed here: where a person said, on the PATH, or where uv and pipx put programs
pub fn find() -> Option<PathBuf> {
    if !cfg!(windows) {
        return None;
    }
    let said = std::env::var_os("FREEFALL").map(PathBuf::from);
    let path = std::env::var_os("PATH").unwrap_or_default();
    let home = std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join(".local").join("bin"));
    let on_path = std::env::split_paths(&path).chain(home).map(|d| d.join("freefall.exe"));
    said.into_iter().chain(on_path).find(|p| p.is_absolute() && p.is_file())
}

/// the models it is offered with: its own scripted one, which sends nothing anywhere, and the person's ChatGPT plan
/// through the Codex they signed in to. A page can name no other
fn model(name: &str) -> Option<&'static str> {
    match name {
        "practice" => Some("fake:demo"),
        "chatgpt" => Some("chatgpt:"),
        _ => None,
    }
}

fn short(s: &str) -> String {
    s.trim().chars().take(LONGEST).collect()
}

/// the words of `say "…"`, with the log's escapes undone
fn words(rest: &str) -> String {
    let rest = rest.trim();
    serde_json::from_str::<String>(rest).unwrap_or_else(|_| rest.trim_matches('"').replace("\\\"", "\""))
}

/// Freefall's log as steps. A line it is still writing, or one this doesn't know, is passed over.
fn steps(log: &str) -> Vec<Step> {
    let mut out: Vec<Step> = Vec::new();
    for v in log.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
        let t = v["t"].as_f64().unwrap_or(0.0);
        let mut add = |kind, text: &str| {
            let text = short(text);
            if kind == "look" || !text.is_empty() {
                out.push(Step { t, kind, text });
            }
        };
        match v["type"].as_str() {
            Some("turn") => add("look", ""),
            // what the model wrote that wasn't a command: its thinking, as far as it tells it
            Some("turn_done") => v["prose"].as_array().into_iter().flatten().filter_map(Value::as_str).for_each(|p| add("think", p)),
            Some("timing") => {
                let line = v["command"].as_str().unwrap_or("").trim();
                let (verb, rest) = line.split_once(' ').unwrap_or((line, ""));
                match verb {
                    "say" => add("say", &words(rest)),
                    "note" | "task" => add("think", &words(rest)),
                    // told by run_done, once
                    "done" => {}
                    _ if v["extra"]["verdict"] == "block" => add("refused", line),
                    _ => add("act", line),
                }
            }
            Some("run_done") => add("done", v["summary"].as_str().unwrap_or("")),
            _ => {}
        }
    }
    out
}

/// how the log says it ended, and why if it didn't end well
fn end(log: &str) -> Option<(State, Option<String>)> {
    let v = log.lines().rev().filter_map(|l| serde_json::from_str::<Value>(l).ok()).find(|v| v["type"] == "run_done")?;
    if v["status"] == "done" {
        return Some((State::Done, None));
    }
    let why = [&v["error"], &v["summary"], &v["status"]].iter().find_map(|w| w.as_str().filter(|s| !s.trim().is_empty())).map(short);
    Some((State::Failed, why))
}

fn runs_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(kept_in(app)?.join("freefall"))
}

fn log_of(dir: &Path) -> String {
    let log = fs::read_dir(dir).ok().and_then(|d| d.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|x| x == "jsonl")));
    log.and_then(|p| fs::read(p).ok()).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default()
}

fn write_head(dir: &Path, head: &Head) -> Result<(), String> {
    fs::write(dir.join("run.json"), serde_json::to_vec(head).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn read_run(dir: &Path, going: Option<&str>) -> Option<Run> {
    let mut head: Head = serde_json::from_slice(&fs::read(dir.join("run.json")).ok()?).ok()?;
    // Foundation was closed while it ran, and it was ended with it
    if head.state == State::Running && going != Some(head.id.as_str()) {
        head.state = State::Stopped;
    }
    Some(Run { head, steps: steps(&log_of(dir)) })
}

/// the last thing it printed: what it says when it ends before its log begins
fn last_words(dir: &Path) -> Option<String> {
    let out = fs::read(dir.join("out.txt")).ok()?;
    String::from_utf8_lossy(&out).lines().rev().map(str::trim).find(|l| !l.is_empty()).map(short)
}

fn tell(app: &AppHandle, run: &Run) {
    for w in [WIDGET, NOTE] {
        let _ = app.emit_to(w, "freefall", run);
    }
}

/// Follow it to its end, telling the windows whenever its log has grown.
fn follow(app: AppHandle, dir: PathBuf, mut head: Head) {
    let state = app.state::<Freefall>();
    let mut had = 0;
    loop {
        // no longer the one going: a person stopped it (`freefall_stop`), and may have begun another
        let (stopped, over) = match state.going.lock().unwrap().as_mut() {
            Some(g) if g.id == head.id => (false, !matches!(g.child.try_wait(), Ok(None))),
            _ => (true, true),
        };
        let log = log_of(&dir);
        if over {
            (head.state, head.why) = if stopped {
                (State::Stopped, None)
            } else {
                end(&log).unwrap_or_else(|| (State::Failed, last_words(&dir)))
            };
            let _ = write_head(&dir, &head);
            if !stopped {
                *state.going.lock().unwrap() = None;
            }
            tell(&app, &Run { head, steps: steps(&log) });
            return;
        }
        if log.len() != had {
            had = log.len();
            tell(&app, &Run { head: head.clone(), steps: steps(&log) });
        }
        std::thread::sleep(LOOK);
    }
}

fn only(window: &WebviewWindow, label: &str) -> Result<(), String> {
    if window.label() == label { Ok(()) } else { Err("Freefall is started from the clipboard's own window.".into()) }
}

/// A person's press. `share`: they were told their whole screen goes to the model's maker, and pressed anyway.
#[tauri::command(async)]
pub fn freefall_start(app: AppHandle, window: WebviewWindow, task: String, model: String, share: bool) -> Result<Run, String> {
    only(&window, WIDGET)?;
    let spec = self::model(&model).ok_or("Foundation doesn't offer Freefall that model.")?;
    if model != "practice" && !share {
        return Err("Freefall sends pictures of your whole screen to that model. Say yes to that first.".into());
    }
    let task = short(&task);
    if task.is_empty() {
        return Err("Say what it should do.".into());
    }
    let exe = find().ok_or("Freefall isn't installed on this computer.")?;
    let state = app.state::<Freefall>();
    // held until it is running, so two presses are one run
    let mut going = state.going.lock().unwrap();
    if going.is_some() {
        return Err("Freefall is already at work. Stop it first.".into());
    }
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let head = Head { id: at.to_string(), at, task, model, state: State::Running, why: None };
    let dir = runs_dir(&app)?.join(&head.id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    write_head(&dir, &head)?;
    let out = fs::File::create(dir.join("out.txt")).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let mut cmd = Command::new(exe);
    // = so a task that starts with a dash is still the task
    cmd.arg("run").arg(format!("--text={}", head.task)).args(["--provider", spec, "--dry-run", "--no-tap", "--quiet"]);
    if share {
        cmd.arg("--accept-whole-screen");
    }
    cmd.arg("--runs-dir").arg(&dir).current_dir(&dir).env("PYTHONUTF8", "1").stdin(Stdio::null()).stdout(out).stderr(err);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            let _ = fs::remove_dir_all(&dir);
            return Err(format!("Freefall didn't start: {e}"));
        }
    };
    *going = Some(Going {
        id: head.id.clone(),
        #[cfg(windows)]
        _job: crate::server::job::Job::holding(&child),
        child,
    });
    drop(going);
    let run = Run { head: head.clone(), steps: Vec::new() };
    let follower = app.clone();
    std::thread::spawn(move || follow(follower, dir, head));
    Ok(run)
}

/// End it and whatever it started, at once.
#[tauri::command(async)]
pub fn freefall_stop(app: AppHandle) {
    let state = app.state::<Freefall>();
    let mut going = state.going.lock().unwrap();
    if let Some(g) = going.as_mut() {
        let _ = g.child.kill();
        // the job goes with it, and every process in the job
        *going = None;
    }
}

/// what it has done here, newest first
#[tauri::command(async)]
pub fn freefall_runs(app: AppHandle) -> Vec<Run> {
    let going = app.state::<Freefall>().going.lock().unwrap().as_ref().map(|g| g.id.clone());
    let Ok(dirs) = runs_dir(&app).and_then(|d| fs::read_dir(d).map_err(|e| e.to_string())) else { return Vec::new() };
    let mut dirs: Vec<PathBuf> = dirs.flatten().map(|e| e.path()).collect();
    // named by when they began
    dirs.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
    dirs.iter().filter_map(|d| read_run(d, going.as_deref())).take(KEPT).collect()
}

/// A person's second press: the history goes, but for the run that is going on.
#[tauri::command(async)]
pub fn freefall_clear(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    only(&window, WIDGET)?;
    let going = app.state::<Freefall>().going.lock().unwrap().as_ref().map(|g| g.id.clone());
    let Ok(dirs) = fs::read_dir(runs_dir(&app)?) else { return Ok(()) };
    for d in dirs.flatten().filter(|d| Some(d.file_name().to_string_lossy().into_owned()) != going) {
        if d.path().join("run.json").is_file() {
            fs::remove_dir_all(d.path()).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// The clipboard says whether its Freefall section is unfolded.
#[tauri::command]
pub fn freefall_watch(app: AppHandle, on: bool) {
    app.state::<Freefall>().watched.store(on, Ordering::SeqCst);
}

/// at the work area's bottom left: over the taskbar where that is at the bottom, beside it where it isn't
fn note_at(area: (i32, i32, u32, u32), scale: f64, height: f64) -> (i32, i32, u32, u32) {
    let (x, y, aw, ah) = area;
    let w = ((NOTE_W * scale.clamp(0.5, 8.0)).round() as u32).min(aw);
    let h = ((height.clamp(0.0, 600.0) * scale.clamp(0.5, 8.0)).round() as u32).min(ah);
    (x, y + (ah - h) as i32, w, h)
}

/// Up without being given the keyboard: a person may be typing somewhere else. The system's own calls, since the
/// toolkit's `show` makes a window the one in front even where it was made not to take the keyboard.
fn up(w: &WebviewWindow, at: (i32, i32, u32, u32)) -> bool {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW};
        let Ok(h) = w.hwnd() else { return false };
        unsafe { SetWindowPos(h.0 as HWND, HWND_TOPMOST, at.0, at.1, at.2 as i32, at.3 as i32, SWP_NOACTIVATE | SWP_SHOWWINDOW) != 0 }
    }
    #[cfg(not(windows))]
    {
        let _ = w.set_size(tauri::PhysicalSize::new(at.2, at.3));
        let _ = w.set_position(tauri::PhysicalPosition::new(at.0, at.1));
        w.show().is_ok()
    }
}

fn away(w: &WebviewWindow) {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
        if let Ok(h) = w.hwnd() {
            unsafe { ShowWindow(h.0 as HWND, SW_HIDE) };
        }
    }
    #[cfg(not(windows))]
    let _ = w.hide();
}

/// The note's page has something to show, this high; 0 puts it away. It stays away while the section itself is read.
/// `ratio` is the page's own pixels to the screen's: larger than the screen's scale where a person reads larger text.
/// Answers whether it is up.
#[tauri::command(async)]
pub fn freefall_note(app: AppHandle, window: WebviewWindow, height: f64, ratio: f64) -> bool {
    if window.label() != NOTE {
        return false;
    }
    let reading = app.state::<Freefall>().watched.load(Ordering::SeqCst)
        && app.get_webview_window(WIDGET).and_then(|w| w.is_visible().ok()).unwrap_or(false);
    if height <= 0.0 || reading {
        away(&window);
        return false;
    }
    let Some(m) = app.primary_monitor().ok().flatten() else { return false };
    let area = m.work_area();
    let at = note_at((area.position.x, area.position.y, area.size.width, area.size.height), ratio, height);
    // Freefall looks at the screen: its own words are not part of it
    unseen(&window, true);
    up(&window, at)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOG: &str = concat!(
        r#"{"t": 0.02, "type": "session", "version": "0.6.0"}"#, "\n",
        r#"{"t": 0.5, "type": "turn", "turn": 1, "context": "Task: x"}"#, "\n",
        r#"{"t": 0.51, "type": "turn_done", "turn": 1, "prose": ["The list is below."], "text": "say \"Hi\""}"#, "\n",
        r#"{"t": 0.52, "type": "timing", "command": "say \"It says \\\"No\\\".\"", "extra": {"verdict": "allow"}}"#, "\n",
        r#"{"t": 0.53, "type": "timing", "command": "click 640 360", "extra": {"verdict": "allow"}}"#, "\n",
        r#"{"t": 0.54, "type": "timing", "command": "press win+r", "extra": {"verdict": "block"}}"#, "\n",
        r#"{"t": 0.55, "type": "timing", "command": "done \"finished\"", "extra": {}}"#, "\n",
        r#"{"t": 0.56, "type": "run_done", "status": "done", "summary": "finished", "error": null}"#, "\n",
        r#"{"t": 0.6, "type": "tim"#
    );

    #[test]
    fn its_log_is_read_as_steps_and_a_half_written_line_is_passed_over() {
        let got: Vec<_> = steps(LOG).into_iter().map(|s| (s.kind, s.text)).collect();
        let want = [("look", ""), ("think", "The list is below."), ("say", "It says \"No\"."), ("act", "click 640 360"), ("refused", "press win+r"), ("done", "finished")];
        assert_eq!(got, want.map(|(k, t)| (k, t.to_string())));
        assert_eq!(end(LOG), Some((State::Done, None)));
    }

    #[test]
    fn a_run_that_did_not_finish_says_why() {
        assert_eq!(end(r#"{"type":"run_done","status":"error","summary":"","error":"no key"}"#), Some((State::Failed, Some("no key".into()))));
        assert_eq!(end(r#"{"type":"turn"}"#), None);
    }

    #[test]
    fn a_run_left_running_by_a_closed_app_was_stopped() {
        let dir = std::env::temp_dir().join(format!("fdn-freefall-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let head = Head { id: "7".into(), at: 7, task: "x".into(), model: "practice".into(), state: State::Running, why: None };
        write_head(&dir, &head).unwrap();
        fs::write(dir.join("a.jsonl"), LOG).unwrap();
        assert_eq!(read_run(&dir, Some("7")).unwrap().head.state, State::Running);
        let run = read_run(&dir, None).unwrap();
        assert_eq!((run.head.state, run.steps.len()), (State::Stopped, 6));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_page_names_only_the_models_offered() {
        assert_eq!(model("practice"), Some("fake:demo"));
        assert_eq!(model("openai:gpt"), None);
    }

    #[test]
    fn its_words_stand_at_the_bottom_left_of_the_work_area() {
        assert_eq!(note_at((0, 0, 6016, 3288), 2.0, 120.0), (0, 3048, 760, 240));
        // a taskbar down the left side, and a screen lower than the note
        assert_eq!(note_at((96, 0, 1824, 100), 1.0, 400.0), (96, 0, 380, 100));
    }
}
