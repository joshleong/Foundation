//! The system's own safe, for this computer's secret: Windows' data protection (tied to the person's
//! Windows account), Apple's keychain (while the device is unlocked, and not synced to iCloud). Linux has none that
//! can be counted on, so a tune isn't offered there.

use foundation_vault::here::Keeper;

#[cfg(windows)]
pub fn keeper() -> Option<Box<dyn Keeper>> {
    Some(Box::new(win::Dpapi))
}
#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn keeper() -> Option<Box<dyn Keeper>> {
    Some(Box::new(apple::Keychain))
}
#[cfg(not(any(windows, target_os = "macos", target_os = "ios")))]
pub fn keeper() -> Option<Box<dyn Keeper>> {
    None
}

#[cfg(windows)]
mod win {
    use super::Keeper;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
    use zeroize::{Zeroize, Zeroizing};

    /// so another program's sealed data, or ours used for something else, is not taken for this
    const FOR: &[u8] = b"foundation-vault/this-computer/1";

    pub struct Dpapi;

    fn blob(b: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB { cbData: b.len() as u32, pbData: b.as_ptr() as *mut u8 }
    }
    fn taken(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        // SAFETY: Windows filled `out` with a buffer of that size, ours to wipe and free
        unsafe {
            let s = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
            let v = s.to_vec();
            s.zeroize();
            LocalFree(out.pbData as _);
            v
        }
    }

    impl Keeper for Dpapi {
        fn seal(&self, secret: &[u8]) -> Result<Vec<u8>, String> {
            let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
            // SAFETY: every blob outlives the call
            let ok = unsafe { CryptProtectData(&blob(secret), null(), &blob(FOR), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out) };
            if ok == 0 { Err(std::io::Error::last_os_error().to_string()) } else { Ok(taken(out)) }
        }
        fn open(&self, sealed: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
            let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
            // SAFETY: as above
            let ok = unsafe { CryptUnprotectData(&blob(sealed), null_mut(), &blob(FOR), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out) };
            if ok == 0 { Err(std::io::Error::last_os_error().to_string()) } else { Ok(Zeroizing::new(taken(out))) }
        }
    }

    #[test]
    fn windows_gives_back_what_it_sealed_and_nothing_else() {
        let s = Dpapi.seal(b"a secret of this computer").unwrap();
        assert!(!s.windows(8).any(|w| w == b"a secret"));
        assert_eq!(&*Dpapi.open(&s).unwrap(), b"a secret of this computer");
        let mut bad = s.clone();
        let last = bad.len() - 1;
        bad[last] ^= 1;
        assert!(Dpapi.open(&bad).is_err());
    }
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
mod apple {
    use super::Keeper;
    use security_framework::passwords::{get_generic_password, set_generic_password};
    use zeroize::Zeroizing;

    const SERVICE: &str = "co.formindustries.foundation.vault";

    /// the secret itself sits in the keychain; what is "sealed" is only its name there
    pub struct Keychain;

    impl Keeper for Keychain {
        fn seal(&self, secret: &[u8]) -> Result<Vec<u8>, String> {
            let mut id = [0u8; 8];
            getrandom::fill(&mut id).map_err(|e| e.to_string())?;
            let name: String = id.iter().map(|b| format!("{b:02x}")).collect();
            set_generic_password(SERVICE, &name, secret).map_err(|e| e.to_string())?;
            Ok(name.into_bytes())
        }
        fn open(&self, sealed: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
            let name = std::str::from_utf8(sealed).map_err(|e| e.to_string())?;
            get_generic_password(SERVICE, name).map(Zeroizing::new).map_err(|e| e.to_string())
        }
    }
}
