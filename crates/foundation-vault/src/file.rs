//! The file: what stands outside the seal, the ways in that travel with it, and writing it so that a
//! pulled drive or a lost power never leaves half of one.

use crate::{
    code,
    crypt::{base, derive, open, random, random_id, seal, unbase, Key, Sealed},
    io,
    model::{Card, Contents, Stamp},
    now_ms, Error, Result,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use zeroize::Zeroizing;

const FORMAT: &str = "foundation-vault";
const VERSION: u32 = 1;
const MAX_FILE: u64 = 32 * 1024 * 1024;
const RECOVERY_GROUPS: usize = 8;
/// what is inside is padded to this, so the file's size doesn't say how much there is
const PAD: usize = 4096;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct RecoveryDoor {
    at: Stamp,
    salt: String,
    key: Sealed,
}

/// a passkey made for this vault. `salt` is what its authenticator turns into the secret that opens it.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct PasskeyDoor {
    /// the credential's id, base64
    pub id: String,
    pub name: String,
    pub at: Stamp,
    pub salt: String,
    key: Sealed,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct Doors {
    recovery: Option<RecoveryDoor>,
    passkeys: BTreeMap<String, PasskeyDoor>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    gone: BTreeMap<String, Stamp>,
}

impl Doors {
    pub fn merge(&self, o: &Doors) -> Doors {
        let recovery = match (&self.recovery, &o.recovery) {
            (Some(a), Some(b)) => Some(if a.at >= b.at { a.clone() } else { b.clone() }),
            (a, b) => a.clone().or_else(|| b.clone()),
        };
        let mut gone = self.gone.clone();
        for (id, at) in &o.gone {
            let e = gone.entry(id.clone()).or_default();
            if at > e {
                *e = at.clone();
            }
        }
        let mut passkeys = self.passkeys.clone();
        for (id, p) in &o.passkeys {
            passkeys.entry(id.clone()).or_insert_with(|| p.clone());
        }
        passkeys.retain(|id, _| !gone.contains_key(id));
        Doors { recovery, passkeys, gone }
    }
}

/// the file as anyone can see it: which vault, its ways in, and a sealed box
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Outside {
    format: String,
    v: u32,
    id: String,
    doors: Doors,
    cards: Sealed,
}

pub fn read_file(path: &Path) -> Result<Outside> {
    match fs::metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Err(Error::None),
        Err(e) => return Err(io(path)(e)),
        Ok(m) if m.len() > MAX_FILE => return Err(Error::Damaged),
        Ok(_) => {}
    }
    Outside::from_bytes(&fs::read(path).map_err(io(path))?)
}

impl Outside {
    pub fn from_bytes(b: &[u8]) -> Result<Outside> {
        if b.len() as u64 > MAX_FILE {
            return Err(Error::Damaged);
        }
        let o: Outside = serde_json::from_slice(b).map_err(|_| Error::Damaged)?;
        if o.format != FORMAT || o.id.len() != 32 || !o.id.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err(Error::Damaged);
        }
        if o.v > VERSION {
            return Err(Error::Newer);
        }
        Ok(o)
    }
    pub fn id(&self) -> &str {
        &self.id
    }
    pub fn passkeys(&self) -> impl Iterator<Item = &PasskeyDoor> {
        self.doors.passkeys.values()
    }

    pub fn with_recovery(&self, typed: &str) -> Result<Key> {
        let door = self.doors.recovery.as_ref().ok_or(Error::Refused)?;
        let secret = code::read(typed, RECOVERY_GROUPS)?;
        let kek = derive(secret.as_bytes(), &unbase(&door.salt)?, &about(&self.id, "recovery"));
        Key::from_bytes(&open(&kek, &about(&self.id, "recovery"), &door.key)?)
    }

    /// `secret` is what the passkey answered for this door's `salt`
    pub fn with_passkey(&self, id: &str, secret: &[u8]) -> Result<Key> {
        let door = self.doors.passkeys.get(id).ok_or(Error::Refused)?;
        let kek = derive(secret, &unbase(&door.salt)?, &about(&self.id, "passkey"));
        Key::from_bytes(&open(&kek, &about(&self.id, "passkey"), &door.key)?)
    }

    fn contents(&self, key: &Key) -> Result<Contents> {
        let plain = open(key, &about(&self.id, "cards"), &self.cards)?;
        serde_json::from_slice(&plain).map_err(|_| Error::Damaged)
    }
}

fn about(id: &str, what: &str) -> String {
    format!("{FORMAT}/{VERSION}/{id}/{what}")
}

/// what a merge did, for the words that say so
#[derive(Clone, Copy, Debug, Default, Serialize, PartialEq, Eq)]
pub struct Merged {
    /// cards this copy learned (new, changed or removed)
    pub taken: usize,
    /// cards the other copy learned
    pub given: usize,
}

fn changes(from: &Contents, to: &Contents) -> usize {
    to.cards.iter().filter(|(id, c)| from.cards.get(*id) != Some(c)).count() + from.cards.keys().filter(|id| !to.cards.contains_key(*id)).count()
}

/// an open vault
pub struct Vault {
    path: PathBuf,
    id: String,
    key: Key,
    device: String,
    contents: Contents,
    /// the box as last read or written: a different one on disk is another copy's work, merged first
    seen: Sealed,
}

impl Vault {
    /// a new vault and its recovery key, which is shown once and kept nowhere
    pub fn create(path: &Path, device: &str) -> Result<(Vault, Zeroizing<String>)> {
        if path.exists() {
            return Err(Error::Already);
        }
        let mut v = Vault { path: path.to_path_buf(), id: random_id(), key: Key::new(), device: device.into(), contents: Contents::default(), seen: Sealed { n: String::new(), c: String::new() } };
        let recovery = v.set_recovery();
        v.write()?;
        Ok((v, recovery))
    }

    pub fn open(path: &Path, device: &str, key: &Key) -> Result<Vault> {
        let o = read_file(path)?;
        let contents = o.contents(key)?;
        Ok(Vault { path: path.to_path_buf(), id: o.id, key: key.clone(), device: device.into(), contents, seen: o.cards })
    }

    /// this device takes up a vault that came from elsewhere (a drive, another device). Cards of its own
    /// (`mine`, an open vault with another id) come along into it.
    pub fn join(path: &Path, device: &str, from: &Outside, key: &Key, mine: Option<&Vault>) -> Result<Vault> {
        let theirs = from.contents(key)?;
        let contents = match mine {
            // the ways in are the vault's own: the old one's don't open this one
            Some(m) => theirs.merge(&Contents { doors: Doors::default(), ..m.contents.clone() }),
            None => theirs,
        };
        let mut v = Vault { path: path.to_path_buf(), id: from.id.clone(), key: key.clone(), device: device.into(), contents, seen: Sealed { n: String::new(), c: String::new() } };
        v.write()?;
        Ok(v)
    }

    pub fn id(&self) -> &str {
        &self.id
    }
    pub fn key(&self) -> &Key {
        &self.key
    }
    /// front of the stack first
    pub fn cards(&self) -> Vec<&Card> {
        let mut c: Vec<&Card> = self.contents.cards.values().collect();
        c.sort_by(|a, b| b.order.cmp(&a.order).then(b.made.cmp(&a.made)).then(a.id.cmp(&b.id)));
        c
    }
    pub fn card(&self, id: &str) -> Result<&Card> {
        self.contents.cards.get(id).ok_or(Error::NoCard)
    }
    pub fn passkeys(&self) -> impl Iterator<Item = &PasskeyDoor> {
        self.contents.doors.passkeys.values()
    }

    fn stamp(&self, after: u64) -> Stamp {
        Stamp { ms: now_ms().max(after + 1), by: self.device.clone() }
    }

    /// a new card, or one changed; answers with its id
    pub fn save(&mut self, mut card: Card) -> Result<String> {
        card.check()?;
        self.catch_up()?;
        let before = self.contents.cards.get(&card.id);
        match before {
            Some(was) => {
                let was = was.clone();
                card.follow(&was, self.stamp(was.at.ms));
            }
            None if card.id.is_empty() => {
                card.id = random_id();
                card.at = self.stamp(0);
                card.made = card.at.ms;
                card.earlier.clear();
                card.order = self.contents.cards.values().map(|c| c.order).max().unwrap_or(0) + 1;
            }
            None => return Err(Error::NoCard),
        }
        let id = card.id.clone();
        self.contents.cards.insert(id.clone(), card);
        self.write()?;
        Ok(id)
    }

    pub fn to_front(&mut self, id: &str) -> Result<()> {
        self.catch_up()?;
        let top = self.contents.cards.values().map(|c| c.order).max().unwrap_or(0);
        let at = self.stamp(self.card(id)?.at.ms);
        let c = self.contents.cards.get_mut(id).ok_or(Error::NoCard)?;
        if c.order == top {
            return Ok(());
        }
        c.order = top + 1;
        c.at = at;
        self.write()
    }

    pub fn remove(&mut self, id: &str) -> Result<()> {
        self.catch_up()?;
        let was = self.contents.cards.remove(id).ok_or(Error::NoCard)?;
        let at = self.stamp(was.at.ms);
        self.contents.gone.insert(id.into(), at);
        self.write()
    }

    fn set_recovery(&mut self) -> Zeroizing<String> {
        let shown = code::make(RECOVERY_GROUPS);
        let secret = code::read(&shown, RECOVERY_GROUPS).expect("a code just made reads back");
        let salt = random::<16>();
        let kek = derive(secret.as_bytes(), &salt, &about(&self.id, "recovery"));
        let after = self.contents.doors.recovery.as_ref().map_or(0, |r| r.at.ms);
        self.contents.doors.recovery = Some(RecoveryDoor { at: self.stamp(after), salt: base(&salt), key: seal(&kek, &about(&self.id, "recovery"), self.key.bytes()) });
        shown
    }
    /// a new recovery key; the one before it no longer opens this file, or a copy once it has caught up
    pub fn new_recovery(&mut self) -> Result<Zeroizing<String>> {
        self.catch_up()?;
        let r = self.set_recovery();
        self.write()?;
        Ok(r)
    }

    /// what a new passkey is asked to turn into its secret
    pub fn passkey_salt() -> [u8; 32] {
        random()
    }
    pub fn add_passkey(&mut self, id: &[u8], name: &str, salt: &[u8; 32], secret: &[u8]) -> Result<()> {
        self.catch_up()?;
        let kek = derive(secret, salt, &about(&self.id, "passkey"));
        let id = base(id);
        let name: String = name.chars().take(60).collect();
        let door = PasskeyDoor { id: id.clone(), name, at: self.stamp(0), salt: base(salt), key: seal(&kek, &about(&self.id, "passkey"), self.key.bytes()) };
        self.contents.doors.passkeys.insert(id, door);
        self.write()
    }
    pub fn remove_passkey(&mut self, id: &str) -> Result<()> {
        self.catch_up()?;
        self.contents.doors.passkeys.remove(id).ok_or(Error::NotHere)?;
        let at = self.stamp(0);
        self.contents.doors.gone.insert(id.into(), at);
        self.write()
    }

    fn outside(&self) -> Outside {
        let mut plain = Zeroizing::new(serde_json::to_vec(&self.contents).expect("cards are plain data"));
        let full = plain.len().div_ceil(PAD) * PAD;
        // exact, so growing doesn't leave an unwiped copy behind
        let mut padded = Zeroizing::new(Vec::with_capacity(full));
        padded.append(&mut plain);
        padded.resize(full, b' ');
        let mut doors = self.contents.doors.clone();
        doors.gone.clear();
        Outside { format: FORMAT.into(), v: VERSION, id: self.id.clone(), doors, cards: seal(&self.key, &about(&self.id, "cards"), &padded) }
    }

    /// another program wrote this file since: take its cards before writing over them
    fn catch_up(&mut self) -> Result<bool> {
        let on_disk = match read_file(&self.path) {
            Ok(o) => o,
            Err(Error::None) => return Ok(false),
            Err(e) => return Err(e),
        };
        if on_disk.cards == self.seen {
            return Ok(false);
        }
        if on_disk.id != self.id {
            return Err(Error::Different);
        }
        self.contents = self.contents.merge(&on_disk.contents(&self.key)?);
        self.seen = on_disk.cards;
        Ok(true)
    }
    /// true if another program had changed the file
    pub fn refresh(&mut self) -> Result<bool> {
        self.catch_up()
    }

    fn write(&mut self) -> Result<()> {
        let o = self.outside();
        put(&self.path, &serde_json::to_vec(&o).expect("plain data"))?;
        self.seen = o.cards;
        Ok(())
    }

    /// the whole vault as another device takes it: sealed, as on disk
    pub fn export(&self) -> Vec<u8> {
        serde_json::to_vec(&self.outside()).expect("plain data")
    }

    /// take another copy's changes, without writing to it
    pub fn take(&mut self, other: &Outside) -> Result<Merged> {
        if other.id != self.id {
            return Err(Error::Different);
        }
        self.catch_up()?;
        let theirs = other.contents(&self.key)?;
        let both = self.contents.merge(&theirs);
        let m = Merged { taken: changes(&self.contents, &both), given: changes(&theirs, &both) };
        if both != self.contents {
            self.contents = both;
            self.write()?;
        }
        Ok(m)
    }

    /// this copy and the one at `path` become the same, both ways
    pub fn sync(&mut self, path: &Path) -> Result<Merged> {
        let other = match read_file(path) {
            Ok(o) => o,
            Err(Error::None) => {
                self.refresh()?;
                put(path, &self.export())?;
                return Ok(Merged { taken: 0, given: self.contents.cards.len() });
            }
            Err(e) => return Err(e),
        };
        let m = self.take(&other)?;
        if other.contents(&self.key)? != self.contents {
            put(path, &self.export())?;
        }
        Ok(m)
    }
}

/// whole or not at all: written beside it, pushed to the disk, then put in its place
pub(crate) fn put(path: &Path, bytes: &[u8]) -> Result<()> {
    if let Some(d) = path.parent() {
        fs::create_dir_all(d).map_err(io(d))?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(format!(".{}.new", &random_id()[..8]));
    let tmp = PathBuf::from(tmp);
    let done = (|| {
        let mut f = fs::File::create(&tmp)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            // a drive that has no such permissions says so; the seal is what protects it there
            let _ = f.set_permissions(fs::Permissions::from_mode(0o600));
        }
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, path)
    })();
    done.map_err(|e| {
        let _ = fs::remove_file(&tmp);
        io(path)(e)
    })
}
