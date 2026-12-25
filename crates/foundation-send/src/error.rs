use serde::{Serialize, Serializer};

/// What went wrong, in words a person can read (they are shown as they are).
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("That device didn't answer")]
    NoAnswer,
    #[error("That device's certificate has changed — it isn't the device you found")]
    CertificateChanged,
    #[error("That's this device")]
    Itself,
    #[error("That device isn't in the list any more — look around again")]
    UnknownDevice,
    #[error(
        "That device has encryption turned off (not encrypted), so Foundation won't send to it"
    )]
    NotEncrypted,
    #[error("That device is busy with another transfer")]
    Busy,
    #[error("That device asks for a PIN, which Foundation doesn't support yet")]
    PinRequired,
    #[error("That device refused (it answered {0})")]
    Refused(u16),
    #[error("A file arrived damaged on the other side (its checksum didn't match)")]
    Damaged,
    #[error("That device answered with something Foundation doesn't understand")]
    BadReply,
    #[error("The other device stopped responding")]
    Stalled,
    #[error("There's nothing to send")]
    Nothing,
    #[error("{0} isn't a file Foundation can send")]
    NotAFile(String),
    #[error("That transfer isn't waiting for an answer")]
    NoSuchTransfer,
    #[error("Couldn't listen on port {port} or the three after it: {why}")]
    Listen { port: u16, why: String },
    #[error("This device's identity couldn't be loaded or made: {0}")]
    Identity(String),
    #[error("Couldn't read or write a file: {0}")]
    Io(#[from] std::io::Error),
    #[error("The secure connection failed: {0}")]
    Tls(String),
    #[error("{0}")]
    Tailscale(String),
    #[error("Not available on this device")]
    NotAvailable,
}

/// Serialized as its message, so a Tauri command can return it as is.
impl Serialize for Error {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
