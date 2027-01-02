//! The clipboard's own window (docs/capture.md): where it stands, how large, and what it is made of.
//!
//! It opens down the right side of the main screen, as tall as the work area (2026-12-23, Josh: "span the height of
//! the right side"). Pulled wider it stays docked there at that width; made shorter or carried off, it comes back
//! where it was left. A double press on its bar docks it again.
//!
//! For as long as the browser's picker or an area to pull is shown in it, it is larger (`clipboard_room`), and then it
//! goes back to where it stood: that size is never the one that is kept.
//!
//! Put away, it goes to the right, where the arrow on its bar points, and it comes back the same way (2027-01-01, Josh:
//! "when dismissing as well according to the icon it should animate to the right"). Windows only.
//!
//! Its ground is the system's own dark glass where the system has one (macOS's vibrancy, Windows 11's acrylic): the
//! page is told so (`ShellInfo::glass`) and only then lets the desktop through. Everywhere else the page keeps its
//! solid ground, so its words never stand on a bare desktop.

use crate::capture::{kept_in, unseen as keep_out, WIDGET};
use crate::window_size::{fit, rect_of, settle, Rect};
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::mpsc::Sender;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

/// docked: this wide, until a person pulls it
pub const WIDTH: f64 = 440.0;
pub const HEIGHT: f64 = 720.0;
/// no narrower or shorter than its bar and one clip
pub const MIN: (f64, f64) = (320.0, 420.0);
/// WebView2 draws "Choose what to share" inside the window that asks: this holds all of it, with a margin
const PICKER: (f64, f64) = (860.0, 760.0);
/// how long growing and going back take. A large screen draws a size slowly, so it is the time that is kept, not a
/// number of steps: what there is no time to draw is passed over
const TRAVEL: Duration = Duration::from_millis(200);
const STEP: Duration = Duration::from_millis(12);
/// coming out from the right, and leaving, which is quicker
#[cfg(windows)]
const COME: Duration = Duration::from_millis(280);
#[cfg(windows)]
const LEAVE: Duration = Duration::from_millis(200);
#[cfg(windows)]
const SETTLED: Duration = Duration::from_millis(200); // the glass, after it arrives
/// how far it goes, fading, where it can't leave by the screen's edge
#[cfg(any(windows, test))]
const ASIDE: f64 = 72.0;
/// an edge this near the work area's is on it
const NEAR: f64 = 6.0;

/// Where the window is kept. One or the other: docked it has no place of its own, only a width.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Place {
    /// down the main screen's right side, this wide in logical pixels
    Docked(f64),
    /// where a person put it, in physical pixels
    Free(Rect),
}

/// What the window is larger for, while it is.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Need {
    /// the browser's own picker of a screen, a window or a tab
    Picker,
    /// the shared screen, to pull a part of it
    Area,
}

#[derive(Default)]
pub struct ClipboardWindow {
    place: Mutex<Option<Place>>,
    need: Mutex<Option<Need>>,
    /// counts the moves: a newer one ends the one before it where it is
    moves: AtomicU64,
    wake: Mutex<Option<Sender<()>>>,
    glass: AtomicBool,
    /// on its way out: still seen, and already put away
    leaving: AtomicBool,
    /// how much of it has faded, of 255
    faded: AtomicU8,
}

/// the window seen at `at`, on the main screen's work area: still docked, or a person's own place for it
fn place_of(at: Rect, area: Rect, scale: f64) -> Place {
    let near = |a: i64, b: i64| (a - b).abs() as f64 <= NEAR * scale;
    let (right, foot) = (at.x as i64 + at.width as i64, at.y as i64 + at.height as i64);
    let docked = near(right, area.x as i64 + area.width as i64) && near(at.y as i64, area.y as i64) && near(foot, area.y as i64 + area.height as i64);
    if docked {
        Place::Docked((at.width as f64 / scale).round())
    } else {
        Place::Free(at)
    }
}

/// where `place` stands now, with the screens there are; a place on a screen that is gone is docked again
fn stand(place: Place, main: Rect, scale: f64, screens: &[Rect]) -> Rect {
    let dock = |width: f64| {
        let width = ((width.max(MIN.0) * scale).round() as u32).min(main.width);
        Rect { x: main.x + (main.width - width) as i32, y: main.y, width, height: main.height }
    };
    match place {
        Place::Docked(width) => dock(width),
        Place::Free(at) => fit(at, screens).unwrap_or_else(|| dock(WIDTH)),
    }
}

/// `at` with the room `need` asks for: on the screen it stands on, from the edge it is nearest, and never off it
fn roomy(at: Rect, need: Need, main: Rect, scale: f64, screens: &[Rect]) -> Rect {
    let over = |s: &Rect| {
        let side = |a: i32, aw: u32, b: i32, bw: u32| ((a as i64 + aw as i64).min(b as i64 + bw as i64) - (a as i64).max(b as i64)).max(0);
        side(at.x, at.width, s.x, s.width) * side(at.y, at.height, s.y, s.height)
    };
    let on = screens.iter().copied().max_by_key(over).filter(|s| over(s) > 0).unwrap_or(main);
    if need == Need::Area {
        return on;
    }
    let grow = |from: i32, size: u32, least: f64, edge: i32, room: u32| {
        let to = size.max((least * scale).round() as u32).min(room);
        let before = from - edge;
        let after = edge + room as i32 - (from + size as i32);
        let start = if after < before { from + size as i32 - to as i32 } else { from };
        (start.clamp(edge, edge + (room - to) as i32), to)
    };
    let (x, width) = grow(at.x, at.width, PICKER.0, on.x, on.width);
    let (y, height) = grow(at.y, at.height, PICKER.1, on.y, on.height);
    Rect { x, y, width, height }
}

/// `part` (0 to 1) of the way from `a` to `b`, quick at first and gentle at the end
fn between(a: Rect, b: Rect, part: f64) -> Rect {
    let t = 1.0 - (1.0 - part.clamp(0.0, 1.0)).powi(3);
    let mix = |a: i64, b: i64| a + ((b - a) as f64 * t).round() as i64;
    // the edges are what travel: one that both share doesn't stir
    let (l, u) = (mix(a.x as i64, b.x as i64), mix(a.y as i64, b.y as i64));
    let r = mix(a.x as i64 + a.width as i64, b.x as i64 + b.width as i64);
    let d = mix(a.y as i64 + a.height as i64, b.y as i64 + b.height as i64);
    Rect { x: l as i32, y: u as i32, width: (r - l) as u32, height: (d - u) as u32 }
}

/// Where it goes as it is put away: how far to the right its left edge ends up, and whether it fades on the way. From
/// beside the screen's right edge it slides off it. From further in, or where another screen begins at that edge and
/// would show it passing, it goes a little to the right and fades.
#[cfg(any(windows, test))]
fn way_out(at: Rect, screen: Rect, screens: &[Rect], scale: f64) -> (i32, bool) {
    let edge = screen.x + screen.width as i32;
    let beyond = screens.iter().any(|s| s.x >= edge && s.y < at.y + at.height as i32 && at.y < s.y + s.height as i32);
    if !beyond && edge - (at.x + at.width as i32) <= at.width as i32 {
        (edge, false)
    } else {
        (at.x + (ASIDE * scale).round() as i32, true)
    }
}

fn file(app: &AppHandle) -> Option<std::path::PathBuf> {
    kept_in(app).ok().map(|d| d.join("clipboard.json"))
}

fn main_screen(app: &AppHandle, w: &WebviewWindow) -> Option<Monitor> {
    app.primary_monitor().ok().flatten().or_else(|| w.current_monitor().ok().flatten())
}

/// Windows keeps an unseen border round a window that can be resized: how far what is seen stands inside it
fn border(w: &WebviewWindow) -> (i32, i32) {
    match (w.inner_position(), w.outer_position()) {
        (Ok(i), Ok(o)) => (i.x - o.x, i.y - o.y),
        _ => (0, 0),
    }
}

/// where it belongs now, with the room it has been asked for
fn home(app: &AppHandle, w: &WebviewWindow) -> Option<Rect> {
    let m = main_screen(app, w)?;
    let place = app.state::<ClipboardWindow>().place.lock().unwrap().unwrap_or(Place::Docked(WIDTH));
    let screens: Vec<Rect> = app.available_monitors().unwrap_or_default().iter().map(rect_of).collect();
    let at = stand(place, rect_of(&m), m.scale_factor(), &screens);
    let need = *app.state::<ClipboardWindow>().need.lock().unwrap();
    Some(need.map_or(at, |n| roomy(at, n, rect_of(&m), m.scale_factor(), &screens)))
}

/// its size and its place in one move, so an edge that stays where it is doesn't shake
#[cfg(windows)]
fn set(w: &WebviewWindow, at: Rect) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER};
    let (Ok(h), Ok(outer), Ok(inner)) = (w.hwnd(), w.outer_size(), w.inner_size()) else { return };
    let edge = border(w);
    let (wide, high) = (at.width + outer.width.saturating_sub(inner.width), at.height + outer.height.saturating_sub(inner.height));
    unsafe { SetWindowPos(h.0 as HWND, std::ptr::null_mut(), at.x - edge.0, at.y - edge.1, wide as i32, high as i32, SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER) };
}

#[cfg(not(windows))]
fn set(w: &WebviewWindow, at: Rect) {
    let _ = w.set_size(PhysicalSize::new(at.width, at.height));
    let edge = border(w);
    let _ = w.set_position(PhysicalPosition::new(at.x - edge.0, at.y - edge.1));
}

fn put(app: &AppHandle, w: &WebviewWindow) {
    app.state::<ClipboardWindow>().moves.fetch_add(1, Ordering::SeqCst);
    if let Some(at) = home(app, w) {
        let _ = w.set_size(PhysicalSize::new(at.width, at.height));
        let edge = border(w);
        let _ = w.set_position(PhysicalPosition::new(at.x - edge.0, at.y - edge.1));
    }
}

/// Go to where it belongs now, seen going there. Answers once it stands there.
fn travel(app: &AppHandle, w: &WebviewWindow, still: bool) {
    let state = app.state::<ClipboardWindow>();
    let mine = state.moves.fetch_add(1, Ordering::SeqCst) + 1;
    let (Some(to), Ok(at), Ok(size)) = (home(app, w), w.inner_position(), w.inner_size()) else { return };
    let from = Rect { x: at.x, y: at.y, width: size.width, height: size.height };
    if from == to {
        return;
    }
    let begun = Instant::now();
    loop {
        std::thread::sleep(if still { Duration::ZERO } else { STEP });
        if state.moves.load(Ordering::SeqCst) != mine {
            return;
        }
        let part = if still { 1.0 } else { begun.elapsed().as_secs_f64() / TRAVEL.as_secs_f64() };
        set(w, between(from, to, part));
        if part >= 1.0 {
            return;
        }
    }
}

/// The page is about to show something the window is too small for, or is done with it (`None`). `unseen`: kept out of
/// recordings while it lasts, so what is under the window can be picked, and is what gets recorded. `still`: at once.
/// It answers when the window has its size, so what is shown next is laid out in it.
#[tauri::command(async)]
pub fn clipboard_room(app: AppHandle, window: WebviewWindow, need: Option<Need>, unseen: bool, still: bool) {
    if window.label() != WIDGET {
        return;
    }
    keep_out(&window, unseen);
    // a Mac's picker is the system's own, and stands outside the window
    let need = need.filter(|n| cfg!(windows) || *n == Need::Area);
    if std::mem::replace(&mut *app.state::<ClipboardWindow>().need.lock().unwrap(), need) == need {
        return;
    }
    if window.is_visible().unwrap_or(false) {
        travel(&app, &window, still);
    }
}

/// the window has been still for a moment: keep where a person left it
fn keep(app: &AppHandle) {
    let Some(w) = app.get_webview_window(WIDGET) else { return };
    if app.state::<ClipboardWindow>().need.lock().unwrap().is_some() {
        return;
    }
    if !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(true) {
        return;
    }
    let (Some(m), Ok(at), Ok(size)) = (main_screen(app, &w), w.inner_position(), w.inner_size()) else { return };
    if size.width == 0 || size.height == 0 {
        return;
    }
    let now = place_of(Rect { x: at.x, y: at.y, width: size.width, height: size.height }, rect_of(&m), m.scale_factor());
    remember(app, now);
}

/// this is its place from here on, and after a restart
fn remember(app: &AppHandle, now: Place) {
    if app.state::<ClipboardWindow>().place.lock().unwrap().replace(now) == Some(now) {
        return;
    }
    if let (Some(f), Ok(bytes)) = (file(app), serde_json::to_vec(&now)) {
        if let Some(dir) = f.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(f, bytes);
    }
}

/// it moved or changed size
pub fn changed(app: &AppHandle) {
    if let Some(tx) = app.state::<ClipboardWindow>().wake.lock().unwrap().as_ref() {
        let _ = tx.send(());
    }
}

/// on the screen, and not on its way off it
fn here(app: &AppHandle) -> bool {
    crate::showing(app, WIDGET) && !app.state::<ClipboardWindow>().leaving.load(Ordering::SeqCst)
}

pub fn show(app: &AppHandle, show: bool) {
    if show && crate::revive::wanted(app, WIDGET) {
        return;
    }
    let Some(w) = app.get_webview_window(WIDGET) else { return };
    let was = here(app);
    if !show {
        if was && !slide(app, &w, false) {
            gone(app);
        }
        return;
    }
    if !was {
        #[cfg(windows)]
        dark(&w);
        if !slide(app, &w, true) {
            put(app, &w);
            app.state::<ClipboardWindow>().moves.fetch_add(1, Ordering::SeqCst);
            on_screen(app, &w, true);
        }
    }
    let _ = w.set_focus();
    crate::revive::shown(app, WIDGET);
}

pub fn toggle(app: &AppHandle) {
    show(app, !here(app));
}

/// off the screen now, with nothing to be seen going
pub fn gone(app: &AppHandle) {
    let state = app.state::<ClipboardWindow>();
    state.moves.fetch_add(1, Ordering::SeqCst);
    state.leaving.store(false, Ordering::SeqCst);
    state.faded.store(0, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(WIDGET) {
        on_screen(app, &w, false);
    }
}

/// On the screen, or off it. Hidden, this window is cloaked too: until it has been opened, Windows draws it all the
/// same, as an empty white sheet with no window there to press (2027-01-01, Josh: "an empty white rounded rectangle on
/// the screen, and can't be removed"). Without its shadow it doesn't, but the shadow is wanted. Both at once, on the
/// window's own thread: one that is showing is never left cloaked.
fn on_screen(app: &AppHandle, w: &WebviewWindow, on: bool) {
    let w = w.clone();
    let _ = app.run_on_main_thread(move || {
        let _ = if on { w.show() } else { w.hide() };
        #[cfg(windows)]
        {
            cloak(&w, !on);
            if !on {
                fade(&w, 0);
            }
        }
    });
}

#[cfg(not(windows))]
fn slide(_app: &AppHandle, _w: &WebviewWindow, _come: bool) -> bool {
    false
}

/// Come out from the right, or leave that way. Turned round on the way, it goes back from where it is. False where it
/// doesn't move: for one who has asked the system for less motion, and where no screen is known.
#[cfg(windows)]
fn slide(app: &AppHandle, w: &WebviewWindow, come: bool) -> bool {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::Graphics::Dwm::DwmFlush;
    use windows_sys::Win32::Graphics::Gdi::{RedrawWindow, RDW_ALLCHILDREN, RDW_ERASE, RDW_INVALIDATE};
    use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER};
    let (true, Ok(hwnd), Some(stands)) = (motion(), w.hwnd(), home(app, w)) else { return false };
    let state = app.state::<ClipboardWindow>();
    let seen = w.is_visible().unwrap_or(false);
    let at = match (w.inner_position(), w.inner_size()) {
        (Ok(p), Ok(s)) if seen => Rect { x: p.x, y: p.y, width: s.width, height: s.height },
        _ => stands,
    };
    let whole = |m: &Monitor| Rect { x: m.position().x, y: m.position().y, width: m.size().width, height: m.size().height };
    let screens: Vec<Rect> = app.available_monitors().unwrap_or_default().iter().map(whole).collect();
    let middle = |r: Rect| (r.x + r.width as i32 / 2, r.y + r.height as i32 / 2);
    // going back, it is on the way out of where it stands; leaving, out of where it is now
    let from = if come { stands } else { at };
    let (mx, my) = middle(from);
    let Some(m) = app.monitor_from_point(mx as f64, my as f64).ok().flatten().or_else(|| main_screen(app, w)) else { return false };
    let (out, fades) = way_out(from, whole(&m), &screens, m.scale_factor());

    if come && !seen {
        put(app, w);
        let _ = w.set_position(PhysicalPosition::new(out - border(w).0, stands.y - border(w).1));
        state.faded.store(if fades { 255 } else { 0 }, Ordering::SeqCst);
        fade(w, state.faded.load(Ordering::SeqCst));
        on_screen(app, w, true);
    }
    state.leaving.store(!come, Ordering::SeqCst);
    let mine = state.moves.fetch_add(1, Ordering::SeqCst) + 1;
    let (x0, x1) = (if come && !seen { out } else { at.x }, if come { stands.x } else { out });
    let (f0, f1) = (state.faded.load(Ordering::SeqCst) as f64, if come || !fades { 0.0 } else { 255.0 });
    let (edge, hwnd, app, w) = (border(w), hwnd.0 as isize, app.clone(), w.clone());
    // off the window's own thread, which has to draw it meanwhile
    std::thread::spawn(move || {
        let state = app.state::<ClipboardWindow>();
        let (begun, time) = (Instant::now(), if come { COME } else { LEAVE });
        loop {
            let part = (begun.elapsed().as_secs_f64() / time.as_secs_f64()).min(1.0);
            let t = 1.0 - (1.0 - part).powi(3);
            if state.moves.load(Ordering::SeqCst) != mine {
                return;
            }
            let x = x0 + ((x1 - x0) as f64 * t).round() as i32;
            unsafe { SetWindowPos(hwnd as HWND, std::ptr::null_mut(), x - edge.0, at.y - edge.1, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER) };
            if f0 != f1 {
                let faded = (f0 + (f1 - f0) * t).round() as u8;
                state.faded.store(faded, Ordering::SeqCst);
                fade(&w, faded);
            }
            if part >= 1.0 {
                break;
            }
            // the screen's next frame
            unsafe { DwmFlush() };
        }
        if come {
            // where no graphics card draws it, what was still past the edge as the page last drew can be left as it was:
            // drawn once more as it arrives, and again when the glass has settled, since the first can come too soon
            for after in [Duration::ZERO, SETTLED] {
                std::thread::sleep(after);
                if state.moves.load(Ordering::SeqCst) != mine {
                    return;
                }
                unsafe { RedrawWindow(hwnd as HWND, std::ptr::null(), std::ptr::null_mut(), RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN) };
            }
        } else {
            gone(&app);
        }
    });
    true
}

/// the system's own "show animations"
#[cfg(windows)]
fn motion() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION};
    let mut on = 1i32;
    unsafe { SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, (&mut on as *mut i32).cast(), 0) };
    on != 0
}

/// How much of the window is gone, glass and all. At 0 it is an ordinary window again: one made to fade draws its glass
/// without the blur.
#[cfg(windows)]
fn fade(w: &WebviewWindow, faded: u8) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED};
    let Ok(h) = w.hwnd() else { return };
    let (h, layered) = (h.0 as HWND, WS_EX_LAYERED as isize);
    unsafe {
        let style = GetWindowLongPtrW(h, GWL_EXSTYLE);
        if faded > 0 {
            if style & layered == 0 {
                SetWindowLongPtrW(h, GWL_EXSTYLE, style | layered);
            }
            SetLayeredWindowAttributes(h, 0, 255 - faded, LWA_ALPHA);
        } else if style & layered != 0 {
            SetWindowLongPtrW(h, GWL_EXSTYLE, style & !layered);
        }
    }
}

pub fn glass(app: &AppHandle) -> bool {
    app.state::<ClipboardWindow>().glass.load(Ordering::SeqCst)
}

/// `tab`: the one it opens on. `dock`: back down the right side, as wide as it first was
#[tauri::command]
pub fn clipboard_window(app: AppHandle, show: bool, tab: Option<String>, dock: Option<bool>) {
    if let Some(t) = tab {
        let _ = app.emit_to(WIDGET, "clipboard-tab", t);
    }
    if dock == Some(true) {
        remember(&app, Place::Docked(WIDTH));
        if let Some(w) = app.get_webview_window(WIDGET) {
            put(&app, &w);
        }
    }
    self::show(&app, show);
}

/// What goes with the clipboard when it is closed for good, as the question to ask first; nothing else of Foundation's
/// open, nothing to ask.
fn asks(window: bool, server: bool) -> Option<&'static str> {
    match (window, server) {
        (true, true) => Some("Quit, and stop its server?"),
        (true, false) => Some("Quit Foundation too?"),
        (false, true) => Some("Stop its server too?"),
        (false, false) => None,
    }
}

/// The window's close: Foundation leaves the tray and ends, as by the tray's Quit (putting the window away is
/// `clipboard_window`). Answers with a question where more than the clipboard would go, until the person is `sure`.
/// A recording is never ended by it.
#[tauri::command(async)]
pub fn clipboard_quit(app: AppHandle, window: WebviewWindow, sure: bool) -> Option<&'static str> {
    if window.label() != WIDGET {
        return None;
    }
    if crate::capture::recording(&app) {
        let _ = app.emit_to(WIDGET, "capture-error", "A recording is running. Stop it first: then it is kept, and this closes.");
        return None;
    }
    let question = asks(crate::window_open(&app), crate::local_server::running(&app));
    if question.is_none() || sure {
        app.exit(0);
        return None;
    }
    question
}

/// once the window is made, still hidden
pub fn setup(app: &AppHandle, w: &WebviewWindow) {
    let state = app.state::<ClipboardWindow>();
    *state.place.lock().unwrap() = file(app).and_then(|f| fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok());
    state.glass.store(glaze(w), Ordering::SeqCst);
    #[cfg(windows)]
    cloak(w, true);
    let app = app.clone();
    *state.wake.lock().unwrap() = Some(settle(move || keep(&app)));
}

// ---------------------------------------------------------------- glass

#[cfg(target_os = "macos")]
const CORNER: f64 = 12.0;

/// Put the system's dark glass behind the page. True only where it took.
#[cfg(target_os = "macos")]
fn glaze(w: &WebviewWindow) -> bool {
    use objc2::{msg_send, runtime::AnyObject};
    use objc2_app_kit::{NSAppearance, NSAppearanceCustomization, NSAppearanceNameVibrantDark, NSVisualEffectView, NSWindow};
    use tauri::window::{Effect, EffectState, EffectsBuilder};
    if w.set_effects(EffectsBuilder::new().effect(Effect::UnderWindowBackground).state(EffectState::Active).build()).is_err() {
        return false;
    }
    let Ok(ns) = w.ns_window() else { return false };
    // Safety: the window is Tauri's own and lives as long as the app; `setup` runs on the main thread.
    let window = unsafe { &*(ns as *const NSWindow) };
    let Some(content) = window.contentView() else { return false };
    let mut took = false;
    for view in content.subviews().iter() {
        if let Some(effect) = view.downcast_ref::<NSVisualEffectView>() {
            // of the system's dark materials this is the darkest: over one backdrop it drew 87 of 255 where the HUD's
            // drew 145. The material follows the system's light or dark, and the clipboard is a dark room in both
            effect.setAppearance(NSAppearance::appearanceNamed(unsafe { NSAppearanceNameVibrantDark }).as_deref());
            took = true;
        }
    }
    // the corners every other window here has; the shadow follows what is drawn
    content.setWantsLayer(true);
    unsafe {
        let layer: *mut AnyObject = msg_send![&content, layer];
        let _: () = msg_send![layer, setCornerRadius: CORNER];
        let _: () = msg_send![layer, setMasksToBounds: true];
    }
    window.invalidateShadow();
    took
}

/// Windows 11 (22H2 on) draws acrylic behind a window that asks. Older ones refuse the question, and the page stays
/// solid: their other acrylic drags behind the pointer as a window is moved.
#[cfg(windows)]
fn glaze(w: &WebviewWindow) -> bool {
    use windows_sys::Win32::Graphics::Dwm::{DWMSBT_TRANSIENTWINDOW, DWMWA_SYSTEMBACKDROP_TYPE, DWMWA_TRANSITIONS_FORCEDISABLED};
    // it has its own way in and out (`slide`), and a grab of the screen can't wait for the system's
    dwm(w, DWMWA_TRANSITIONS_FORCEDISABLED as u32, 1);
    dark(w) && dwm(w, DWMWA_SYSTEMBACKDROP_TYPE as u32, DWMSBT_TRANSIENTWINDOW as u32)
}

/// Dark glass: light acrylic is near white, and the clipboard's words are white. Asked for each time it opens, because
/// at any change of Windows' settings the toolkit gives every window the system's own light or dark again.
#[cfg(windows)]
fn dark(w: &WebviewWindow) -> bool {
    dwm(w, windows_sys::Win32::Graphics::Dwm::DWMWA_USE_IMMERSIVE_DARK_MODE as u32, 1)
}

/// kept off the screen whatever Windows makes of it
#[cfg(windows)]
fn cloak(w: &WebviewWindow, on: bool) {
    dwm(w, windows_sys::Win32::Graphics::Dwm::DWMWA_CLOAK as u32, on as u32);
}

#[cfg(windows)]
fn dwm(w: &WebviewWindow, what: u32, value: u32) -> bool {
    use windows_sys::Win32::{Foundation::HWND, Graphics::Dwm::DwmSetWindowAttribute};
    let Ok(hwnd) = w.hwnd() else { return false };
    unsafe { DwmSetWindowAttribute(hwnd.0 as HWND, what, (&value as *const u32).cast(), 4) == 0 }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn glaze(_w: &WebviewWindow) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAIN: Rect = Rect { x: 0, y: 50, width: 3000, height: 1850 };

    #[test]
    fn pulled_wider_it_stays_docked_at_that_width() {
        let first = stand(Place::Docked(WIDTH), MAIN, 2.0, &[MAIN]);
        assert_eq!(first, Rect { x: 2120, y: 50, width: 880, height: 1850 });
        let wider = Rect { x: 1800, width: 1200, ..first };
        assert_eq!(place_of(wider, MAIN, 2.0), Place::Docked(600.0));
        // on a smaller screen it is as tall as that one, and never wider than it
        let small = Rect { x: 0, y: 0, width: 500, height: 700 };
        assert_eq!(stand(Place::Docked(600.0), small, 1.0, &[small]), small);
    }

    #[test]
    fn moved_or_made_shorter_it_comes_back_where_it_was_left() {
        for at in [Rect { x: 400, y: 200, width: 900, height: 1000 }, Rect { x: 2120, y: 50, width: 880, height: 900 }] {
            assert_eq!(place_of(at, MAIN, 2.0), Place::Free(at));
            assert_eq!(stand(Place::Free(at), MAIN, 2.0, &[MAIN]), at);
        }
    }

    #[test]
    fn a_place_on_a_screen_that_is_gone_is_docked_again() {
        let away = Rect { x: 9000, y: 100, width: 900, height: 1000 };
        assert_eq!(stand(Place::Free(away), MAIN, 2.0, &[MAIN]), Rect { x: 2120, y: 50, width: 880, height: 1850 });
    }

    #[test]
    fn a_picker_gets_its_room_from_the_edge_the_window_stands_at() {
        let docked = stand(Place::Docked(WIDTH), MAIN, 2.0, &[MAIN]);
        // docked right, it grows to the left and keeps its height
        assert_eq!(roomy(docked, Need::Picker, MAIN, 2.0, &[MAIN]), Rect { x: 1280, y: 50, width: 1720, height: 1850 });
        // a small one at the top left grows right and down
        let small = Rect { x: 20, y: 60, width: 640, height: 840 };
        assert_eq!(roomy(small, Need::Picker, MAIN, 2.0, &[MAIN]), Rect { x: 20, y: 60, width: 1720, height: 1520 });
        // one that is large enough stays as it is, and none is larger than its screen
        let large = Rect { x: 300, y: 100, width: 2000, height: 1700 };
        assert_eq!(roomy(large, Need::Picker, MAIN, 2.0, &[MAIN]), large);
        let tight = Rect { x: 0, y: 0, width: 800, height: 600 };
        assert_eq!(roomy(Rect { x: 360, y: 0, width: 440, height: 600 }, Need::Picker, tight, 1.0, &[tight]), tight);
    }

    #[test]
    fn an_area_gets_the_screen_the_window_is_on() {
        let second = Rect { x: 3000, y: 0, width: 1920, height: 1040 };
        assert_eq!(roomy(Rect { x: 3200, y: 100, width: 500, height: 700 }, Need::Area, MAIN, 2.0, &[MAIN, second]), second);
        assert_eq!(roomy(Rect { x: 2120, y: 50, width: 880, height: 1850 }, Need::Area, MAIN, 2.0, &[MAIN, second]), MAIN);
    }

    #[test]
    fn it_travels_with_a_shared_edge_held() {
        let docked = stand(Place::Docked(WIDTH), MAIN, 2.0, &[MAIN]);
        let to = roomy(docked, Need::Picker, MAIN, 2.0, &[MAIN]);
        for part in [0.1, 0.35, 0.8, 1.0] {
            let at = between(docked, to, part);
            assert_eq!((at.x + at.width as i32, at.y, at.height), (3000, 50, 1850));
        }
        assert_eq!(between(docked, to, 1.7), to);
    }

    #[test]
    fn put_away_it_goes_to_the_right_and_off_the_edge_only_where_nothing_else_is() {
        // the whole screen, taskbar and all, is a little more than where a window may stand
        let screen = Rect { x: 0, y: 0, width: 3000, height: 1900 };
        let docked = stand(Place::Docked(WIDTH), MAIN, 2.0, &[MAIN]);
        assert_eq!(way_out(docked, screen, &[screen], 2.0), (3000, false));
        // near the edge is near enough; the middle of the screen is not
        assert_eq!(way_out(Rect { x: 1700, width: 900, ..docked }, screen, &[screen], 2.0), (3000, false));
        assert_eq!(way_out(Rect { x: 300, width: 900, ..docked }, screen, &[screen], 2.0), (444, true));
        // another screen at that edge would show it passing; one above it or on the left would not
        let right = Rect { x: 3000, y: 200, width: 1920, height: 1080 };
        assert_eq!(way_out(docked, screen, &[screen, right], 2.0), (2264, true));
        for other in [Rect { y: -1080, ..right }, Rect { x: -1920, ..right }] {
            assert_eq!(way_out(docked, screen, &[screen, other], 2.0), (3000, false));
        }
    }

    #[test]
    fn closing_it_asks_only_when_more_than_the_clipboard_would_go() {
        assert_eq!(asks(false, false), None);
        for (window, server) in [(true, false), (false, true), (true, true)] {
            assert!(asks(window, server).is_some());
        }
    }

    #[test]
    fn what_is_kept_reads_back() {
        for p in [Place::Docked(512.0), Place::Free(MAIN)] {
            assert_eq!(serde_json::from_slice::<Place>(&serde_json::to_vec(&p).unwrap()).unwrap(), p);
        }
    }
}
