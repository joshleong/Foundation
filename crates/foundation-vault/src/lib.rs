//! The clipboard's vault (docs/vault.md).
//!
//! One file holds the cards, sealed with a random key. That key is kept only inside doors: each way
//! in (a recovery key, a passkey, a tune on one computer) holds its own sealed copy of it. The file
//! carries the doors that are strong enough to travel; the tune, and the email's code, are doors of
//! one computer and stay on it (`here`), tied to a secret its system keeps.

mod code;
mod crypt;
mod file;
pub mod here;
mod model;

pub use crypt::Key;
pub use file::{put, read_file, set_aside, Merged, NewRecovery, Outside, PasskeyDoor, Vault};
pub use model::{Card, Earlier, Field, Kind, Stamp};

use std::path::PathBuf;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("There is no vault here.")]
    None,
    #[error("There is already a vault here.")]
    Already,
    #[error("That didn't open it.")]
    Refused,
    #[error("That code has a slip in it: check it against the original.")]
    Slip,
    #[error("The vault's file is damaged.")]
    Damaged,
    #[error("This vault was made by a newer Foundation. Update this one to open it.")]
    Newer,
    #[error("That is a different vault.")]
    Different,
    #[error("Wait {0} s before the next try.")]
    Wait(u64),
    #[error("Too many wrong tunes. Open it another way, then set a new one.")]
    Shut,
    #[error("A tune has 6 to 12 notes.")]
    Tune,
    #[error("That isn't set up on this computer.")]
    NotHere,
    #[error("This computer can't keep a secret for the vault, so it can't have a tune.")]
    NoKeeper,
    #[error("No such card.")]
    NoCard,
    #[error("{0}")]
    Card(&'static str),
    #[error("{}: {source}", path.display())]
    Io { path: PathBuf, source: std::io::Error },
}
pub type Result<T> = std::result::Result<T, Error>;

pub(crate) fn io(path: &std::path::Path) -> impl FnOnce(std::io::Error) -> Error + '_ {
    move |source| Error::Io { path: path.to_path_buf(), source }
}

pub(crate) fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
