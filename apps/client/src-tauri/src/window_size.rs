//! The window's size and place: large on the first start, where it was left after that.
//!
//! Josh (2026-12-20): "Foundation should start larger on the screen or remember its last size, it's
//! much better wider and taller on the screen considering its design."
//!
//! The first start fills nine tenths of the primary screen's work area, centred.
//! After that the window comes back at the size and place it was last left, maximized if it was
//! (the size it restores to kept too). A saved place on no connected screen (a monitor unplugged,
//! the arrangement changed) is let go and the first-start rule used instead.
//!
//! Kept in `window.json` in the app's local data folder, in physical pixels, a moment after the
//! window stops moving or resizing, when it is closed to the tray, and when Foundation quits.
//! A missing or unreadable file is a first start.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

/// How much of the screen's work area a first start fills, each way.
const FIRST_FILL: f64 = 0.9;
/// The window's least size, in logical pixels (the builder's `min_inner_size`).
pub const MIN: (f64, f64) = (960.0, 600.0);
/// How long the window must be still before its place is written.
const QUIET: Duration = Duration::from_millis(400);
/// A saved place counts as on a screen when this much of the window's top bar, where it is
/// dragged from, lies in some screen's work area: so it can always be taken hold of and moved.
const BAR: i64 = 44;
const BAR_HELD: i64 = 120;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Saved {
    /// The window's size and place when not maximized: what a restore returns to.
    #[serde(flatten)]
    normal: Rect,
    maximized: bool,
}

#[derive(Default)]
pub struct WindowSize {
    /// The last size and place written (or placed), so a maximized window keeps the one it restores to.
    last: Mutex<Option<Saved>>,
    wake: Mutex<Option<Sender<()>>>,
}

fn file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join("window.json"))
}

fn read(app: &AppHandle) -> Option<Saved> {
    serde_json::from_slice(&fs::read(file(app)?).ok()?).ok()
}

fn write(app: &AppHandle, saved: &Saved) {
    let Some(f) = file(app) else { return };
    if let Some(dir) = f.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(bytes) = serde_json::to_vec(saved) {
        let _ = fs::write(f, bytes);
    }
}

pub fn rect_of(m: &Monitor) -> Rect {
    let a = m.work_area();
    Rect { x: a.position.x, y: a.position.y, width: a.size.width, height: a.size.height }
}

/// The first start's size and place on a screen's work area: `FIRST_FILL` of it, centred, never
/// under `min` (physical pixels) and never over the work area.
pub fn first_start(area: Rect, min: (u32, u32)) -> Rect {
    let fill = |side: u32, least: u32| ((side as f64 * FIRST_FILL).round() as u32).max(least).min(side);
    let (width, height) = (fill(area.width, min.0), fill(area.height, min.1));
    Rect {
        x: area.x + ((area.width - width) / 2) as i32,
        y: area.y + ((area.height - height) / 2) as i32,
        width,
        height,
    }
}

/// A saved window on the screen that holds its top bar, its top left corner on that screen's work
/// area and no larger than it (a screen whose resolution has since come down); `None` when no
/// screen holds the bar.
pub fn fit(window: Rect, screens: &[Rect]) -> Option<Rect> {
    let (left, top) = (window.x as i64, window.y as i64);
    let right = left + window.width as i64;
    let screen = screens.iter().find(|s| {
        let (sl, st) = (s.x as i64, s.y as i64);
        let (sr, sb) = (sl + s.width as i64, st + s.height as i64);
        let across = right.min(sr) - left.max(sl);
        let down = (top + BAR).min(sb) - top.max(st);
        across >= BAR_HELD && down >= BAR / 2
    })?;
    let mut fitted = window;
    fitted.width = fitted.width.min(screen.width);
    fitted.height = fitted.height.min(screen.height);
    // an overhang past the right or bottom edge is kept; past the left or top it is brought in
    fitted.x = if window.width > screen.width { screen.x } else { window.x.max(screen.x) };
    fitted.y = if window.height > screen.height { screen.y } else { window.y.max(screen.y) };
    Some(fitted)
}

/// Where and how large the main window opens, for its builder: tao creates the window there and
/// maximizes it after, so a restore returns to this size and place (placing a window after it is
/// built, Windows kept the builder's place as the one a restore returned to).
#[derive(Clone, Copy)]
pub struct Opening {
    rect: Rect,
    scale: f64,
    pub maximized: bool,
}

impl Opening {
    pub fn position(&self) -> (f64, f64) {
        (self.rect.x as f64 / self.scale, self.rect.y as f64 / self.scale)
    }
    pub fn size(&self) -> (f64, f64) {
        (self.rect.width as f64 / self.scale, self.rect.height as f64 / self.scale)
    }
}

/// The saved size and place if it is still on a connected screen, else the first start's on the
/// primary screen; `None` when no screen is known.
pub fn opening(app: &AppHandle) -> Option<Opening> {
    let screens: Vec<Monitor> = app.available_monitors().unwrap_or_default();
    let areas: Vec<Rect> = screens.iter().map(rect_of).collect();
    let scale_at = |r: Rect| {
        let on = |a: &Rect| a.x <= r.x && r.x < a.x + a.width as i32 && a.y <= r.y && r.y < a.y + a.height as i32;
        areas.iter().position(on).map(|i| screens[i].scale_factor())
    };
    let saved = read(app).filter(|s| s.normal.width > 0 && s.normal.height > 0).and_then(|s| {
        let rect = fit(s.normal, &areas)?;
        Some(Opening { rect, scale: scale_at(rect)?, maximized: s.maximized })
    });
    saved.or_else(|| {
        let screen = app.primary_monitor().ok().flatten()?;
        let scale = screen.scale_factor();
        let min = ((MIN.0 * scale).round() as u32, (MIN.1 * scale).round() as u32);
        Some(Opening { rect: first_start(rect_of(&screen), min), scale, maximized: false })
    })
}

/// The window is built from `opening`. Where screens of different scales meet, tao can read a
/// position on the wrong one: a window that is not where it should be is moved there.
pub fn opened(app: &AppHandle, win: &WebviewWindow, opening: Opening) {
    let r = opening.rect;
    if !opening.maximized {
        if win.outer_position().ok() != Some(PhysicalPosition::new(r.x, r.y)) {
            let _ = win.set_position(PhysicalPosition::new(r.x, r.y));
        }
        if win.inner_size().ok() != Some(PhysicalSize::new(r.width, r.height)) {
            let _ = win.set_size(PhysicalSize::new(r.width, r.height));
        }
    }
    *app.state::<WindowSize>().last.lock().unwrap() = Some(Saved { normal: r, maximized: opening.maximized });
}

/// Writes the main window's size and place now, as it stands. A minimized window is left as last
/// written; a maximized one keeps the size and place it restores to.
pub fn save(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    if win.is_minimized().unwrap_or(true) {
        return;
    }
    // read the window before taking the lock: a getter off the main thread waits on it
    let normal = if win.is_maximized().unwrap_or(false) {
        None
    } else {
        let (Ok(at), Ok(size)) = (win.outer_position(), win.inner_size()) else { return };
        if size.width == 0 || size.height == 0 {
            return;
        }
        Some(Rect { x: at.x, y: at.y, width: size.width, height: size.height })
    };
    let state = app.state::<WindowSize>();
    let mut last = state.last.lock().unwrap();
    let next = match (normal, *last) {
        (Some(normal), _) => Saved { normal, maximized: false },
        (None, Some(prev)) => Saved { maximized: true, ..prev },
        (None, None) => return,
    };
    if *last != Some(next) {
        write(app, &next);
        *last = Some(next);
    }
}

/// A thread that runs `save` once what wakes it has been still for `QUIET` (the window is read then,
/// when moves, sizes and maximizing have settled).
pub fn settle(save: impl Fn() + Send + 'static) -> Sender<()> {
    let (tx, rx) = channel::<()>();
    std::thread::spawn(move || {
        while rx.recv().is_ok() {
            while rx.recv_timeout(QUIET).is_ok() {}
            save();
        }
    });
    tx
}

/// Starts the main window's writer: `changed` wakes it.
pub fn watch(app: AppHandle) {
    let writer = app.clone();
    *app.state::<WindowSize>().wake.lock().unwrap() = Some(settle(move || save(&writer)));
}

/// The main window moved or changed size.
pub fn changed(app: &AppHandle) {
    if let Some(tx) = app.state::<WindowSize>().wake.lock().unwrap().as_ref() {
        let _ = tx.send(());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LAPTOP: Rect = Rect { x: 0, y: 0, width: 1920, height: 1032 };

    #[test]
    fn a_first_start_fills_nine_tenths_centred() {
        let r = first_start(LAPTOP, (960, 600));
        assert_eq!(r, Rect { x: 96, y: 51, width: 1728, height: 929 });
    }

    #[test]
    fn a_first_start_on_a_second_screen_is_centred_on_it() {
        let left = Rect { x: -2560, y: 0, width: 2560, height: 1400 };
        let r = first_start(left, (960, 600));
        assert_eq!(r, Rect { x: -2432, y: 70, width: 2304, height: 1260 });
    }

    #[test]
    fn a_small_screen_keeps_the_least_size_but_never_more_than_the_screen() {
        let small = Rect { x: 0, y: 0, width: 1000, height: 600 };
        assert_eq!(first_start(small, (960, 600)), Rect { x: 20, y: 0, width: 960, height: 600 });
        let tiny = Rect { x: 0, y: 0, width: 800, height: 500 };
        assert_eq!(first_start(tiny, (960, 600)), tiny);
    }

    #[test]
    fn a_window_on_a_screen_is_kept() {
        assert!(fit(Rect { x: 100, y: 100, width: 1440, height: 900 }, &[LAPTOP]).is_some());
        // hanging off the right edge, but its bar still in reach
        assert!(fit(Rect { x: 1700, y: 300, width: 1440, height: 900 }, &[LAPTOP]).is_some());
    }

    #[test]
    fn a_window_on_an_unplugged_screen_is_let_go() {
        let was_on_the_left = Rect { x: -2400, y: 80, width: 2200, height: 1200 };
        assert!(fit(was_on_the_left, &[LAPTOP]).is_none());
        let second = Rect { x: -2560, y: 0, width: 2560, height: 1400 };
        assert!(fit(was_on_the_left, &[LAPTOP, second]).is_some());
    }

    #[test]
    fn a_window_whose_bar_is_out_of_reach_is_let_go() {
        // only a sliver at the right edge
        assert!(fit(Rect { x: 1850, y: 300, width: 1440, height: 900 }, &[LAPTOP]).is_none());
        // its bar above the top of the screen
        assert!(fit(Rect { x: 100, y: -600, width: 1440, height: 900 }, &[LAPTOP]).is_none());
        // its bar below the bottom
        assert!(fit(Rect { x: 100, y: 1020, width: 1440, height: 900 }, &[LAPTOP]).is_none());
    }

    #[test]
    fn a_window_larger_than_its_screen_is_brought_down_to_it() {
        let tall = Rect { x: 300, y: 200, width: 1800, height: 131_055 };
        assert_eq!(fit(tall, &[LAPTOP]), Some(Rect { x: 300, y: 0, width: 1800, height: 1032 }));
        let wide = Rect { x: 40, y: 100, width: 2560, height: 900 };
        assert_eq!(fit(wide, &[LAPTOP]), Some(Rect { x: 0, y: 100, width: 1920, height: 900 }));
        let kept = Rect { x: 100, y: 100, width: 1440, height: 900 };
        assert_eq!(fit(kept, &[LAPTOP]), Some(kept));
    }

    #[test]
    fn an_overhang_past_the_left_or_top_is_brought_in_and_past_the_right_kept() {
        let left = Rect { x: -300, y: 200, width: 1440, height: 900 };
        assert_eq!(fit(left, &[LAPTOP]), Some(Rect { x: 0, ..left }));
        let right = Rect { x: 1700, y: 300, width: 1440, height: 900 };
        assert_eq!(fit(right, &[LAPTOP]), Some(right));
    }

    #[test]
    fn no_screens_known_is_no_screen() {
        assert!(fit(Rect { x: 0, y: 0, width: 1440, height: 900 }, &[]).is_none());
    }
}
