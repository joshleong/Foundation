//! Foundation's drawing engine: runs vector plugins (Rhai scripts, docs/plugins.md) and does the editor's outline work.
//!
//! The page and it speak JSON through one call. There is no glue to generate: `take` makes room for the ask, `ask` reads
//! it and answers where the answer lies and how long it is, `give` lets go of it.

mod chance;
mod host;
mod letters;
mod outline;
mod shape;

pub use host::Trouble;
pub use letters::bring;

/// One ask, answered: `{"ok": …}`, or `{"trouble": {line, message}}`.
pub fn ask_json(ask: &str) -> String {
    let said = match serde_json::from_str(ask) {
        Ok(ask) => host::answer(&ask),
        Err(e) => Err(Trouble { line: 0, message: format!("that ask can't be read: {e}") }),
    };
    match said {
        Ok(v) => serde_json::json!({ "ok": v }),
        Err(t) => serde_json::json!({ "trouble": t }),
    }
    .to_string()
}

#[cfg(target_arch = "wasm32")]
mod page {
    fn hand(bytes: Vec<u8>) -> u64 {
        let b = bytes.into_boxed_slice();
        let long = b.len() as u64;
        ((Box::into_raw(b) as *mut u8 as u64) << 32) | long
    }
    /// # Safety
    /// `at` and `long` are what `take` or an answer gave, and are used once.
    unsafe fn back(at: *mut u8, long: usize) -> Vec<u8> {
        unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(at, long)) }.into_vec()
    }

    #[no_mangle]
    pub extern "C" fn take(long: usize) -> *mut u8 {
        Box::into_raw(vec![0u8; long].into_boxed_slice()) as *mut u8
    }
    /// # Safety
    /// see `back`
    #[no_mangle]
    pub unsafe extern "C" fn give(at: *mut u8, long: usize) {
        drop(unsafe { back(at, long) });
    }
    /// # Safety
    /// see `back`
    #[no_mangle]
    pub unsafe extern "C" fn ask(at: *mut u8, long: usize) -> u64 {
        let asked = unsafe { back(at, long) };
        hand(crate::ask_json(std::str::from_utf8(&asked).unwrap_or("")).into_bytes())
    }
    /// # Safety
    /// see `back`
    #[no_mangle]
    pub unsafe extern "C" fn face(at: *mut u8, long: usize, italic: u32) -> u32 {
        u32::from(crate::bring(unsafe { back(at, long) }, italic != 0).is_ok())
    }
}
