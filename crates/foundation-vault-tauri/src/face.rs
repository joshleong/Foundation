//! Face ID and Touch ID on the iPhone and iPad: a secret the keychain gives back only after the
//! system has seen its owner, and drops if a face or a finger is added.

use zeroize::Zeroizing;

#[cfg(target_os = "ios")]
mod ios {
    use super::*;
    use security_framework::passwords::{delete_generic_password, generic_password, set_generic_password_options};
    use security_framework::passwords_options::{AccessControlOptions, PasswordOptions};

    const SERVICE: &str = "co.formindustries.foundation.vault.face";
    const NAME: &str = "this-device";

    pub fn make() -> Result<Zeroizing<Vec<u8>>, String> {
        let mut s = Zeroizing::new(vec![0u8; 32]);
        getrandom::fill(&mut s).map_err(|e| e.to_string())?;
        let _ = delete_generic_password(SERVICE, NAME);
        let mut o = PasswordOptions::new_generic_password(SERVICE, NAME);
        o.set_access_control_options(AccessControlOptions::BIOMETRY_CURRENT_SET);
        set_generic_password_options(&s, o).map_err(|e| e.to_string())?;
        Ok(s)
    }
    pub fn ask() -> Result<Zeroizing<Vec<u8>>, String> {
        generic_password(PasswordOptions::new_generic_password(SERVICE, NAME)).map(Zeroizing::new).map_err(|e| e.to_string())
    }
}

pub const HAS: bool = cfg!(target_os = "ios");

pub fn make() -> Result<Zeroizing<Vec<u8>>, String> {
    #[cfg(target_os = "ios")]
    return ios::make();
    #[cfg(not(target_os = "ios"))]
    Err("There is no Face ID here.".into())
}
pub fn ask() -> Result<Zeroizing<Vec<u8>>, String> {
    #[cfg(target_os = "ios")]
    return ios::ask();
    #[cfg(not(target_os = "ios"))]
    Err("There is no Face ID here.".into())
}
