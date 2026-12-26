//! What belongs to one computer and never leaves it: the tune that opens the vault here, and this
//! computer's half of the way back in by email.
//!
//! A tune is short. On its own it would be tried through in minutes by anyone who had the file, so
//! it only counts together with a secret the system keeps for this person on this computer (a
//! [`Keeper`]: Windows' data protection, Apple's keychain), and wrong ones cost a wait.

use crate::{
    code,
    crypt::{base, derive, open, random, random_id, seal, stretch, unbase, Key, Sealed, Work, WORK},
    file::put,
    io, now_ms, Error, Result,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use zeroize::Zeroizing;

pub const TUNE_MIN: usize = 6;
pub const TUNE_MAX: usize = 12;
const BARS: u8 = 9;
const MAIL_GROUPS: usize = 6;
/// wrong tunes before each next one waits, and before the tune stops counting at all
const FREE_TRIES: u32 = 5;
const SHUT_AFTER: u32 = 15;

/// the system's own safe: what it seals opens only for this person, on this computer
pub trait Keeper: Send + Sync {
    fn seal(&self, secret: &[u8]) -> std::result::Result<Vec<u8>, String>;
    fn open(&self, sealed: &[u8]) -> std::result::Result<Zeroizing<Vec<u8>>, String>;
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct TuneDoor {
    notes: usize,
    salt: String,
    work: Work,
    key: Sealed,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct MailDoor {
    to: String,
    salt: String,
    key: Sealed,
    /// the code came back from the inbox once: until then nobody knows it arrived
    #[serde(default)]
    arrived: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct FaceDoor {
    salt: String,
    key: Sealed,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Tries {
    wrong: u32,
    until: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Kept {
    /// this device's name in the vault's own record of who changed what: random, says nothing
    device: String,
    /// the ways in here, by the vault they open: this computer's own, and one that came on a drive
    vaults: BTreeMap<String, Own>,
}

/// this computer's ways into one vault
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Own {
    secret: Option<String>,
    tune: Option<TuneDoor>,
    mail: Option<MailDoor>,
    /// opened by a secret the system gives up only to its owner's face or finger (the iPhone)
    #[serde(default)]
    face: Option<FaceDoor>,
    #[serde(default)]
    tries: Tries,
}

pub struct Here {
    path: PathBuf,
    kept: Kept,
    keeper: Option<Box<dyn Keeper>>,
}

/// what the page may be told about this computer's ways in
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Ways {
    pub can_have_tune: bool,
    /// how many notes the tune has, once there is one
    pub tune: Option<usize>,
    /// too many wrong ones: another way in is needed
    pub tune_shut: bool,
    pub wait_ms: u64,
    pub mail: Option<String>,
    pub mail_arrived: bool,
    pub face: bool,
}

impl Here {
    pub fn load(path: &Path, keeper: Option<Box<dyn Keeper>>) -> Result<Here> {
        let mut h = Here { path: path.to_path_buf(), kept: Kept { device: random_id()[..12].into(), ..Kept::default() }, keeper };
        h.reload()?;
        Ok(h)
    }

    /// what is on disk now: an installed clipboard and one on a drive share this file
    fn reload(&mut self) -> Result<()> {
        let mut kept: Kept = match fs::read(&self.path) {
            // unreadable: this computer's ways in are set up again, and the vault itself is untouched
            Ok(b) => serde_json::from_slice(&b).unwrap_or_default(),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Kept::default(),
            Err(e) => return Err(io(&self.path)(e)),
        };
        if kept.device.is_empty() {
            kept.device = std::mem::take(&mut self.kept.device);
        }
        self.kept = kept;
        Ok(())
    }

    /// one program at a time, from what is on disk: held until what this gives is dropped
    fn alone(&mut self) -> Result<fs::File> {
        let at = self.path.with_extension("lock");
        if let Some(d) = at.parent() {
            fs::create_dir_all(d).map_err(io(d))?;
        }
        let f = fs::File::options().create(true).truncate(false).write(true).open(&at).map_err(io(&at))?;
        f.lock().map_err(io(&at))?;
        self.reload()?;
        Ok(f)
    }

    pub fn device(&self) -> &str {
        &self.kept.device
    }

    fn write(&self) -> Result<()> {
        put(&self.path, &serde_json::to_vec(&self.kept).expect("plain data"))
    }

    pub fn ways(&mut self, vault: Option<&str>) -> Ways {
        let _ = self.reload();
        let own = vault.and_then(|v| self.kept.vaults.get(v)).cloned().unwrap_or_default();
        let (tune, mail) = (own.tune, own.mail);
        Ways {
            can_have_tune: self.keeper.is_some(),
            tune_shut: tune.is_some() && own.tries.wrong >= SHUT_AFTER,
            tune: tune.map(|t| t.notes),
            wait_ms: own.tries.until.saturating_sub(now_ms()),
            mail_arrived: mail.as_ref().is_some_and(|m| m.arrived),
            mail: mail.map(|m| m.to),
            face: own.face.is_some(),
        }
    }

    fn own(&mut self, vault: &str) -> Result<&mut Own> {
        self.kept.vaults.get_mut(vault).ok_or(Error::NotHere)
    }

    /// this computer's secret for a vault, made the first time it is needed
    fn secret(&mut self, vault: &str) -> Result<Zeroizing<Vec<u8>>> {
        let keeper = self.keeper.as_ref().ok_or(Error::NoKeeper)?;
        let own = self.kept.vaults.entry(vault.into()).or_default();
        if let Some(s) = &own.secret {
            if let Ok(s) = keeper.open(&unbase(s)?) {
                return Ok(s);
            }
            // the system no longer opens it (the password was reset, the profile moved): both doors are dead
            own.tune = None;
            own.mail = None;
        }
        let new = Zeroizing::new(random::<32>().to_vec());
        own.secret = Some(base(&keeper.seal(&new).map_err(|_| Error::NoKeeper)?));
        Ok(new)
    }

    fn the_secret(&self, vault: &str) -> Result<Zeroizing<Vec<u8>>> {
        let keeper = self.keeper.as_ref().ok_or(Error::NoKeeper)?;
        let sealed = self.kept.vaults.get(vault).and_then(|o| o.secret.as_ref()).ok_or(Error::NotHere)?;
        keeper.open(&unbase(sealed)?).map_err(|_| Error::NotHere)
    }

    fn tune_key(notes: &[u8], salt: &[u8], work: Work, secret: &[u8], vault: &str) -> Result<Key> {
        if !(TUNE_MIN..=TUNE_MAX).contains(&notes.len()) || notes.iter().any(|n| *n >= BARS) {
            return Err(Error::Tune);
        }
        let slow = stretch(notes, salt, work)?;
        Ok(derive(&*slow, secret, &format!("foundation-vault/1/{vault}/tune")))
    }

    /// `notes` are the bars struck, 0 to 8
    pub fn set_tune(&mut self, vault: &str, key: &Key, notes: &[u8]) -> Result<()> {
        let _alone = self.alone()?;
        let secret = self.secret(vault)?;
        let salt = random::<16>();
        let kek = Self::tune_key(notes, &salt, WORK, &secret, vault)?;
        let own = self.own(vault)?;
        own.tune = Some(TuneDoor { notes: notes.len(), salt: base(&salt), work: WORK, key: seal(&kek, "tune", key.bytes()) });
        own.tries = Tries::default();
        self.write()
    }

    pub fn with_tune(&mut self, vault: &str, notes: &[u8]) -> Result<Key> {
        let _alone = self.alone()?;
        let own = self.own(vault)?;
        let door = own.tune.clone().ok_or(Error::NotHere)?;
        if own.tries.wrong >= SHUT_AFTER {
            return Err(Error::Shut);
        }
        let wait = own.tries.until.saturating_sub(now_ms());
        if wait > 0 {
            return Err(Error::Wait(wait.div_ceil(1000)));
        }
        let secret = self.the_secret(vault)?;
        // counted before it is tried, and written: ending the app mid-try buys nothing
        let own = self.own(vault)?;
        own.tries.wrong += 1;
        own.tries.until = now_ms() + wait_after(own.tries.wrong);
        self.write()?;
        let kek = Self::tune_key(notes, &unbase(&door.salt)?, door.work, &secret, vault).map_err(|e| match e {
            // the wrong number of notes is a wrong tune
            Error::Tune => Error::Refused,
            e => e,
        })?;
        let key = Key::from_bytes(&open(&kek, "tune", &door.key)?)?;
        self.own(vault)?.tries = Tries::default();
        self.write()?;
        Ok(key)
    }

    /// Make the email's half. It opens nothing without this computer's half, and this computer's opens
    /// nothing without it. The code is given once, to be sent.
    pub fn make_mail(&mut self, vault: &str, key: &Key, to: &str) -> Result<Zeroizing<String>> {
        let to = to.trim();
        let plain = to.len() <= 254 && to.split_once('@').is_some_and(|(a, d)| !a.is_empty() && d.contains('.')) && !to.chars().any(|c| c.is_whitespace() || c.is_control() || "<>,;?&\"".contains(c));
        if !plain {
            return Err(Error::Card("That isn't an email address."));
        }
        let _alone = self.alone()?;
        let secret = self.secret(vault)?;
        let shown = code::make(MAIL_GROUPS);
        let half = code::read(&shown, MAIL_GROUPS)?;
        let salt = random::<16>();
        let kek = Self::mail_key(&half, &salt, &secret, vault);
        self.own(vault)?.mail = Some(MailDoor { to: to.into(), salt: base(&salt), key: seal(&kek, "mail", key.bytes()), arrived: false });
        self.write()?;
        Ok(shown)
    }

    fn mail_key(half: &str, salt: &[u8], secret: &[u8], vault: &str) -> Key {
        let both = Zeroizing::new([half.as_bytes(), secret].concat());
        derive(&both, salt, &format!("foundation-vault/1/{vault}/mail"))
    }

    pub fn with_mail(&mut self, vault: &str, typed: &str) -> Result<Key> {
        let _alone = self.alone()?;
        let door = self.own(vault)?.mail.clone().ok_or(Error::NotHere)?;
        let half = code::read(typed, MAIL_GROUPS)?;
        let kek = Self::mail_key(&half, &unbase(&door.salt)?, &self.the_secret(vault)?, vault);
        let key = Key::from_bytes(&open(&kek, "mail", &door.key)?)?;
        if let Some(m) = &mut self.own(vault)?.mail {
            m.arrived = true;
        }
        self.write()?;
        Ok(key)
    }

    fn face_key(secret: &[u8], salt: &[u8], vault: &str) -> Key {
        derive(secret, salt, &format!("foundation-vault/1/{vault}/face"))
    }
    /// `secret` is the system's to keep and to give back only to its owner
    pub fn set_face(&mut self, vault: &str, key: &Key, secret: &[u8]) -> Result<()> {
        let _alone = self.alone()?;
        self.secret(vault)?;
        let salt = random::<16>();
        self.own(vault)?.face = Some(FaceDoor { salt: base(&salt), key: seal(&Self::face_key(secret, &salt, vault), "face", key.bytes()) });
        self.write()
    }
    pub fn with_face(&self, vault: &str, secret: &[u8]) -> Result<Key> {
        let door = self.kept.vaults.get(vault).and_then(|o| o.face.as_ref()).ok_or(Error::NotHere)?;
        Key::from_bytes(&open(&Self::face_key(secret, &unbase(&door.salt)?, vault), "face", &door.key)?)
    }
    pub fn forget_face(&mut self, vault: &str) -> Result<()> {
        let _alone = self.alone()?;
        self.own(vault)?.face = None;
        self.write()
    }

    pub fn forget_mail(&mut self, vault: &str) -> Result<()> {
        let _alone = self.alone()?;
        self.own(vault)?.mail = None;
        self.write()
    }
}

fn wait_after(wrong: u32) -> u64 {
    1000 * match wrong {
        0..FREE_TRIES => 0,
        5 => 30,
        6 => 60,
        7 => 300,
        8 => 900,
        _ => 3600,
    }
}
