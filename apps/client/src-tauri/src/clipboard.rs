//! The clipboard's own window (docs/capture.md): where it stands, how large, and what it is made of.
//!
//! It opens down the right side of the main screen, as tall as the work area (2026-12-23, Josh: "span the height of
//! the right side"). Pulled wider it stays docked there at that width; made shorter or carried off, it comes back
//! where it was left. A double press on its bar docks it again.
//!
//! Its ground is the system's own dark glass where the system has one (macOS's vibrancy, Windows 11's acrylic): the
//! page is told so (`ShellInfo::glass`) and only then lets the desktop through. Everywhere else the page keeps its
//! solid ground, so its words never stand on a bare desktop.

use crate::capture::{kept_in, WIDGET};
use crate::window_size::{fit, rect_of, settle, Rect};
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

/// docked: this wide, until a person pulls it
pub const WIDTH: f64 = 440.0;
pub const HEIGHT: f64 = 720.0;
/// no narrower or shorter than its bar and one clip
pub const MIN: (f64, f64) = (320.0, 420.0);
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

#[derive(Default)]
pub struct ClipboardWindow {
    place: Mutex<Option<Place>>,
    wake: Mutex<Option<Sender<()>>>,
    glass: AtomicBool,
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

fn put(app: &AppHandle, w: &WebviewWindow) {
    let Some(m) = main_screen(app, w) else { return };
    let place = app.state::<ClipboardWindow>().place.lock().unwrap().unwrap_or(Place::Docked(WIDTH));
    let screens: Vec<Rect> = app.available_monitors().unwrap_or_default().iter().map(rect_of).collect();
    let at = stand(place, rect_of(&m), m.scale_factor(), &screens);
    let _ = w.set_size(PhysicalSize::new(at.width, at.height));
    let edge = border(w);
    let _ = w.set_position(PhysicalPosition::new(at.x - edge.0, at.y - edge.1));
}

/// the window has been still for a moment: keep where a person left it
fn keep(app: &AppHandle) {
    let Some(w) = app.get_webview_window(WIDGET) else { return };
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

pub fn show(app: &AppHandle, show: bool) {
    let Some(w) = app.get_webview_window(WIDGET) else { return };
    if !show {
        let _ = w.hide();
        return;
    }
    if !w.is_visible().unwrap_or(false) {
        put(app, &w);
    }
    let _ = w.show();
    let _ = w.set_focus();
}

pub fn toggle(app: &AppHandle) {
    let visible = app.get_webview_window(WIDGET).and_then(|w| w.is_visible().ok()).unwrap_or(false);
    show(app, !visible);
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

/// once the window is made, still hidden
pub fn setup(app: &AppHandle, w: &WebviewWindow) {
    let state = app.state::<ClipboardWindow>();
    *state.place.lock().unwrap() = file(app).and_then(|f| fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok());
    state.glass.store(glaze(w), Ordering::SeqCst);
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
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMSBT_TRANSIENTWINDOW, DWMWA_SYSTEMBACKDROP_TYPE, DWMWA_USE_IMMERSIVE_DARK_MODE};
    let Ok(hwnd) = w.hwnd() else { return false };
    let set = |what: u32, value: u32| unsafe { DwmSetWindowAttribute(hwnd.0 as HWND, what, &value as *const u32 as *const std::ffi::c_void, 4) == 0 };
    // dark first: light acrylic is near white, and the clipboard's words are white
    set(DWMWA_USE_IMMERSIVE_DARK_MODE as u32, 1) && set(DWMWA_SYSTEMBACKDROP_TYPE as u32, DWMSBT_TRANSIENTWINDOW as u32)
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
    fn what_is_kept_reads_back() {
        for p in [Place::Docked(512.0), Place::Free(MAIN)] {
            assert_eq!(serde_json::from_slice::<Place>(&serde_json::to_vec(&p).unwrap()).unwrap(), p);
        }
    }
}
