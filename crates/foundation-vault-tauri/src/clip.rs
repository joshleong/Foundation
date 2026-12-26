//! Copying a secret: onto the system's clipboard marked as not for keeping (Windows' clipboard
//! history and its cloud leave it out; on the iPhone it stays off other devices), and off it again
//! after a while if nothing else was copied since.

use std::time::Duration;

pub const FORGET_AFTER: Duration = Duration::from_secs(45);

/// Takes a copy off again if it is still there. False: another program holds the clipboard, ask again.
pub type Forget = Box<dyn FnMut() -> bool + Send>;

/// put it there
pub fn copy(text: &str) -> Result<Forget, String> {
    sys::copy(text)
}

#[cfg(windows)]
mod sys {
    use windows_sys::core::{w, PCWSTR};
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, GetClipboardSequenceNumber, OpenClipboard, RegisterClipboardFormatW, SetClipboardData};
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    use zeroize::Zeroizing;

    const UNICODE: u32 = 13;

    struct Open;
    impl Open {
        fn new() -> Result<Open, String> {
            // another program may hold it for a moment
            for _ in 0..20 {
                // SAFETY: closed when this is dropped
                if unsafe { OpenClipboard(std::ptr::null_mut()) } != 0 {
                    return Ok(Open);
                }
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            Err("Another program is using the clipboard. Try again.".into())
        }
    }
    impl Drop for Open {
        fn drop(&mut self) {
            // SAFETY: only made once it was opened
            unsafe { CloseClipboard() };
        }
    }

    /// SAFETY: the clipboard is open
    unsafe fn put(format: u32, bytes: &[u8]) -> Result<(), String> {
        let h = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1));
        let p = if h.is_null() { std::ptr::null_mut() } else { GlobalLock(h) };
        if p.is_null() {
            return Err("There was no memory for the copy.".into());
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), p as *mut u8, bytes.len());
        GlobalUnlock(h);
        // the system owns it once it is taken
        if SetClipboardData(format, h as _).is_null() {
            GlobalFree(h);
            return Err(std::io::Error::last_os_error().to_string());
        }
        Ok(())
    }

    pub fn copy(text: &str) -> Result<super::Forget, String> {
        let wide = Zeroizing::new(text.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect::<Vec<u8>>());
        {
            let _open = Open::new()?;
            // SAFETY: the clipboard is ours until `_open` drops
            unsafe {
                EmptyClipboard();
                // these first: a program told of the change sees them with the text
                let zero = 0u32.to_le_bytes();
                let marks: [PCWSTR; 3] = [w!("ExcludeClipboardContentFromMonitorProcessing"), w!("CanIncludeInClipboardHistory"), w!("CanUploadToCloudClipboard")];
                for m in marks {
                    put(RegisterClipboardFormatW(m), &zero)?;
                }
                put(UNICODE, &wide)?;
            }
        }
        // SAFETY: a number
        let mine = unsafe { GetClipboardSequenceNumber() };
        Ok(Box::new(move || {
            // SAFETY: as above
            if unsafe { GetClipboardSequenceNumber() } != mine {
                return true;
            }
            let Ok(_open) = Open::new() else { return false };
            unsafe { EmptyClipboard() };
            true
        }))
    }
}

#[cfg(target_os = "macos")]
mod sys {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
    use objc2_foundation::{ns_string, NSString};

    pub fn copy(text: &str) -> Result<super::Forget, String> {
        let board = NSPasteboard::generalPasteboard();
        let mine = board.clearContents();
        // SAFETY: a constant of the system's
        let ok = board.setString_forType(&NSString::from_str(text), unsafe { NSPasteboardTypeString });
        // what clipboard managers agree to leave alone (nspasteboard.org)
        board.setString_forType(ns_string!(""), ns_string!("org.nspasteboard.ConcealedType"));
        if !ok {
            return Err("The clipboard didn't take it.".into());
        }
        Ok(Box::new(move || {
            let board = NSPasteboard::generalPasteboard();
            if board.changeCount() == mine {
                board.clearContents();
            }
            true
        }))
    }
}

#[cfg(target_os = "ios")]
mod sys {
    use objc2::runtime::AnyObject;
    use objc2_foundation::{ns_string, NSArray, NSDate, NSDictionary, NSNumber, NSString};
    use objc2_ui_kit::{UIPasteboard, UIPasteboardOptionExpirationDate, UIPasteboardOptionLocalOnly};

    pub fn copy(text: &str) -> Result<super::Forget, String> {
        let words = NSString::from_str(text);
        let item = NSDictionary::<NSString, AnyObject>::from_slices(&[ns_string!("public.utf8-plain-text")], &[words.as_ref()]);
        let until = NSDate::dateWithTimeIntervalSinceNow(super::FORGET_AFTER.as_secs_f64());
        let local = NSNumber::new_bool(true);
        // SAFETY: the options are the system's constants with the types it documents; iOS itself forgets the
        // item at `until`, and `LocalOnly` keeps it from the person's other devices
        unsafe {
            let options = NSDictionary::<NSString, AnyObject>::from_slices(&[UIPasteboardOptionExpirationDate, UIPasteboardOptionLocalOnly], &[until.as_ref(), local.as_ref()]);
            UIPasteboard::generalPasteboard().setItems_options(&NSArray::from_retained_slice(&[item]), &options);
        }
        Ok(Box::new(|| true))
    }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "ios")))]
mod sys {
    pub fn copy(_: &str) -> Result<super::Forget, String> {
        Err("Copying from the vault isn't built for this system yet. Show it instead.".into())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use windows_sys::core::w;
    use windows_sys::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW};
    use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    use windows_sys::Win32::System::StationsAndDesktops::{CreateWindowStationW, SetProcessWindowStation};

    fn text() -> Option<String> {
        // SAFETY: read and unlocked before the clipboard is closed
        unsafe {
            assert_ne!(OpenClipboard(std::ptr::null_mut()), 0);
            let h = GetClipboardData(13);
            let said = (!h.is_null()).then(|| {
                let p = GlobalLock(h) as *const u16;
                let n = (0..).take_while(|&i| *p.add(i) != 0).count();
                let s = String::from_utf16_lossy(std::slice::from_raw_parts(p, n));
                GlobalUnlock(h);
                s
            });
            CloseClipboard();
            said
        }
    }

    /// on a clipboard of the test's own: each window station has one, so the person's is not touched
    #[test]
    fn a_copy_is_marked_goes_away_and_leaves_a_later_one_alone() {
        const ALL: u32 = 0x000F_037F;
        // SAFETY: this process has no windows, and keeps the station until it ends
        unsafe {
            let own = CreateWindowStationW(std::ptr::null(), 0, ALL, std::ptr::null());
            assert!(!own.is_null(), "{}", std::io::Error::last_os_error());
            assert_ne!(SetProcessWindowStation(own), 0);
        }
        let mut forget = super::copy("sk-made-up-é").unwrap();
        assert_eq!(text().as_deref(), Some("sk-made-up-é"));
        for m in [w!("ExcludeClipboardContentFromMonitorProcessing"), w!("CanIncludeInClipboardHistory"), w!("CanUploadToCloudClipboard")] {
            assert_ne!(unsafe { IsClipboardFormatAvailable(RegisterClipboardFormatW(m)) }, 0);
        }
        assert!(forget());
        assert_eq!(text(), None);
        let mut first = super::copy("one").unwrap();
        let _second = super::copy("two").unwrap();
        assert!(first());
        assert_eq!(text().as_deref(), Some("two"));
    }
}
