//! The few primitives everything here is built from: XChaCha20-Poly1305 to seal, HKDF-SHA256 to turn
//! a strong secret into a key, Argon2id to stretch a weak one first.

use crate::{Error, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use chacha20poly1305::{
    aead::{Aead, KeyInit, Payload},
    XChaCha20Poly1305, XNonce,
};
use hkdf::Hkdf;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use zeroize::Zeroizing;

/// 32 bytes that open something. Wiped when dropped, and never printed.
#[derive(Clone)]
pub struct Key(Zeroizing<[u8; 32]>);

impl Key {
    pub fn new() -> Key {
        Key(Zeroizing::new(random()))
    }
    pub fn from_bytes(b: &[u8]) -> Result<Key> {
        let a: [u8; 32] = b.try_into().map_err(|_| Error::Damaged)?;
        Ok(Key(Zeroizing::new(a)))
    }
    pub fn bytes(&self) -> &[u8; 32] {
        &self.0
    }
}
impl Default for Key {
    fn default() -> Self {
        Key::new()
    }
}
impl std::fmt::Debug for Key {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Key(…)")
    }
}

pub fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    // no randomness means no secrets can be made: there is nothing sensible to carry on with
    getrandom::fill(&mut b).expect("the system gave no random bytes");
    b
}

pub fn random_id() -> String {
    random::<16>().iter().map(|b| format!("{b:02x}")).collect()
}

/// something sealed: its nonce and its ciphertext, base64
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Sealed {
    pub n: String,
    pub c: String,
}

/// `about` is authenticated with the ciphertext: a box moved to another vault or another place in the
/// file doesn't open there
pub fn seal(key: &Key, about: &str, plain: &[u8]) -> Sealed {
    let nonce = random::<24>();
    let c = XChaCha20Poly1305::new(key.bytes().into())
        .encrypt(XNonce::from_slice(&nonce), Payload { msg: plain, aad: about.as_bytes() })
        .expect("sealing cannot fail on memory-sized input");
    Sealed { n: B64.encode(nonce), c: B64.encode(c) }
}

pub fn open(key: &Key, about: &str, s: &Sealed) -> Result<Zeroizing<Vec<u8>>> {
    let n = unbase(&s.n)?;
    if n.len() != 24 {
        return Err(Error::Damaged);
    }
    let c = unbase(&s.c)?;
    XChaCha20Poly1305::new(key.bytes().into())
        .decrypt(XNonce::from_slice(&n), Payload { msg: &c, aad: about.as_bytes() })
        .map(Zeroizing::new)
        .map_err(|_| Error::Refused)
}

pub fn base(b: &[u8]) -> String {
    B64.encode(b)
}
pub fn unbase(s: &str) -> Result<Vec<u8>> {
    B64.decode(s).map_err(|_| Error::Damaged)
}

/// a key from a secret that is strong already (a passkey's 32 bytes, a recovery key)
pub fn derive(secret: &[u8], salt: &[u8], about: &str) -> Key {
    let mut out = Zeroizing::new([0u8; 32]);
    Hkdf::<Sha256>::new(Some(salt), secret).expand(about.as_bytes(), &mut *out).expect("32 bytes is a valid length");
    Key(out)
}

/// how much work a tune costs to try, kept beside it so it can be raised later
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Work {
    pub kib: u32,
    pub passes: u32,
}
pub const WORK: Work = Work { kib: 64 * 1024, passes: 3 };

pub fn stretch(weak: &[u8], salt: &[u8], w: Work) -> Result<Zeroizing<[u8; 32]>> {
    // a file names its own work: hold it to what this could have written
    if !(8 * 1024..=1024 * 1024).contains(&w.kib) || !(1..=16).contains(&w.passes) {
        return Err(Error::Damaged);
    }
    let params = argon2::Params::new(w.kib, w.passes, 1, Some(32)).map_err(|_| Error::Damaged)?;
    let mut out = Zeroizing::new([0u8; 32]);
    argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params)
        .hash_password_into(weak, salt, &mut *out)
        .map_err(|_| Error::Damaged)?;
    Ok(out)
}
