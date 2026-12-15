//! Installed desktop links have a single destination. Never forward the
//! operating system's URL, other arguments or working directory to the page.

use std::ffi::OsStr;
use std::sync::atomic::{AtomicBool, Ordering};

const MEETINGS: &str = "foundation://grid/company/meetings";

/// The caller removes the executable name for CLI deliveries. macOS sends
/// URL opens directly, without an executable name.
pub fn matches<T: AsRef<OsStr>>(mut args: impl Iterator<Item = T>) -> bool {
    args.next()
        .is_some_and(|v| v.as_ref() == OsStr::new(MEETINGS))
        && args.next().is_none()
}

/// The native side owns the request until the page has attached its listener.
/// Repeated opens during startup all need the same destination.
#[derive(Default)]
pub struct TeamLink(AtomicBool);

impl TeamLink {
    pub fn request(&self) {
        self.0.store(true, Ordering::Release);
    }

    pub fn take(&self) -> bool {
        self.0.swap(false, Ordering::AcqRel)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_one_exact_meetings_link() {
        assert!(matches([MEETINGS].into_iter()));
        assert!(!matches(std::iter::empty::<String>()));
        for bad in [
            "https://grid/company/meetings",
            "foundation://grid/company/meetings/",
            "foundation://grid/company/meetings?token=abc",
            "foundation://grid/company/meetings#login",
            "foundation://user@grid/company/meetings",
            "foundation://grid/company/%6deetings",
            "foundation://grid/company/elsewhere/../meetings",
            "foundation://grid/elsewhere/meetings",
            "foundation://grid/company/meetings --other",
            "--other",
        ] {
            assert!(!matches([bad].into_iter()));
            assert!(!matches([bad, MEETINGS].into_iter()));
            assert!(!matches([MEETINGS, bad].into_iter()));
        }
    }

    #[test]
    fn launch_is_delivered_once_and_later_opens_still_work() {
        let pending = TeamLink::default();
        assert!(!pending.take());
        pending.request();
        pending.request();
        assert!(pending.take());
        assert!(!pending.take());
        pending.request();
        assert!(pending.take());
    }
}
