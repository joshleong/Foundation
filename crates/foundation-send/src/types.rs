//! The shapes the apps see: devices, transfers and the events that report them.

use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;

use serde::{Deserialize, Deserializer, Serialize};

/// What kind of device the other side says it is (LocalSend's `deviceType`).
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DeviceType {
    Mobile,
    Desktop,
    Web,
    Headless,
    Server,
}

impl DeviceType {
    /// Unknown values become `Desktop`, as LocalSend does.
    pub fn parse(s: &str) -> DeviceType {
        match s.to_ascii_lowercase().as_str() {
            "mobile" => DeviceType::Mobile,
            "web" => DeviceType::Web,
            "headless" => DeviceType::Headless,
            "server" => DeviceType::Server,
            _ => DeviceType::Desktop,
        }
    }
}

impl<'de> Deserialize<'de> for DeviceType {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let s = String::deserialize(d)?;
        Ok(DeviceType::parse(&s))
    }
}

/// How a device came to be listed.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FoundBy {
    Multicast,
    Scan,
    Tailnet,
    Known,
    Typed,
}

/// The engine's settings; see `docs/send.md`.
#[derive(Clone, Debug)]
pub struct Config {
    /// The name this device gives itself ("Josh's MacBook").
    pub alias: String,
    /// "macOS", "iPhone", ...
    pub device_model: Option<String>,
    pub device_type: DeviceType,
    /// 53317 by default; if it is taken the next three ports are tried and the real one announced.
    pub port: u16,
    /// Where `identity.pem` (key and certificate) lives; created on first use.
    pub identity_dir: PathBuf,
    /// Where received files are written.
    pub save_dir: PathBuf,
    /// Foundation's engine version, sent as the extra field `foundation`.
    pub version: String,
    /// Multicast discovery (off in tests).
    pub multicast: bool,
}

/// This device, as others see it.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Identity {
    pub fingerprint: String,
    pub alias: String,
    pub device_model: Option<String>,
    pub device_type: DeviceType,
    pub port: u16,
}

/// A device seen on the network. Being listed is only a suggestion (docs/send.md rule 4).
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub fingerprint: String,
    pub alias: String,
    pub device_model: Option<String>,
    pub device_type: DeviceType,
    /// The other side's Foundation version; `None` for a stock LocalSend app.
    pub foundation: Option<String>,
    pub addr: SocketAddr,
    pub found_by: FoundBy,
    /// False for a LocalSend device with encryption off: listed, never sent to.
    pub encrypted: bool,
    /// Unix milliseconds.
    pub last_seen: u64,
}

/// One thing in a transfer: a file, or a piece of text (`mime` text/plain, words in `text`).
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub mime: String,
    pub text: Option<String>,
    /// In: the exact path this item's file was saved to, once it is renamed into the save folder.
    /// `None` for text and for outgoing transfers.
    pub saved: Option<PathBuf>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// In: the person here has to answer.
    Asking,
    /// Out: asked, the other person hasn't answered.
    Waiting,
    Moving,
    Done,
    Declined,
    Failed,
    Cancelled,
}

impl State {
    pub fn is_active(self) -> bool {
        matches!(self, State::Asking | State::Waiting | State::Moving)
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Out,
    In,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Peer {
    pub fingerprint: String,
    pub alias: String,
    pub device_type: DeviceType,
}

/// One exchange with one device.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    pub id: String,
    pub direction: Direction,
    pub peer: Peer,
    pub items: Vec<Item>,
    pub state: State,
    /// Bytes moved so far (files only; text needs no upload).
    pub sent: u64,
    pub total: u64,
    pub error: Option<String>,
    /// In: where the files were written, in item order.
    pub saved_to: Vec<PathBuf>,
    /// Unix milliseconds when it began.
    pub at: u64,
}

/// What a person picked to send.
#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Outgoing {
    File {
        path: PathBuf,
    },
    Bytes {
        name: String,
        mime: String,
        bytes: Vec<u8>,
    },
    Text {
        text: String,
    },
}

/// What the engine reports to the app.
#[derive(Serialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Event {
    Device {
        device: Device,
    },
    /// Reserved: the engine prunes nothing itself (the UI greys out old devices).
    DeviceGone {
        fingerprint: String,
    },
    Transfer {
        transfer: Transfer,
    },
    Receiving {
        on: bool,
    },
    /// Look around, as it goes: how many addresses of this device's own networks were asked.
    Looking {
        asked: u32,
        of: u32,
        networks: Vec<String>,
        done: bool,
    },
}

/// A machine on this person's tailnet (`tailscale status --json`).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TailnetPeer {
    pub name: String,
    pub dns: Option<String>,
    pub os: Option<String>,
    pub online: bool,
    pub ip: Option<IpAddr>,
    /// This machine (tailscale's `Self`), so its tailnet address can be registered.
    pub is_self: bool,
}
