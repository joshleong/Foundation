//! Control in the clipboard (docs/control.md): a person says what they want done on this computer, and it is planned and
//! done where they can see it. The engine is this repository's own crate, `crates/foundation-control`; this is who may
//! press what, and where its words come up.
//!
//! Only the clipboard's own window may start it. The main window shows other people's grids, chat and pages.
//! What it says and asks comes up at the screen's bottom left, over the taskbar, in a window that never takes the keyboard.

use crate::capture::{kept_in, recording, small, unseen, WIDGET};
use foundation_control::{Ask, Keeper, Run, State, Who};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

/// the window its words come up in
pub const NOTE: &str = "control";
pub const NOTE_W: f64 = 380.0; // control.css says the same

#[derive(Default)]
pub struct Control {
    keeper: OnceLock<Arc<Keeper>>,
    /// its section is on screen in the clipboard: what it says is read there
    watched: AtomicBool,
}

/// who can plan here; nobody where this system can't be worked, and then it isn't offered
pub fn minds() -> Vec<Who> {
    if foundation_control::SUPPORTED { Keeper::minds() } else { Vec::new() }
}

fn keeper(app: &AppHandle) -> Result<Arc<Keeper>, String> {
    let state = app.state::<Control>();
    if let Some(k) = state.keeper.get() {
        return Ok(k.clone());
    }
    let (dir, to) = (kept_in(app)?.join("control"), app.clone());
    Ok(state.keeper.get_or_init(|| Keeper::new(dir, move |run| tell(&to, run))).clone())
}

pub fn note_window(app: &AppHandle) -> tauri::Result<()> {
    let w = small(app, NOTE, "control.html")
        .title("Control")
        .inner_size(NOTE_W, 120.0)
        .resizable(false)
        .transparent(true)
        .shadow(false)
        // it comes up while a person is typing somewhere else
        .focused(false)
        .focusable(false)
        .build()?;
    crate::revive::watch(app, &w);
    Ok(())
}

fn tell(app: &AppHandle, run: &Run) {
    // it looks at the screen: the clipboard lying over a window isn't part of what it sees
    if let Some(w) = app.get_webview_window(WIDGET).filter(|_| !recording(app)) {
        unseen(&w, run.head.state == State::Running);
    }
    for w in [WIDGET, NOTE] {
        let _ = app.emit_to(w, "control", run);
    }
}

fn only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == WIDGET { Ok(()) } else { Err("Control is started from the clipboard's own window.".into()) }
}

/// A person's press. `ask.share`: they were told what is seen goes to the model's maker, and pressed anyway.
#[tauri::command(async)]
pub fn control_start(app: AppHandle, window: WebviewWindow, ask: Ask) -> Result<Run, String> {
    only(&window)?;
    keeper(&app)?.start(ask)
}

#[tauri::command(async)]
pub fn control_stop(app: AppHandle) {
    let _ = keeper(&app).map(|k| k.stop());
}

/// The person's yes or no to the step it is asking about. Answers whether that was still being asked.
#[tauri::command(async)]
pub fn control_answer(app: AppHandle, window: WebviewWindow, id: String, n: u32, yes: bool) -> bool {
    [WIDGET, NOTE].contains(&window.label()) && keeper(&app).is_ok_and(|k| k.answer(&id, n, yes))
}

/// what it has done here, newest first
#[tauri::command(async)]
pub fn control_runs(app: AppHandle) -> Vec<Run> {
    keeper(&app).map(|k| k.runs()).unwrap_or_default()
}

/// A person's second press: the history goes, but for the run that is going on.
#[tauri::command(async)]
pub fn control_clear(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    only(&window)?;
    keeper(&app)?.clear()
}

/// The clipboard says whether its Control section is unfolded.
#[tauri::command]
pub fn control_watch(app: AppHandle, on: bool) {
    app.state::<Control>().watched.store(on, Ordering::SeqCst);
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
pub fn control_note(app: AppHandle, window: WebviewWindow, height: f64, ratio: f64) -> bool {
    if window.label() != NOTE {
        return false;
    }
    let reading = app.state::<Control>().watched.load(Ordering::SeqCst)
        && app.get_webview_window(WIDGET).and_then(|w| w.is_visible().ok()).unwrap_or(false);
    if height <= 0.0 || reading {
        away(&window);
        return false;
    }
    let Some(m) = app.primary_monitor().ok().flatten() else { return false };
    let area = m.work_area();
    let at = note_at((area.position.x, area.position.y, area.size.width, area.size.height), ratio, height);
    // it looks at the screen: its own words are not part of it
    unseen(&window, true);
    up(&window, at)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn its_words_stand_at_the_bottom_left_of_the_work_area() {
        assert_eq!(note_at((0, 0, 6016, 3288), 2.0, 120.0), (0, 3048, 760, 240));
        // a taskbar down the left side, and a screen lower than the note
        assert_eq!(note_at((96, 0, 1824, 100), 1.0, 400.0), (96, 0, 380, 100));
    }
}
