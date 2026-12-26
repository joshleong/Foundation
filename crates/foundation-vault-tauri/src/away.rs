//! Whether the person has locked the computer. On Windows the desktop that takes input is then the
//! system's own, which this program may not open.

#[cfg(windows)]
pub fn locked() -> bool {
    use windows_sys::Win32::System::StationsAndDesktops::{CloseDesktop, OpenInputDesktop, DESKTOP_READOBJECTS};
    // SAFETY: opened to see whether it can be, and closed again
    unsafe {
        let d = OpenInputDesktop(0, 0, DESKTOP_READOBJECTS);
        if d.is_null() {
            return true;
        }
        CloseDesktop(d);
        false
    }
}
/// a phone's app, and a Mac's timers, stop while it is locked: the jump in the clock says so (lib.rs)
#[cfg(not(windows))]
pub fn locked() -> bool {
    false
}
