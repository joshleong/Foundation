//! A window of Foundation's with nothing in it is put away and made again.
//!
//! The clipboard, the strip and the capture stage have no frame and no button on the taskbar: what closes them is drawn
//! by their own page. Without the page a person is left with an empty pane on top of everything and nothing to close it
//! by (found 2027-01-01, looking for the white sheet of `clipboard::on_screen`). The page goes in two ways:
//!
//! - WebView2's browser process ends, and every window's page with it, or one page's own process does. The app lives on
//!   and nothing brings them back by itself. WebView2 says so (`ProcessFailed`).
//! - the page is there with nothing drawn in it: its scripts didn't load, or it broke. Only the page can tell, so it is
//!   asked while its window is on the screen, and for a while after it is made.
//!
//! Only a plain word counts, from WebView2 or from the page. A page that is slow to answer is left alone: it may be
//! holding a recording. What happened is kept in `windows.log`, in the app's own data: which window and why, no more.
//!
//! Windows only, where it was seen and tried. Elsewhere every function here does nothing.

use crate::capture::{self, STAGE, WIDGET};
use crate::{clipboard, control};
use std::collections::HashMap;
use std::fs;
use std::sync::mpsc::channel;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, WebviewWindow};

/// how often a page is asked, and how many times running it must say "nothing" before it is believed
const ASK: Duration = Duration::from_secs(1);
const EMPTY: u32 = 3;
/// a page just made is asked for this many turns though its window is still hidden: it is put right before it is opened
const SETTLING: u32 = 20;
/// a window that goes on failing by itself is left away after this many in this long; a person's press tries again
const TRIES: (usize, Duration) = (3, Duration::from_secs(10 * 60));

const LOG: &str = "windows.log";

/// Nothing is drawn: it has loaded, and its root is empty or isn't there (the browser's own error page). A page that is
/// still loading, or hasn't begun, says false.
const NOTHING: &str = "location.href !== 'about:blank' && document.readyState === 'complete' && !document.getElementById('root')?.childElementCount";

#[derive(Clone, Copy, Debug, PartialEq)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Why {
    /// the browser under every window ended
    Browser,
    /// this page's process did
    Page,
    /// the page is there, and empty
    Empty,
}

#[derive(Default)]
struct Window {
    /// which making of it this is; 0 once its page is lost, until it is made again
    made: u64,
    /// it was on the screen, or a person asked for it since
    open: bool,
    /// the newest round of asking: an older one ends. 0 for a window that was never looked after
    round: u64,
    tries: Vec<Instant>,
}

#[derive(Default)]
pub struct Revive {
    windows: Mutex<HashMap<String, Window>>,
    /// one window is made at a time, so there is always another: with none left the app would end
    one: Mutex<()>,
}

/// run on what is known of a window. Nothing in `f` may ask a window anything: the answer comes from the thread that
/// may be waiting here
fn with<T>(app: &AppHandle, label: &str, f: impl FnOnce(&mut Window) -> T) -> T {
    f(app.state::<Revive>().windows.lock().unwrap().entry(label.to_string()).or_default())
}

/// whether it may be made once more by itself, counting this time
fn again(tries: &mut Vec<Instant>, now: Instant) -> bool {
    tries.retain(|t| now.duration_since(*t) < TRIES.1);
    let may = tries.len() < TRIES.0;
    if may {
        tries.push(now);
    }
    may
}

/// A window was made: from here on its page is looked after.
pub fn watch(app: &AppHandle, w: &WebviewWindow) {
    if !cfg!(windows) {
        return;
    }
    let made = with(app, w.label(), |s| {
        s.round += 1;
        s.made = s.round;
        s.made
    });
    #[cfg(windows)]
    listen(app, w, made);
    #[cfg(not(windows))]
    let _ = made;
    // the stage and Control's words are empty until there is something to show, and hidden while they are
    if w.label() == WIDGET {
        look(app, WIDGET, SETTLING);
    }
}

#[cfg(windows)]
fn listen(app: &AppHandle, w: &WebviewWindow, made: u64) {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::ProcessFailedEventHandler;
    use windows_core::Interface;
    let (app, label) = (app.clone(), w.label().to_string());
    let _ = w.with_webview(move |wv| {
        let heard = ProcessFailedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
            unsafe { args.ProcessFailedKind(&mut kind)? };
            // the others (the GPU's, a helper's, a page that is slow) WebView2 puts right itself
            let why = match kind {
                COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED => Why::Browser,
                COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED => Why::Page,
                _ => return Ok(()),
            };
            let (mut reason, mut code) = (COREWEBVIEW2_PROCESS_FAILED_REASON::default(), 0);
            if let Ok(more) = args.cast::<ICoreWebView2ProcessFailedEventArgs2>() {
                unsafe {
                    let _ = more.Reason(&mut reason);
                    let _ = more.ExitCode(&mut code);
                }
            }
            let (app, label) = (app.clone(), label.clone());
            // off this thread: it is the browser's own call, and making a window needs it back
            std::thread::spawn(move || lost(&app, &label, made, why, &format!("reason {}, exit code {code:#x}", reason.0)));
            Ok(())
        }));
        let mut token = 0;
        let asked = unsafe { wv.controller().CoreWebView2().and_then(|core| core.add_ProcessFailed(&heard, &mut token)) };
        if let Err(e) = asked {
            eprintln!("[windows] a lost page won't be noticed: {e}");
        }
    });
}

/// It was put on the screen: ask its page whether there is anything in it, for as long as it stays there.
pub fn shown(app: &AppHandle, label: &'static str) {
    look(app, label, 0);
}

fn look(app: &AppHandle, label: &'static str, least: u32) {
    if !cfg!(windows) {
        return;
    }
    let (made, round) = with(app, label, |s| {
        s.round += 1;
        (s.made, s.round)
    });
    let app = app.clone();
    std::thread::spawn(move || {
        let mut empty = 0;
        for turn in 0u32.. {
            std::thread::sleep(ASK);
            if with(&app, label, |s| (s.made, s.round)) != (made, round) {
                return;
            }
            let Some(w) = app.get_webview_window(label) else { return };
            if turn >= least && !w.is_visible().unwrap_or(false) {
                return;
            }
            match says(&w, NOTHING) {
                Some(true) => empty += 1,
                Some(false) => empty = 0,
                None => {}
            }
            if empty == EMPTY {
                return lost(&app, label, made, Why::Empty, "");
            }
        }
    });
}

/// whether the page says so; no answer is no word either way
fn says(w: &WebviewWindow, what: &str) -> Option<bool> {
    let (tx, rx) = channel();
    w.eval_with_callback(what, move |said| {
        let _ = tx.send(said == "true");
    })
    .ok()?;
    rx.recv_timeout(ASK).ok()
}

/// What is done about a page that is gone: whether its window is put away, and whether it is made again.
/// The stage is empty whenever nothing is captured or recorded, so an empty one is only put away. A recording is held by
/// the page it was started in and outlives what that page draws: the clipboard isn't made again over one.
fn cure(label: &str, why: Why, recording: bool) -> (bool, bool) {
    let hide = label != "main" && label != "chatform";
    (hide, why != Why::Empty || (label == WIDGET && !recording))
}

fn lost(app: &AppHandle, label: &str, made: u64, why: Why, detail: &str) {
    let open = crate::showing(app, label);
    let (hide, make) = cure(label, why, capture::recording(app));
    // the same page can be lost twice over, its own process and then the browser's: once is enough
    let ours = with(app, label, |s| {
        let ours = s.made == made;
        if ours && make {
            (s.made, s.open) = (0, open);
        }
        ours
    });
    if !ours {
        return;
    }
    note(app, &format!("{label}: {why:?}{}{detail}, {}", if detail.is_empty() { "" } else { ", " }, if open { "on the screen" } else { "hidden" }));
    if why == Why::Browser {
        capture::lost(app);
        // a grid being streamed ends with its page: it is never left on a shared screen as it last was
        for (_, w) in app.webview_windows().into_iter().filter(|(l, _)| crate::board_output::is(l)) {
            let _ = w.destroy();
        }
    }
    if hide {
        match label {
            WIDGET => clipboard::gone(app),
            STAGE => capture::put_away(app, why == Why::Empty),
            _ => drop(app.get_webview_window(label).map(|w| w.hide())),
        }
    }
    if make && with(app, label, |s| again(&mut s.tries, Instant::now())) {
        make_again(app, label);
    }
}

/// A person asks for a window whose page is gone: it opens once it has been made. Answers whether that is so.
pub fn wanted(app: &AppHandle, label: &'static str) -> bool {
    let gone = with(app, label, |s| {
        let gone = s.round > 0 && s.made == 0;
        s.open |= gone;
        gone
    });
    if gone {
        let app = app.clone();
        std::thread::spawn(move || make_again(&app, label));
    }
    gone
}

fn make_again(app: &AppHandle, label: &str) {
    let state = app.state::<Revive>();
    let _one = state.one.lock().unwrap();
    if with(app, label, |s| s.made != 0) {
        return;
    }
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.destroy();
        for _ in 0..100 {
            if app.get_webview_window(label).is_none() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    let open = with(app, label, |s| s.open);
    let built = match label {
        WIDGET => clipboard_back(app),
        STAGE => capture::stage(app).map(|_| capture::strip_back(app)),
        control::NOTE => control::note_window(app),
        "main" => crate::main_window(app, crate::PORT, true, !open).map(|_| ()),
        #[cfg(windows)]
        crate::chat_window::LABEL => {
            if open {
                crate::chat_window::launch(app);
            }
            Ok(())
        }
        _ => Ok(()),
    };
    note(app, &match built {
        Ok(()) => format!("{label}: made again"),
        Err(e) => format!("{label}: couldn't be made again: {e}"),
    });
}

/// The clipboard, and on the screen again if it was, or was asked for meanwhile: once it is drawn, on the ground it
/// stands on (`is-glass`, clipboardWindow.tsx). Shown sooner, that ground changes as it slides in.
fn clipboard_back(app: &AppHandle) -> tauri::Result<()> {
    let w = capture::widget(app)?;
    let drawn = format!(
        "!!document.getElementById('root')?.childElementCount && document.documentElement.classList.contains('is-glass') === {}",
        clipboard::glass(app)
    );
    for _ in 0..50 {
        if says(&w, &drawn) == Some(true) {
            break;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    if with(app, WIDGET, |s| std::mem::take(&mut s.open)) {
        let app = app.clone();
        let _ = w.run_on_main_thread(move || clipboard::show(&app, true));
    }
    Ok(())
}

fn note(app: &AppHandle, what: &str) {
    use std::io::Write;
    let Ok(dir) = capture::kept_in(app) else { return };
    let file = dir.join(LOG);
    let long = fs::metadata(&file).is_ok_and(|m| m.len() > 64 * 1024);
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(!long).write(true).truncate(long).open(file) {
        // in one piece: every window can be lost in the same moment
        let _ = f.write_all(format!("{at} {} {what}\n", app.package_info().version).as_bytes());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_that_goes_on_failing_is_left_away() {
        let start = Instant::now();
        let at = |s: u64| start + Duration::from_secs(s);
        let mut tries = Vec::new();
        assert!([0, 5, 10].into_iter().all(|s| again(&mut tries, at(s))));
        assert!(!again(&mut tries, at(20)));
        // ten minutes after the first there is room for one more, not three
        assert!(again(&mut tries, at(601)));
        assert!(!again(&mut tries, at(602)));
    }

    #[test]
    fn what_floats_is_put_away_and_what_has_a_frame_stays() {
        for why in [Why::Browser, Why::Page] {
            assert_eq!(cure(WIDGET, why, false), (true, true));
            assert_eq!(cure(STAGE, why, true), (true, true));
            assert_eq!(cure("main", why, false), (false, true));
        }
    }

    #[test]
    fn an_empty_stage_is_only_put_away_and_a_recording_outlives_an_empty_clipboard() {
        assert_eq!(cure(STAGE, Why::Empty, false), (true, false));
        assert_eq!(cure(WIDGET, Why::Empty, false), (true, true));
        assert_eq!(cure(WIDGET, Why::Empty, true), (true, false));
    }
}
