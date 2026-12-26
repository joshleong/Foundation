//! Passkeys, through Windows' own dialog (webauthn.dll): Windows Hello on this computer, or a
//! security key that goes with you. Not a yes or no: the passkey turns the vault's salt into 32
//! secret bytes (the hmac-secret extension, "PRF" on the web), and those open the vault. A passkey
//! that can't do that isn't taken.

use zeroize::Zeroizing;

pub struct Made {
    pub id: Vec<u8>,
    pub secret: Zeroizing<Vec<u8>>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum No {
    /// the person closed the dialog, or it timed out
    Closed,
    /// this passkey can't make a secret
    CannotOpen,
    Said(String),
}

#[cfg(not(windows))]
mod sys {
    use super::*;
    pub fn available() -> bool {
        false
    }
    pub fn make(_: isize, _: &str, _: &[u8; 32]) -> Result<Made, No> {
        Err(No::Said("Passkeys open the vault on Windows only, for now.".into()))
    }
    pub fn ask(_: isize, _: &[(Vec<u8>, Vec<u8>)]) -> Result<Made, No> {
        Err(No::Said("Passkeys open the vault on Windows only, for now.".into()))
    }
}

#[cfg(windows)]
mod sys {
    use super::*;
    use std::ptr::{null, null_mut};
    use windows_sys::core::{w, HRESULT};
    use windows_sys::Win32::Foundation::{FALSE, TRUE};
    use windows_sys::Win32::Networking::WindowsWebServices::*;

    /// whom the passkey is for. A native app names it freely; it is the same on every computer, so a
    /// security key made on one opens the vault on the next.
    const RP: windows_sys::core::PCWSTR = w!("vault.foundation.formindustries.co");
    /// the version whose attestation says whether the passkey can make a secret, and whose assertion takes salts
    const NEEDS: u32 = 6;
    const TIMEOUT: u32 = 120_000;
    const SECRET: usize = 32;

    pub fn available() -> bool {
        // SAFETY: takes nothing, answers with a number
        unsafe { WebAuthNGetApiVersionNumber() >= NEEDS }
    }

    fn no(hr: HRESULT) -> No {
        match hr as u32 {
            // NTE_USER_CANCELLED, ERROR_CANCELLED, ERROR_TIMEOUT
            0x8009_0036 | 0x8007_04C7 | 0x8007_05B4 => No::Closed,
            _ => {
                // SAFETY: a static, null-terminated string of the system's
                let name = unsafe {
                    let p = WebAuthNGetErrorName(hr);
                    let mut n = 0;
                    while !p.is_null() && *p.add(n) != 0 {
                        n += 1;
                    }
                    if n == 0 { String::new() } else { String::from_utf16_lossy(std::slice::from_raw_parts(p, n)) }
                };
                No::Said(format!("Windows said no to the passkey ({} {:#010x}).", if name.is_empty() { "error" } else { &name }, hr as u32))
            }
        }
    }

    fn client_data(kind: &str) -> Vec<u8> {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
        // nothing is verified by a signature here: what opens the vault is the secret. Fresh all the same.
        let fresh = foundation_vault::Key::new();
        format!(r#"{{"type":"{kind}","challenge":"{}","origin":"foundation-vault"}}"#, URL_SAFE_NO_PAD.encode(fresh.bytes())).into_bytes()
    }

    pub fn make(window: isize, who: &str, salt: &[u8; 32]) -> Result<Made, No> {
        let name: Vec<u16> = who.encode_utf16().chain([0]).collect();
        let mut user = foundation_vault::Key::new().bytes()[..16].to_vec();
        let mut json = client_data("webauthn.create");
        let data = WEBAUTHN_CLIENT_DATA { dwVersion: 1, cbClientDataJSON: json.len() as u32, pbClientDataJSON: json.as_mut_ptr(), pwszHashAlgId: w!("SHA-256") };
        let rp = WEBAUTHN_RP_ENTITY_INFORMATION { dwVersion: 1, pwszId: RP, pwszName: w!("Foundation vault"), pwszIcon: null() };
        let person = WEBAUTHN_USER_ENTITY_INFORMATION { dwVersion: 1, cbId: user.len() as u32, pbId: user.as_mut_ptr(), pwszName: name.as_ptr(), pwszIcon: null(), pwszDisplayName: name.as_ptr() };
        // ES256, then RS256 for older Windows Hello
        let mut algs = [-7, -257].map(|alg| WEBAUTHN_COSE_CREDENTIAL_PARAMETER { dwVersion: 1, pwszCredentialType: w!("public-key"), lAlg: alg });
        let algs = WEBAUTHN_COSE_CREDENTIAL_PARAMETERS { cCredentialParameters: algs.len() as u32, pCredentialParameters: algs.as_mut_ptr() };
        let mut yes = TRUE;
        let mut ext = [WEBAUTHN_EXTENSION { pwszExtensionIdentifier: w!("hmac-secret"), cbExtension: 4, pvExtension: &mut yes as *mut _ as _ }];
        // SAFETY: a plain C struct whose every field may be zero
        let mut o: WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS = unsafe { std::mem::zeroed() };
        o.dwVersion = 6;
        o.bEnablePrf = TRUE;
        o.dwTimeoutMilliseconds = TIMEOUT;
        o.Extensions = WEBAUTHN_EXTENSIONS { cExtensions: 1, pExtensions: ext.as_mut_ptr() };
        o.dwUserVerificationRequirement = WEBAUTHN_USER_VERIFICATION_REQUIREMENT_REQUIRED;
        o.dwAttestationConveyancePreference = WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_NONE;
        let mut out: *mut WEBAUTHN_CREDENTIAL_ATTESTATION = null_mut();
        // SAFETY: everything pointed at lives to the end of this function; `out` is freed below
        let id = unsafe {
            let hr = WebAuthNAuthenticatorMakeCredential(window as _, &rp, &person, &algs, &data, &o, &mut out);
            if hr < 0 {
                return Err(no(hr));
            }
            let a = &*out;
            let id = std::slice::from_raw_parts(a.pbCredentialId, a.cbCredentialId as usize).to_vec();
            let can = a.bPrfEnabled != FALSE || said_yes(&a.Extensions);
            WebAuthNFreeCredentialAttestation(out);
            if !can {
                return Err(No::CannotOpen);
            }
            id
        };
        // making one and asking it are two steps, so Windows asks twice
        ask(window, &[(id, salt.to_vec())])
    }

    /// SAFETY: `e` is the system's, still allocated
    unsafe fn said_yes(e: &WEBAUTHN_EXTENSIONS) -> bool {
        (0..e.cExtensions as usize).any(|i| {
            let x = &*e.pExtensions.add(i);
            x.cbExtension == 4 && !x.pvExtension.is_null() && *(x.pvExtension as *const i32) != 0
        })
    }

    /// any of these passkeys, each with its own salt
    pub fn ask(window: isize, known: &[(Vec<u8>, Vec<u8>)]) -> Result<Made, No> {
        if known.is_empty() || known.iter().any(|(_, s)| s.len() != SECRET) {
            return Err(No::CannotOpen);
        }
        let mut known = known.to_vec();
        let mut json = client_data("webauthn.get");
        let data = WEBAUTHN_CLIENT_DATA { dwVersion: 1, cbClientDataJSON: json.len() as u32, pbClientDataJSON: json.as_mut_ptr(), pwszHashAlgId: w!("SHA-256") };
        let mut creds: Vec<WEBAUTHN_CREDENTIAL_EX> = vec![];
        let mut salts: Vec<WEBAUTHN_HMAC_SECRET_SALT> = vec![];
        for (id, salt) in known.iter_mut() {
            creds.push(WEBAUTHN_CREDENTIAL_EX { dwVersion: 1, cbId: id.len() as u32, pbId: id.as_mut_ptr(), pwszCredentialType: w!("public-key"), dwTransports: 0 });
            salts.push(WEBAUTHN_HMAC_SECRET_SALT { cbFirst: SECRET as u32, pbFirst: salt.as_mut_ptr(), cbSecond: 0, pbSecond: null_mut() });
        }
        let mut list: Vec<*mut WEBAUTHN_CREDENTIAL_EX> = creds.iter_mut().map(|c| c as *mut _).collect();
        let mut allow = WEBAUTHN_CREDENTIAL_LIST { cCredentials: list.len() as u32, ppCredentials: list.as_mut_ptr() };
        let mut each: Vec<WEBAUTHN_CRED_WITH_HMAC_SECRET_SALT> = creds.iter().zip(salts.iter_mut()).map(|(c, s)| WEBAUTHN_CRED_WITH_HMAC_SECRET_SALT { cbCredID: c.cbId, pbCredID: c.pbId, pHmacSecretSalt: s }).collect();
        let mut values = WEBAUTHN_HMAC_SECRET_SALT_VALUES { pGlobalHmacSalt: null_mut(), cCredWithHmacSecretSaltList: each.len() as u32, pCredWithHmacSecretSaltList: each.as_mut_ptr() };
        // SAFETY: a plain C struct whose every field may be zero
        let mut o: WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS = unsafe { std::mem::zeroed() };
        o.dwVersion = 6;
        o.dwTimeoutMilliseconds = TIMEOUT;
        o.dwUserVerificationRequirement = WEBAUTHN_USER_VERIFICATION_REQUIREMENT_REQUIRED;
        o.dwFlags = WEBAUTHN_AUTHENTICATOR_HMAC_SECRET_VALUES_FLAG;
        o.pAllowCredentialList = &mut allow;
        o.pHmacSecretSaltValues = &mut values;
        let mut out: *mut WEBAUTHN_ASSERTION = null_mut();
        // SAFETY: as in `make`
        unsafe {
            let hr = WebAuthNAuthenticatorGetAssertion(window as _, RP, &data, &o, &mut out);
            if hr < 0 {
                return Err(no(hr));
            }
            let a = &*out;
            let id = std::slice::from_raw_parts(a.Credential.pbId, a.Credential.cbId as usize).to_vec();
            let secret = if a.dwVersion >= 3 && !a.pHmacSecret.is_null() && (*a.pHmacSecret).cbFirst as usize == SECRET {
                Some(Zeroizing::new(std::slice::from_raw_parts((*a.pHmacSecret).pbFirst, SECRET).to_vec()))
            } else {
                None
            };
            WebAuthNFreeAssertion(out);
            secret.map(|secret| Made { id, secret }).ok_or(No::CannotOpen)
        }
    }
}
pub use sys::{ask, available, make};
