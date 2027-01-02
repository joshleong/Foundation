//! The capture clipboard's native side (docs/capture.md).
//!
//! The page keeps the clipboard (its clips, marks, notes and voice, in the origin's IndexedDB,
//! which the main window, the tray's small window and the capture stage share). This side does
//! only what a page can't:
//!
//! - grab the screen under the pointer as it is at the press, with the windows on it, and put the
//!   capture stage (`capture.html`) over that screen to pick a region, a window or the whole of it;
//! - sit in the tray, so Foundation is still there with its window closed;
//! - take Win+Shift+S, once a person has switched that on (a low-level keyboard hook: Windows
//!   keeps that shortcut for its own Snipping Tool and refuses `RegisterHotKey` for it);
//! - write a capture into the person's Screenshots folder, and start a native drag of it (with
//!   its voice note and its notes) into any other app.
//!
//! Every command here answers only Foundation's own windows (capabilities/capture.json). A name or
//! an id from the page is checked against a narrow pattern before it becomes a path, so a page can
//! write only capture files into Screenshots and the app's own `clips` folder, and can drag out
//! only those. Nothing here removes a file from Screenshots.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use crate::{carried, clipboard, control, revive};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

/// the stage laid over a screen while a capture is picked, and the strip while a recording runs
pub const STAGE: &str = "capture";
/// the tray's small window: Foundation folded down to its clipboard
pub const WIDGET: &str = "clipboard";

const STRIP_W: f64 = 640.0;
const STRIP_H: f64 = 56.0;
/// one write of a clip: the page sends a long recording in slices no larger than this
const MAX_SLICE: usize = 32 * 1024 * 1024;
/// a clip bigger than this is refused: hours of video, and a stop for a page that never ends
const MAX_BYTES: u64 = 16 * 1024 * 1024 * 1024;

/// A window on the grabbed screen, in the grab's own pixels.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Win {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub title: String,
    pub app: String,
}

/// What the stage is told about a grab. The picture itself is read apart (`capture_frame`).
#[derive(Serialize, Clone, Debug)]
pub struct FrameInfo {
    pub id: u64,
    /// always "image": a recording's screen is chosen in the window that records it
    pub kind: String,
    pub width: u32,
    pub height: u32,
    /// the screen's place on the desktop, in pixels
    pub x: i32,
    pub y: i32,
    /// device pixels per CSS pixel on that screen
    pub scale: f64,
    /// the windows on it, front first
    pub windows: Vec<Win>,
    /// the window that had the keyboard at the press
    pub front: Option<Win>,
}

struct Frame {
    bmp: Vec<u8>,
    info: FrameInfo,
}

#[derive(Default)]
pub struct Capture {
    frame: Mutex<Option<Frame>>,
    seq: AtomicU64,
    /// a stage is up: another press is ignored
    busy: AtomicBool,
    /// a recording is running and its strip is wanted: the stage goes back to being it after a capture
    strip: AtomicBool,
    /// a recording is running, whether or not its strip was put away: an update waits for it (`tucked.rs`)
    recording: AtomicBool,
    hotkey_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

#[derive(Serialize)]
pub struct ShellInfo {
    /// whether this shell can grab the screen itself
    pub native: bool,
    /// a clip pulled off the board leaves as files, by the system's own drag (`clip_drag`): a page's drag carries
    /// none out of WKWebView
    pub drag: bool,
    /// the asking window stands on the system's dark glass, so its page may let the desktop through (clipboard.rs)
    pub glass: bool,
    /// whether Win+Shift+S is Foundation's
    pub hotkey: bool,
    pub screenshots: String,
    /// the clipboard's window grows for a picker or an area (`clipboard_room`)
    pub room: bool,
    /// who can plan for Control here, in the window that may start it (src/control.rs)
    pub control: Vec<foundation_control::Who>,
    /// this shell keeps a vault, in the clipboard's own window (src/vault.rs)
    pub vault: bool,
    /// running from a drive, as the clipboard alone (src/carried.rs)
    pub carried: bool,
}

// ---------------------------------------------------------------- names and folders

/// a clip's id as the page makes it: letters, digits and dashes
pub fn safe_id(id: &str) -> Option<&str> {
    let ok = !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    ok.then_some(id)
}

/// a capture's file name in Screenshots: "Foundation 2026-12-17 143022.png" (or .webm), nothing else
pub fn safe_name(name: &str) -> Option<&str> {
    let (stem, ext) = name.rsplit_once('.')?;
    let ok = matches!(ext, "png" | "webm")
        && stem.starts_with("Foundation ")
        && stem.len() <= 80
        && stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b' ' || b == b'-' || b == b'(' || b == b')');
    ok.then_some(name)
}

/// the parts of a clip kept in the app's own folder, by the name the page gives them
fn part_file(part: &str) -> Option<&'static str> {
    match part {
        "voice" => Some("voice.webm"),
        "notes" => Some("notes.md"),
        "thumb" => Some("thumb.png"),
        _ => None,
    }
}

fn screenshots_dir(app: &AppHandle) -> PathBuf {
    if let Some(d) = carried::home() {
        return d.join("Screenshots");
    }
    #[cfg(windows)]
    if let Some(p) = win::screenshots_dir() {
        return p;
    }
    app.path().picture_dir().unwrap_or_else(|_| PathBuf::from(".")).join("Screenshots")
}

/// the app's own data: this computer's, or the drive it is carried on
pub fn kept_in(app: &AppHandle) -> Result<PathBuf, String> {
    match carried::home() {
        Some(d) => Ok(d.to_path_buf()),
        None => app.path().app_local_data_dir().map_err(|e| e.to_string()),
    }
}

fn clips_dir(app: &AppHandle) -> Result<PathBuf, String> {
    kept_in(app).map(|d| d.join("clips"))
}

fn settings_file(app: &AppHandle) -> Option<PathBuf> {
    kept_in(app).ok().map(|d| d.join("capture.json"))
}

/// Win+Shift+S is taken only after a person switched it on; the choice is kept beside the app's data.
#[cfg(windows)]
fn hotkey_saved(app: &AppHandle) -> bool {
    settings_file(app)
        .and_then(|f| fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v| v.get("hotkey").and_then(|h| h.as_bool()))
        .unwrap_or(false)
}

fn save_hotkey(app: &AppHandle, on: bool) {
    if let Some(f) = settings_file(app) {
        if let Some(dir) = f.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(f, serde_json::json!({ "hotkey": on }).to_string());
    }
}

fn set_hotkey(app: &AppHandle, on: bool) {
    #[cfg(windows)]
    win::HOTKEY_ON.store(on, Ordering::SeqCst);
    save_hotkey(app, on);
    if let Some(item) = app.state::<Capture>().hotkey_item.lock().unwrap().as_ref() {
        let _ = item.set_checked(on);
    }
    let _ = app.emit("capture-shell", ());
}

fn hotkey_on() -> bool {
    #[cfg(windows)]
    return win::HOTKEY_ON.load(Ordering::SeqCst);
    #[cfg(not(windows))]
    false
}

// ---------------------------------------------------------------- the stage

/// Grab the screen under the pointer and hand it to the stage. The stage shows itself once it
/// has painted the grab (`capture_ready`), so what a person sees is the screen, held still.
pub fn begin(app: &AppHandle) {
    let app = app.clone();
    // off the event loop: the grab copies a whole screen, and the tray's window is put away first
    std::thread::spawn(move || {
        let state = app.state::<Capture>();
        if state.busy.swap(true, Ordering::SeqCst) {
            return;
        }
        if let Err(e) = grab_to_stage(&app) {
            state.busy.store(false, Ordering::SeqCst);
            let _ = app.emit("capture-error", e);
        }
    });
}

#[cfg(windows)]
fn grab_to_stage(app: &AppHandle) -> Result<(), String> {
    let Some(stage) = app.get_webview_window(STAGE) else {
        return Err("Foundation's capture window isn't open.".into());
    };
    // the strip gives its window up for a moment: the capture is taken without it
    if app.state::<Capture>().strip.load(Ordering::SeqCst) {
        let _ = stage.hide();
    }
    if crate::showing(app, WIDGET) {
        clipboard::gone(app);
        // a frame or two for the desktop to draw without it
        std::thread::sleep(std::time::Duration::from_millis(140));
    }
    let shot = win::shot()?;
    let state = app.state::<Capture>();
    let info = FrameInfo {
        id: state.seq.fetch_add(1, Ordering::SeqCst) + 1,
        kind: "image".into(),
        width: shot.w,
        height: shot.h,
        x: shot.x,
        y: shot.y,
        scale: shot.scale,
        windows: shot.windows,
        front: shot.front,
    };
    *state.frame.lock().unwrap() = Some(Frame { bmp: shot.bmp, info: info.clone() });
    win::exclude_from_capture(&stage, false);
    let _ = stage.set_position(PhysicalPosition::new(shot.x, shot.y));
    let _ = stage.set_size(PhysicalSize::new(shot.w, shot.h));
    stage.emit("capture-begin", info.clone()).map_err(|e| e.to_string())?;
    // a stage that never answers (its page didn't load) must not leave the shortcut dead
    let id = info.id;
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        let state = app.state::<Capture>();
        let waiting = state.frame.lock().unwrap().as_ref().map(|f| f.info.id) == Some(id);
        let shown = app.get_webview_window(STAGE).and_then(|w| w.is_visible().ok()).unwrap_or(false);
        if waiting && !shown {
            *state.frame.lock().unwrap() = None;
            state.busy.store(false, Ordering::SeqCst);
        }
    });
    Ok(())
}

#[cfg(not(windows))]
fn grab_to_stage(_app: &AppHandle) -> Result<(), String> {
    Err("Foundation grabs the screen itself only on Windows for now; the page asks the system instead.".into())
}

#[tauri::command]
pub fn capture_shell(app: AppHandle, window: tauri::Window) -> ShellInfo {
    ShellInfo {
        native: cfg!(windows) && app.get_webview_window(STAGE).is_some(),
        drag: true,
        glass: window.label() == WIDGET && clipboard::glass(&app),
        hotkey: hotkey_on(),
        screenshots: screenshots_dir(&app).display().to_string(),
        room: true,
        control: if window.label() == WIDGET { control::minds() } else { Vec::new() },
        vault: true,
        carried: carried::home().is_some(),
    }
}

/// A person's press, in the tray's menu or on the clipboard: whether Win+Shift+S is Foundation's.
#[tauri::command]
pub fn capture_set_hotkey(app: AppHandle, on: bool) {
    set_hotkey(&app, on);
}

#[tauri::command]
pub fn capture_start(app: AppHandle) {
    begin(&app);
}

#[tauri::command]
pub fn capture_info(state: tauri::State<'_, Capture>) -> Option<FrameInfo> {
    state.frame.lock().unwrap().as_ref().map(|f| f.info.clone())
}

/// The grabbed screen as a BMP (no encoding to wait for; the page crops it and makes the PNG).
#[tauri::command]
pub fn capture_frame(state: tauri::State<'_, Capture>) -> Result<Response, String> {
    match state.frame.lock().unwrap().as_ref() {
        Some(f) => Ok(Response::new(f.bmp.clone())),
        None => Err("No capture is waiting.".into()),
    }
}

/// The stage has painted the grab: put it in front.
#[tauri::command]
pub fn capture_ready(app: AppHandle, state: tauri::State<'_, Capture>) {
    if state.frame.lock().unwrap().is_none() {
        return;
    }
    if let Some(w) = app.get_webview_window(STAGE) {
        let _ = w.show();
        let _ = w.set_focus();
        revive::shown(&app, STAGE);
    }
}

/// The strip that says a recording is running and holds Stop: at the top of the main screen, above
/// everything, and kept out of what is recorded. The page asks for it only once the person has
/// chosen what to share (2026-12-23: the window used to be folded before the browser's own picker
/// was up, and the picker, drawn inside it, had its buttons below the foot of the screen).
fn place_strip(app: &AppHandle, w: &tauri::WebviewWindow) {
    let Some(m) = app.primary_monitor().ok().flatten().or_else(|| w.current_monitor().ok().flatten()) else { return };
    let scale = m.scale_factor();
    let area = m.work_area();
    let (x, y, sw, sh) = strip_at(area.position.x, area.position.y, area.size.width, scale);
    #[cfg(windows)]
    win::exclude_from_capture(w, true);
    let _ = w.set_size(PhysicalSize::new(sw, sh));
    let _ = w.set_position(PhysicalPosition::new(x, y));
    let _ = w.show();
    revive::shown(app, STAGE);
}

/// The stage's window is hidden and the grab let go. `strip`: and no recording's strip is wanted there any more.
pub fn put_away(app: &AppHandle, strip: bool) {
    let state = app.state::<Capture>();
    *state.frame.lock().unwrap() = None;
    state.busy.store(false, Ordering::SeqCst);
    if strip {
        state.strip.store(false, Ordering::SeqCst);
    }
    if let Some(w) = app.get_webview_window(STAGE) {
        let _ = w.hide();
        unseen(&w, false);
    }
}

/// the browser that held them has ended: no recording runs, and no strip is wanted
pub fn lost(app: &AppHandle) {
    let state = app.state::<Capture>();
    state.strip.store(false, Ordering::SeqCst);
    state.recording.store(false, Ordering::SeqCst);
}

/// the stage was made again: the strip goes back where a recording in another window still wants it
pub fn strip_back(app: &AppHandle) {
    if app.state::<Capture>().strip.load(Ordering::SeqCst) {
        if let Some(w) = app.get_webview_window(STAGE) {
            place_strip(app, &w);
        }
    }
}

/// Keep a window out of what is recorded, or put it back in. Elsewhere than on Windows it stays in the picture.
pub fn unseen(w: &tauri::WebviewWindow, on: bool) {
    #[cfg(windows)]
    win::exclude_from_capture(w, on);
    #[cfg(not(windows))]
    let _ = (w, on);
}

/// a recording or a meeting is running in one of the windows
pub fn recording(app: &AppHandle) -> bool {
    app.state::<Capture>().recording.load(Ordering::SeqCst)
}

/// where the strip sits on a work area: centred, just under its top edge, never wider than it
fn strip_at(left: i32, top: i32, width: u32, scale: f64) -> (i32, i32, u32, u32) {
    let sw = ((STRIP_W * scale).round() as u32).min(width);
    let sh = (STRIP_H * scale).round() as u32;
    (left + ((width - sw) / 2) as i32, top + (12.0 * scale).round() as i32, sw, sh)
}

#[tauri::command]
pub fn capture_strip(app: AppHandle, state: tauri::State<'_, Capture>, show: bool, recording: bool) {
    state.recording.store(recording, Ordering::SeqCst);
    state.strip.store(show, Ordering::SeqCst);
    // a stage is up: the strip waits until the capture is done (`capture_end`)
    if state.busy.load(Ordering::SeqCst) {
        return;
    }
    let Some(w) = app.get_webview_window(STAGE) else { return };
    if show {
        place_strip(&app, &w);
    } else {
        let _ = w.hide();
        #[cfg(windows)]
        win::exclude_from_capture(&w, false);
    }
}

/// The stage is done (a clip was kept, or nothing was): put it away and forget the grab.
#[tauri::command]
pub fn capture_end(app: AppHandle, state: tauri::State<'_, Capture>, show_clipboard: bool) {
    *state.frame.lock().unwrap() = None;
    state.busy.store(false, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(STAGE) {
        if state.strip.load(Ordering::SeqCst) {
            place_strip(&app, &w);
        } else {
            let _ = w.hide();
            #[cfg(windows)]
            win::exclude_from_capture(&w, false);
        }
    }
    if show_clipboard {
        clipboard::show(&app, true);
    }
}

// ---------------------------------------------------------------- files

fn header<'a>(request: &'a Request<'_>, name: &str) -> Option<&'a str> {
    request.headers().get(name).and_then(|v| v.to_str().ok())
}

/// Keep one part of a clip as a file: the picture or the video in Screenshots, its voice note,
/// notes and small picture in the app's own folder. The body is the file; the headers name it.
/// A long recording comes in slices: `x-clip-at` is where this one starts, `x-clip-more` says
/// another follows. It has its own name only once it is whole.
#[tauri::command]
pub fn clip_save(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("A clip is saved as bytes.".into());
    };
    let at = match header(&request, "x-clip-at") {
        Some(v) => v.parse::<u64>().map_err(|_| "That isn't a place in a file.")?,
        None => 0,
    };
    let more = header(&request, "x-clip-more") == Some("1");
    if bytes.len() > MAX_SLICE || at.saturating_add(bytes.len() as u64) > MAX_BYTES {
        return Err("That capture is too big to keep.".into());
    }
    let part = header(&request, "x-clip-part").unwrap_or("");
    let path = if part == "file" {
        let name = header(&request, "x-clip-name").and_then(safe_name).ok_or("That isn't a capture's file name.")?;
        screenshots_dir(&app).join(name)
    } else {
        let id = header(&request, "x-clip-id").and_then(safe_id).ok_or("That isn't a clip.")?;
        let file = part_file(part).ok_or("That isn't a part of a clip.")?;
        clips_dir(&app)?.join(id).join(file)
    };
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("Can't make {}: {e}", dir.display()))?;
    }
    write_slice(&path, at, bytes, more).map_err(|e| format!("Can't write {}: {e}", path.display()))?;
    Ok(path.display().to_string())
}

/// One slice of a file: the first begins it, each next goes on exactly where the last one ended, and
/// the last gives it its name. Until then it is `<name>.part`, so half a recording never looks whole.
fn write_slice(path: &Path, at: u64, bytes: &[u8], more: bool) -> std::io::Result<()> {
    use std::io::{Error, ErrorKind, Write};
    if at == 0 && !more {
        return fs::write(path, bytes);
    }
    let mut part = path.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    let mut file = if at == 0 { fs::File::create(&part)? } else { fs::OpenOptions::new().append(true).open(&part)? };
    if file.metadata()?.len() != at {
        return Err(Error::new(ErrorKind::InvalidInput, "a piece of it is missing"));
    }
    file.write_all(bytes)?;
    if more {
        return Ok(());
    }
    file.sync_all()?;
    drop(file);
    fs::rename(&part, path)
}

/// the files a drag of this clip carries: the capture, then its voice note if it has one, and its notes where a person
/// wrote any (every clip has a notes file: without words of theirs it only says when and where it was taken)
fn drag_files(shots: &Path, clips: &Path, id: &str, name: &str, notes: bool) -> Vec<PathBuf> {
    let dir = clips.join(id);
    [Some(shots.join(name)), Some(dir.join("voice.webm")), notes.then(|| dir.join("notes.md"))].into_iter().flatten().filter(|p| p.is_file()).collect()
}

/// what is seen under the pointer: the clip's small picture, or Foundation's mark for one that has none (macOS's side
/// of `drag` ends the app if it is given no picture)
fn drag_picture(thumb: Option<Vec<u8>>) -> Vec<u8> {
    let png = thumb.filter(|p| p.starts_with(b"\x89PNG\r\n\x1a\n")).unwrap_or_else(|| include_bytes!("../icons/128x128.png").to_vec());
    at_half_size(png)
}

/// macOS draws a picture at the size it says it is. A PNG that says nothing is a point to a pixel, twice as large as
/// the card it was pulled from and blurred on a Retina screen, so it is made to say 144 dots an inch.
fn at_half_size(png: Vec<u8>) -> Vec<u8> {
    // the signature and IHDR, always first and always this long
    const HEAD: usize = 33;
    if !cfg!(target_os = "macos") || png.len() < HEAD || png.windows(4).any(|w| w == b"pHYs") {
        return png;
    }
    let mut said = b"pHYs".to_vec();
    let per_metre = 5669u32.to_be_bytes();
    said.extend_from_slice(&per_metre);
    said.extend_from_slice(&per_metre);
    said.push(1);
    let mut out = png[..HEAD].to_vec();
    out.extend_from_slice(&9u32.to_be_bytes());
    out.extend_from_slice(&said);
    out.extend_from_slice(&crc32(&said).to_be_bytes());
    out.extend_from_slice(&png[HEAD..]);
    out
}

/// PNG's own checksum of a chunk
fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |crc, b| (0..8).fold(crc ^ *b as u32, |c, _| if c & 1 == 1 { (c >> 1) ^ 0xEDB8_8320 } else { c >> 1 }))
}

/// Start the system's own drag of a clip's files from this window: into Foundation's grid, a chat
/// box in a browser, a folder, a message. Answers once it is dropped or let go. Async, so it is
/// not run on the window's thread, which the drag itself needs.
#[tauri::command]
pub async fn clip_drag(app: AppHandle, window: tauri::Window, id: String, name: String, notes: bool) -> Result<bool, String> {
    let id = safe_id(&id).ok_or("That isn't a clip.")?.to_string();
    let name = safe_name(&name).ok_or("That isn't a capture's file name.")?.to_string();
    let clips = clips_dir(&app)?;
    let files = drag_files(&screenshots_dir(&app), &clips, &id, &name, notes);
    if files.is_empty() {
        return Err("That capture's file is gone from Screenshots.".into());
    }
    let image = drag::Image::Raw(drag_picture(fs::read(clips.join(&id).join("thumb.png")).ok()));
    let (tx, mut rx) = tauri::async_runtime::channel::<Result<bool, String>>(1);
    // the drag is the window's own thread's to run (OLE), and holds it until the drop
    app.run_on_main_thread(move || {
        let sent = tx.clone();
        // on Linux the drag starts from the GTK window under Tauri's; elsewhere from Tauri's own
        #[cfg(target_os = "linux")]
        let source = match window.gtk_window() {
            Ok(w) => w,
            Err(e) => return drop(tx.try_send(Err(e.to_string()))),
        };
        #[cfg(not(target_os = "linux"))]
        let source = window;
        let started = drag::start_drag(
            &source,
            drag::DragItem::Files(files),
            image,
            move |result, _| {
                let _ = sent.try_send(Ok(matches!(result, drag::DragResult::Dropped)));
            },
            drag::Options::default(),
        );
        if let Err(e) = started {
            let _ = tx.try_send(Err(e.to_string()));
        }
    })
    .map_err(|e| e.to_string())?;
    rx.recv().await.unwrap_or(Ok(false))
}

/// A clip left the clipboard: its voice note, notes and small picture in the app's folder go with
/// it. The capture in Screenshots is the person's file and stays.
#[tauri::command]
pub fn clip_forget(app: AppHandle, id: String) -> Result<(), String> {
    let id = safe_id(&id).ok_or("That isn't a clip.")?;
    let dir = clips_dir(&app)?.join(id);
    if dir.is_dir() {
        fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------------------------------------------------------------- windows and the tray

fn show_main(app: &AppHandle) {
    if revive::wanted(app, "main") {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[tauri::command]
pub fn open_foundation(app: AppHandle) {
    show_main(&app);
}

/// one of the small pages in a window of its own, still hidden: a press of the shortcut should meet a page that's loaded
pub fn small<'a>(app: &'a AppHandle, label: &str, file: &str) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    let url = if tauri::is_dev() {
        WebviewUrl::App(file.into())
    } else {
        let port = if carried::home().is_some() { carried::PORT } else { crate::PORT };
        WebviewUrl::External(format!("http://localhost:{port}/{file}").parse().expect("loopback url"))
    };
    let w = WebviewWindowBuilder::new(app, label, url)
        .visible(false)
        .decorations(false)
        .skip_taskbar(true)
        .always_on_top(true);
    match carried::home() {
        Some(d) => w.data_directory(d.join("window")),
        None => w,
    }
}

pub fn stage(app: &AppHandle) -> tauri::Result<()> {
    let w = small(app, STAGE, "capture.html")
        .title("Foundation capture")
        .resizable(false)
        .shadow(false)
        .build()?;
    revive::watch(app, &w);
    Ok(())
}

pub fn widget(app: &AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    let w = small(app, WIDGET, "clipboard.html")
        .title("Foundation clipboard")
        .inner_size(clipboard::WIDTH, clipboard::HEIGHT)
        .min_inner_size(clipboard::MIN.0, clipboard::MIN.1)
        .maximizable(false)
        // the page draws its own ground over the system's glass (clipboard.rs)
        .transparent(true)
        // pictures dropped on it go to the page, which keeps them as clips
        .disable_drag_drop_handler()
        .build()?;
    clipboard::setup(app, &w);
    revive::watch(app, &w);
    Ok(w)
}

/// The stage, the small window, the tray and the shortcut. Called once the main window exists.
pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    stage(app)?;
    widget(app)?;
    // what Control says, at the bottom left: made only where it can work
    if foundation_control::SUPPORTED {
        control::note_window(app)?;
    }

    let capture = MenuItem::with_id(app, "capture", "New capture", true, None::<&str>)?;
    let record = MenuItem::with_id(app, "record", "Record the screen or a meeting", true, None::<&str>)?;
    let clipboard = MenuItem::with_id(app, "clipboard", "Clipboard", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open Foundation", true, None::<&str>)?;
    let folder = MenuItem::with_id(app, "folder", "Screenshots folder", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Foundation", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&capture, &record, &clipboard, &PredefinedMenuItem::separator(app)?, &open, &folder, &PredefinedMenuItem::separator(app)?, &quit],
    )?;
    // Windows' own shortcut, offered only there
    #[cfg(windows)]
    {
        let hotkey = CheckMenuItem::with_id(app, "hotkey", "Win+Shift+S captures with Foundation", true, hotkey_saved(app), None::<&str>)?;
        menu.insert(&hotkey, 6)?;
        *app.state::<Capture>().hotkey_item.lock().unwrap() = Some(hotkey);
        if crate::chat_window::available(app) {
            let chat = MenuItem::with_id(app, "chatform", "Open ChatForm", true, None::<&str>)?;
            menu.insert(&chat, 5)?;
        }
    }

    let mut tray = TrayIconBuilder::with_id("foundation")
        .tooltip("Foundation")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            // only Windows' shell grabs the screen itself; elsewhere the clipboard's own Capture asks the system
            "capture" if cfg!(windows) => begin(app),
            // the browser asks which screen only after a press in the window that records: its Record is at the top
            "capture" | "record" | "clipboard" => clipboard::show(app, true),
            "open" => show_main(app),
            #[cfg(windows)]
            "chatform" => crate::chat_window::launch(app),
            "folder" => {
                use tauri_plugin_opener::OpenerExt;
                let dir = screenshots_dir(app);
                let _ = fs::create_dir_all(&dir);
                let _ = app.opener().open_path(dir.display().to_string(), None::<&str>);
            }
            // the check has already flipped: read it back
            "hotkey" => set_hotkey(app, !hotkey_on()),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } => clipboard::toggle(tray.app_handle()),
            TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } => show_main(tray.app_handle()),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    if carried::home().is_some() {
        // there is no main window to open it from
        open.set_enabled(false)?;
        clipboard::show(app, true);
    }

    #[cfg(windows)]
    win::watch_keys(app.clone(), hotkey_saved(app));
    Ok(())
}

// ---------------------------------------------------------------- Windows

#[cfg(windows)]
mod win {
    use super::Win;
    use std::ffi::c_void;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::OnceLock;
    use tauri::AppHandle;
    use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, GetMonitorInfoW, MonitorFromPoint, ReleaseDC, SelectObject, BITMAPINFO,
        BITMAPINFOHEADER, CAPTUREBLT, DIB_RGB_COLORS, MONITORINFO, MONITOR_DEFAULTTONEAREST, SRCCOPY,
    };
    use windows_sys::Win32::System::Com::CoTaskMemFree;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows_sys::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT};
    use windows_sys::Win32::UI::Shell::{FOLDERID_Screenshots, SHGetKnownFolderPath};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, EnumWindows, GetCursorPos, GetForegroundWindow, GetMessageW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        SetWindowDisplayAffinity, SetWindowsHookExW, HC_ACTION, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, WDA_EXCLUDEFROMCAPTURE, WDA_NONE, WH_KEYBOARD_LL, WM_KEYDOWN,
        WM_SYSKEYDOWN,
    };

    pub struct Shot {
        pub x: i32,
        pub y: i32,
        pub w: u32,
        pub h: u32,
        pub scale: f64,
        pub bmp: Vec<u8>,
        pub windows: Vec<Win>,
        pub front: Option<Win>,
    }

    /// a 32-bit top-down BMP's two headers, for `w` × `h` pixels
    pub fn bmp_header(w: u32, h: u32) -> Vec<u8> {
        let pixels = w * h * 4;
        let mut b = Vec::with_capacity(54);
        b.extend_from_slice(b"BM");
        b.extend_from_slice(&(54 + pixels).to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b.extend_from_slice(&54u32.to_le_bytes());
        b.extend_from_slice(&40u32.to_le_bytes());
        b.extend_from_slice(&(w as i32).to_le_bytes());
        b.extend_from_slice(&(-(h as i32)).to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&32u16.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b.extend_from_slice(&pixels.to_le_bytes());
        b.extend_from_slice(&2835i32.to_le_bytes());
        b.extend_from_slice(&2835i32.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b
    }

    /// The screen the pointer is on, as it is now, with the windows on it.
    pub fn shot() -> Result<Shot, String> {
        unsafe {
            let mut p = POINT { x: 0, y: 0 };
            GetCursorPos(&mut p);
            let monitor = MonitorFromPoint(p, MONITOR_DEFAULTTONEAREST);
            let mut mi: MONITORINFO = std::mem::zeroed();
            mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
            if GetMonitorInfoW(monitor, &mut mi) == 0 {
                return Err("Windows wouldn't say which screen the pointer is on.".into());
            }
            let r = mi.rcMonitor;
            let (w, h) = (r.right - r.left, r.bottom - r.top);
            if w <= 0 || h <= 0 {
                return Err("That screen has no size.".into());
            }
            let (mut dx, mut dy) = (96u32, 96u32);
            GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);

            let screen = GetDC(std::ptr::null_mut());
            let mem = CreateCompatibleDC(screen);
            let mut bi: BITMAPINFO = std::mem::zeroed();
            bi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            bi.bmiHeader.biWidth = w;
            bi.bmiHeader.biHeight = -h;
            bi.bmiHeader.biPlanes = 1;
            bi.bmiHeader.biBitCount = 32;
            let mut bits: *mut c_void = std::ptr::null_mut();
            let dib = CreateDIBSection(screen, &bi, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
            if dib.is_null() || bits.is_null() {
                DeleteDC(mem);
                ReleaseDC(std::ptr::null_mut(), screen);
                return Err("Windows had no room to copy the screen.".into());
            }
            let old = SelectObject(mem, dib);
            let ok = BitBlt(mem, 0, 0, w, h, screen, r.left, r.top, SRCCOPY | CAPTUREBLT);
            let n = (w as usize) * (h as usize) * 4;
            let mut bmp = bmp_header(w as u32, h as u32);
            bmp.reserve_exact(n);
            bmp.extend_from_slice(std::slice::from_raw_parts(bits as *const u8, n));
            SelectObject(mem, old);
            DeleteObject(dib);
            DeleteDC(mem);
            ReleaseDC(std::ptr::null_mut(), screen);
            if ok == 0 {
                return Err("Windows wouldn't copy the screen.".into());
            }
            // GDI leaves the fourth byte of each pixel as it likes; a reader that honours it would see holes
            for px in bmp[54..].chunks_exact_mut(4) {
                px[3] = 255;
            }
            let all = windows_on(&r);
            let front = window_at(GetForegroundWindow(), &r);
            Ok(Shot { x: r.left, y: r.top, w: w as u32, h: h as u32, scale: dx as f64 / 96.0, bmp, windows: all, front })
        }
    }

    unsafe fn text_of(hwnd: HWND) -> String {
        let mut buf = [0u16; 512];
        let n = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    /// the program a window belongs to, as its file's name without ".exe"
    unsafe fn app_of(hwnd: HWND) -> String {
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return String::new();
        }
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(process, 0, buf.as_mut_ptr(), &mut n);
        CloseHandle(process);
        if ok == 0 {
            return String::new();
        }
        let path = PathBuf::from(String::from_utf16_lossy(&buf[..n as usize]));
        path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
    }

    /// a window as the stage needs it: where it shows on the screen `r`, clipped to it; None if it doesn't
    unsafe fn window_at(hwnd: HWND, r: &RECT) -> Option<Win> {
        if hwnd.is_null() || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return None;
        }
        let mut cloaked = 0u32;
        DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED as u32, &mut cloaked as *mut u32 as *mut c_void, 4);
        if cloaked != 0 {
            return None;
        }
        let title = text_of(hwnd);
        if title.is_empty() {
            return None;
        }
        let mut b: RECT = std::mem::zeroed();
        if DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS as u32, &mut b as *mut RECT as *mut c_void, std::mem::size_of::<RECT>() as u32) != 0 {
            return None;
        }
        let (left, top, right, bottom) = (b.left.max(r.left), b.top.max(r.top), b.right.min(r.right), b.bottom.min(r.bottom));
        if right - left < 8 || bottom - top < 8 {
            return None;
        }
        Some(Win { x: left - r.left, y: top - r.top, w: right - left, h: bottom - top, title, app: app_of(hwnd) })
    }

    struct Found {
        rect: RECT,
        list: Vec<Win>,
    }

    unsafe extern "system" fn each_window(hwnd: HWND, lparam: LPARAM) -> i32 {
        let found = &mut *(lparam as *mut Found);
        if let Some(w) = window_at(hwnd, &found.rect) {
            // the desktop itself is "Program Manager": the whole screen is its own choice on the stage
            if w.title != "Program Manager" {
                found.list.push(w);
            }
        }
        1
    }

    /// the windows showing on the screen `r`, front first (EnumWindows walks them in that order)
    unsafe fn windows_on(r: &RECT) -> Vec<Win> {
        let mut found = Found { rect: *r, list: Vec::new() };
        EnumWindows(Some(each_window), &mut found as *mut Found as LPARAM);
        found.list
    }

    pub fn screenshots_dir() -> Option<PathBuf> {
        unsafe {
            let mut p: *mut u16 = std::ptr::null_mut();
            let hr = SHGetKnownFolderPath(&FOLDERID_Screenshots, 0, std::ptr::null_mut(), &mut p);
            let out = if hr == 0 && !p.is_null() {
                let mut n = 0;
                while *p.add(n) != 0 {
                    n += 1;
                }
                Some(PathBuf::from(String::from_utf16_lossy(std::slice::from_raw_parts(p, n))))
            } else {
                None
            };
            CoTaskMemFree(p as *const c_void);
            out
        }
    }

    /// Keep a window out of screen recordings (the strip that holds Stop), or put it back in.
    pub fn exclude_from_capture(w: &tauri::WebviewWindow, on: bool) {
        if let Ok(h) = w.hwnd() {
            unsafe {
                SetWindowDisplayAffinity(h.0 as HWND, if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE });
            }
        }
    }

    // -------- Win+Shift+S

    pub static HOTKEY_ON: AtomicBool = AtomicBool::new(false);
    /// the S of a press this hook took is still down: its release is taken too
    static HELD: AtomicBool = AtomicBool::new(false);
    static APP: OnceLock<AppHandle> = OnceLock::new();

    unsafe fn down(vk: u16) -> bool {
        GetAsyncKeyState(vk as i32) < 0
    }

    /// A key nobody has (0xE8), pressed and let go: with it between Win going down and coming up,
    /// Windows doesn't take the Win key alone as a press for the Start menu.
    unsafe fn mask_win_key() {
        let key = |flags| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: 0xE8, wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 } } };
        let keys = [key(0), key(KEYEVENTF_KEYUP)];
        SendInput(2, keys.as_ptr(), std::mem::size_of::<INPUT>() as i32);
    }

    /// Every key on the computer passes here while the hook is in, so it does one comparison and
    /// leaves: only S, held with Win and Shift and nothing else, while the switch is on, is taken.
    unsafe extern "system" fn on_key(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code == HC_ACTION as i32 {
            let k = &*(lparam as *const KBDLLHOOKSTRUCT);
            if k.vkCode == b'S' as u32 && k.flags & LLKHF_INJECTED == 0 {
                let pressed = wparam as u32 == WM_KEYDOWN || wparam as u32 == WM_SYSKEYDOWN;
                if pressed {
                    let ours = HOTKEY_ON.load(Ordering::Relaxed) && (down(VK_LWIN) || down(VK_RWIN)) && down(VK_SHIFT) && !down(VK_CONTROL) && !down(VK_MENU);
                    if ours {
                        // a held key repeats: begin once
                        if !HELD.swap(true, Ordering::SeqCst) {
                            mask_win_key();
                            if let Some(app) = APP.get() {
                                super::begin(app);
                            }
                        }
                        return 1;
                    }
                } else if HELD.swap(false, Ordering::SeqCst) {
                    return 1;
                }
            }
        }
        CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
    }

    /// The hook lives on a thread of its own with a message loop, which is how Windows calls it.
    /// It is put in once and stays; the switch only decides whether it takes the shortcut.
    pub fn watch_keys(app: AppHandle, on: bool) {
        HOTKEY_ON.store(on, Ordering::SeqCst);
        if APP.set(app).is_err() {
            return;
        }
        std::thread::spawn(|| unsafe {
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_key), GetModuleHandleW(std::ptr::null()), 0);
            if hook.is_null() {
                return;
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {}
        });
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn bmp_header_is_top_down_32_bit() {
            let h = bmp_header(3, 2);
            assert_eq!(h.len(), 54);
            assert_eq!(&h[0..2], b"BM");
            assert_eq!(u32::from_le_bytes(h[2..6].try_into().unwrap()), 54 + 24);
            assert_eq!(i32::from_le_bytes(h[18..22].try_into().unwrap()), 3);
            assert_eq!(i32::from_le_bytes(h[22..26].try_into().unwrap()), -2);
            assert_eq!(u16::from_le_bytes(h[28..30].try_into().unwrap()), 32);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_drag_always_has_a_picture_and_on_a_mac_it_is_the_cards_size() {
        let mark = include_bytes!("../icons/128x128.png");
        // PNG's own test value: the checksum of an empty IEND
        assert_eq!(crc32(b"IEND"), 0xAE42_6082);
        for none in [None, Some(vec![]), Some(b"not a picture".to_vec())] {
            assert!(drag_picture(none).starts_with(&mark[..33]));
        }
        let out = drag_picture(Some(mark.to_vec()));
        if cfg!(target_os = "macos") {
            assert_eq!(&out[37..41], b"pHYs");
            assert_eq!(u32::from_be_bytes(out[41..45].try_into().unwrap()), 5669);
            assert_eq!(crc32(&out[37..50]).to_be_bytes(), out[50..54]);
            assert_eq!(out[54..], mark[33..]);
            // one that already says its size is left as it is
            assert_eq!(at_half_size(out.clone()), out);
        } else {
            assert_eq!(out, mark);
        }
    }

    #[test]
    fn only_a_captures_name_becomes_a_file() {
        assert_eq!(safe_name("Foundation 2026-12-17 143022.png"), Some("Foundation 2026-12-17 143022.png"));
        assert_eq!(safe_name("Foundation 2026-12-17 143022 (2).webm"), Some("Foundation 2026-12-17 143022 (2).webm"));
        for bad in ["", "x.png", "Foundation.png", "Foundation ../x.png", "Foundation a\\b.png", "Foundation a/b.png", "Foundation a.exe", "Foundation a.png.lnk", "Foundation a:b.png", "Foundation a.b.png"] {
            assert_eq!(safe_name(bad), None, "{bad}");
        }
    }

    #[test]
    fn only_a_clips_id_becomes_a_folder() {
        assert_eq!(safe_id("20261217-143022-k3x9"), Some("20261217-143022-k3x9"));
        for bad in ["", "..", "a/b", "a\\b", "a.b", "a b", &"x".repeat(65)] {
            assert_eq!(safe_id(bad), None, "{bad}");
        }
        assert!(part_file("voice").is_some() && part_file("../x").is_none() && part_file("file").is_none());
    }

    #[test]
    fn a_long_recording_is_written_in_slices_and_named_only_when_whole() {
        let root = std::env::temp_dir().join(format!("fdn-slices-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let path = root.join("Foundation a.webm");
        write_slice(&path, 0, b"one ", true).unwrap();
        assert!(!path.exists());
        // a slice out of its place is refused, and what was written stays as it was
        assert!(write_slice(&path, 9, b"lost", true).is_err());
        write_slice(&path, 4, b"two ", true).unwrap();
        write_slice(&path, 8, b"three", false).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"one two three");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        // begun again, it starts over
        write_slice(&path, 0, b"new", false).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"new");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_strip_stands_whole_on_its_screen() {
        assert_eq!(strip_at(0, 0, 6016, 2.0), (2368, 24, 1280, 112));
        // a second screen, left of the main one and narrower than the strip
        assert_eq!(strip_at(-600, 40, 600, 1.0), (-600, 52, 600, 56));
    }

    #[test]
    fn a_drag_carries_only_what_is_there() {
        let root = std::env::temp_dir().join(format!("fdn-capture-{}", std::process::id()));
        let (shots, clips) = (root.join("shots"), root.join("clips"));
        fs::create_dir_all(clips.join("c1")).unwrap();
        fs::create_dir_all(&shots).unwrap();
        assert!(drag_files(&shots, &clips, "c1", "Foundation a.png", true).is_empty());
        fs::write(shots.join("Foundation a.png"), b"p").unwrap();
        fs::write(clips.join("c1").join("voice.webm"), b"v").unwrap();
        fs::write(clips.join("c1").join("thumb.png"), b"t").unwrap();
        fs::write(clips.join("c1").join("notes.md"), b"n").unwrap();
        let picture_and_voice = vec![shots.join("Foundation a.png"), clips.join("c1").join("voice.webm")];
        assert_eq!(drag_files(&shots, &clips, "c1", "Foundation a.png", false), picture_and_voice);
        assert_eq!(drag_files(&shots, &clips, "c1", "Foundation a.png", true), [picture_and_voice, vec![clips.join("c1").join("notes.md")]].concat());
        let _ = fs::remove_dir_all(&root);
    }
}
