//! The main window as it leaves full screen (macOS).
//!
//! Closed there, it leaves first and hides after. A full-screen window has a Space of its own, and
//! hidden it would leave that Space behind, black and empty, with the person looking at it.
//! `is_fullscreen` turns false when the leaving starts, and part way through the animation is too
//! soon as well, so this waits for macOS to say the window is out.
//!
//! The page gets the keyboard back. tao, putting the window's style back, hands the keyboard to a
//! view of its own, and until a click nothing typed would reach the page.

use block2::RcBlock;
use objc2::runtime::AnyObject;
use objc2_foundation::{ns_string, NSNotification, NSNotificationCenter, NSOperationQueue};
use std::ptr::NonNull;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Webview, WebviewWindow, Window};

/// The window is on its way out of full screen, to be hidden when it is out.
static CLOSING: AtomicBool = AtomicBool::new(false);

/// Hides a closed window, out of full screen first.
pub fn hide(window: &Window) {
    if window.is_fullscreen().unwrap_or(false) {
        CLOSING.store(true, Ordering::Relaxed);
        let _ = window.set_fullscreen(false);
    } else if window.label() != "main" || !CLOSING.load(Ordering::Relaxed) {
        let _ = window.hide();
    }
}

/// Watches the main window for as long as it lives. Called once, on the main thread.
pub fn watch(win: &WebviewWindow) {
    let Ok(handle) = win.ns_window() else { return };
    let win = win.clone();
    let settle = RcBlock::new(move || {
        let page: &Webview = win.as_ref();
        let _ = page.set_focus();
        if CLOSING.swap(false, Ordering::Relaxed) {
            let _ = win.hide();
        }
    });
    let left = RcBlock::new(move |_: NonNull<NSNotification>| {
        // tao hears the same notice and queues its change of style: twice round the queue is after it
        let settle = settle.clone();
        let again = RcBlock::new(move || unsafe { NSOperationQueue::mainQueue().addOperationWithBlock(&settle) });
        unsafe { NSOperationQueue::mainQueue().addOperationWithBlock(&again) };
    });
    // SAFETY: `handle` is this live window's NSWindow. Its notices are posted on the main thread and
    // the main queue runs there too, so the blocks never leave it. The center keeps the watcher.
    unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
            Some(ns_string!("NSWindowDidExitFullScreenNotification")),
            Some(&*handle.cast::<AnyObject>()),
            None,
            &left,
        );
    }
}
