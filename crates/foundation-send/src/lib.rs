//! Foundation Send: files, photos and text between devices over the LocalSend protocol v2.2.
//!
//! Implemented from the published spec (github.com/localsend/protocol); none of LocalSend's code
//! is used. The design and the rules it keeps are in `docs/send.md`.

mod client;
mod discovery;
mod error;
mod identity;
mod names;
mod outgoing;
mod server;
mod tailnet;
mod tls;
mod types;
mod wire;

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tokio::sync::oneshot;

pub use discovery::{private_v4, tailnet_v4};
pub use error::Error;
pub use tailnet::tailnet_peers;
pub use types::*;
pub use wire::DEFAULT_PORT;

use identity::Material;
use wire::InfoDto;

/// How long a probe (one `register`) may take: connect, handshake and reply.
const PROBE_TIMEOUT: Duration = Duration::from_millis(1500);
/// How many transfers `transfers()` keeps and returns.
const KEEP_TRANSFERS: usize = 50;

/// The engine. Cheap to clone; every clone is the same engine.
#[derive(Clone)]
pub struct Engine {
    inner: Arc<Inner>,
}

pub(crate) struct Inner {
    pub cfg: Config,
    pub mat: Material,
    on_event: Arc<dyn Fn(Event) + Send + Sync>,
    /// The port announced: the one bound while receiving, else the configured one.
    port: AtomicU16,
    receiving: AtomicBool,
    devices: Mutex<HashMap<String, Known>>,
    transfers: Mutex<Vec<Slot>>,
    running: tokio::sync::Mutex<Option<Running>>,
    last_announce: Mutex<Option<Instant>>,
    /// Choosing a free final name and renaming into it happen under this lock.
    pub finalize: tokio::sync::Mutex<()>,
}

struct Known {
    device: Device,
    /// Seen through a TLS handshake (its fingerprint is proven), not just claimed in a body.
    verified: bool,
}

struct Running {
    server: server::ServerHandle,
    multicast: Option<tokio::task::JoinHandle<()>>,
}

/// A transfer and what the engine needs to drive it.
pub(crate) struct Slot {
    pub t: Transfer,
    pub side: Side,
}

pub(crate) enum Side {
    Out(OutSide),
    In(InSide),
}

pub(crate) struct OutSide {
    pub addr: SocketAddr,
    pub fingerprint: String,
    pub session: Option<String>,
    pub task: Option<tokio::task::AbortHandle>,
}

pub(crate) struct InSide {
    pub session: String,
    /// The IP that asked; uploads and cancel must come from it.
    pub caller: IpAddr,
    pub answer: Option<oneshot::Sender<Answer>>,
    pub files: Vec<InFile>,
    /// Set when the transfer ends early; uploads in flight stop and remove their part files.
    pub stop: Arc<AtomicBool>,
}

pub(crate) struct InFile {
    pub id: String,
    /// Index into `Transfer::items`.
    pub item: usize,
    pub name: String,
    pub size: u64,
    pub sha256: Option<String>,
    pub token: String,
    pub status: FileStatus,
    pub part: Option<PathBuf>,
    pub received: u64,
}

#[derive(PartialEq, Eq, Clone, Copy, Debug)]
pub(crate) enum FileStatus {
    Waiting,
    Receiving,
    Done,
}

#[derive(Debug)]
pub(crate) enum Answer {
    Accept,
    Decline,
    Cancel,
}

pub(crate) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 128 random bits (or `bytes`), as hex.
pub(crate) fn random_hex(bytes: usize) -> String {
    use ring::rand::SecureRandom;
    let mut buf = vec![0u8; bytes];
    if ring::rand::SystemRandom::new().fill(&mut buf).is_err() {
        // The system's randomness is gone; nothing sensible can continue.
        log::error!("no system randomness");
        panic!("no system randomness");
    }
    hex::encode(buf)
}

pub(crate) fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Inner {
    pub fn emit(&self, e: Event) {
        (self.on_event)(e)
    }

    pub fn fingerprint(&self) -> &str {
        &self.mat.fingerprint
    }

    pub fn port(&self) -> u16 {
        self.port.load(Ordering::SeqCst)
    }

    pub fn is_receiving(&self) -> bool {
        self.receiving.load(Ordering::SeqCst)
    }

    /// This device's info for the wire; `announce` only in multicast messages.
    pub fn info(&self, announce: Option<bool>) -> InfoDto {
        InfoDto {
            alias: self.cfg.alias.clone(),
            version: wire::PROTOCOL_VERSION.into(),
            device_model: self.cfg.device_model.clone(),
            device_type: Some(self.cfg.device_type),
            fingerprint: self.mat.fingerprint.clone(),
            port: Some(self.port()),
            protocol: Some("https".into()),
            download: false,
            announce,
            foundation: Some(self.cfg.version.clone()),
        }
    }

    pub fn mark_announced(&self) {
        *lock(&self.last_announce) = Some(Instant::now());
    }

    /// A register arriving shortly after our announcement is most likely its answer.
    pub fn recently_announced(&self) -> bool {
        lock(&self.last_announce).is_some_and(|t| t.elapsed() < Duration::from_secs(10))
    }

    /// Records a sighting. An unverified one (a fingerprint only claimed in a body or a multicast
    /// message) never moves a verified device to another address.
    pub fn upsert(&self, device: Device, verified: bool) {
        if device.fingerprint.is_empty() || device.fingerprint == self.mat.fingerprint {
            return;
        }
        {
            let mut map = lock(&self.devices);
            if let Some(known) = map.get(&device.fingerprint) {
                if known.verified && !verified && known.device.addr.ip() != device.addr.ip() {
                    log::debug!(
                        "ignoring an unverified sighting of {} at {}",
                        device.fingerprint,
                        device.addr
                    );
                    return;
                }
            }
            let verified = verified
                || map
                    .get(&device.fingerprint)
                    .is_some_and(|k| k.verified && k.device.addr == device.addr);
            map.insert(
                device.fingerprint.clone(),
                Known {
                    device: device.clone(),
                    verified,
                },
            );
        }
        self.emit(Event::Device { device });
    }

    pub fn device(&self, fingerprint: &str) -> Option<Device> {
        lock(&self.devices)
            .get(fingerprint)
            .map(|k| k.device.clone())
    }

    pub fn transfers(&self) -> MutexGuard<'_, Vec<Slot>> {
        lock(&self.transfers)
    }

    /// Adds a transfer (newest last), dropping the oldest finished ones past the cap.
    pub fn push_slot(&self, slot: Slot) {
        self.push_slot_if(slot, |_| true);
    }

    /// Adds an incoming transfer unless another one is active (one at a time, as LocalSend).
    pub fn push_incoming(&self, slot: Slot) -> bool {
        self.push_slot_if(slot, |ts| {
            !ts.iter()
                .any(|s| matches!(s.side, Side::In(_)) && s.t.state.is_active())
        })
    }

    fn push_slot_if(&self, slot: Slot, ok: impl FnOnce(&[Slot]) -> bool) -> bool {
        let t = slot.t.clone();
        {
            let mut ts = self.transfers();
            if !ok(&ts) {
                return false;
            }
            ts.push(slot);
            while ts.len() > KEEP_TRANSFERS {
                match ts.iter().position(|s| !s.t.state.is_active()) {
                    Some(i) => {
                        ts.remove(i);
                    }
                    None => break,
                }
            }
        }
        self.emit(Event::Transfer { transfer: t });
        true
    }

    /// Runs `f` on one transfer under the lock; doesn't emit.
    pub fn with_slot<R>(&self, id: &str, f: impl FnOnce(&mut Slot) -> R) -> Option<R> {
        let mut ts = self.transfers();
        ts.iter_mut().find(|s| s.t.id == id).map(f)
    }

    /// Emits the transfer's current state.
    pub fn emit_transfer(&self, id: &str) {
        let t = self.with_slot(id, |s| s.t.clone());
        if let Some(transfer) = t {
            self.emit(Event::Transfer { transfer });
        }
    }

    /// Moves an active transfer to a final state (a cancelled one stays cancelled) and emits.
    pub fn finish(&self, id: &str, state: State, error: Option<String>) {
        let changed = self.with_slot(id, |s| {
            if !s.t.state.is_active() {
                return false;
            }
            s.t.state = state;
            s.t.error = error;
            if state == State::Done {
                s.t.sent = s.t.total;
            }
            true
        });
        if changed == Some(true) {
            self.emit_transfer(id);
        }
    }

    /// Ends an incoming transfer early: stops its uploads and removes their part files.
    pub fn end_incoming(&self, id: &str, state: State, error: Option<String>) -> bool {
        let parts = self.with_slot(id, |s| {
            if !s.t.state.is_active() {
                return None;
            }
            s.t.state = state;
            s.t.error = error;
            let Side::In(ins) = &mut s.side else {
                return Some(Vec::new());
            };
            ins.stop.store(true, Ordering::SeqCst);
            if let Some(tx) = ins.answer.take() {
                let _ = tx.send(Answer::Cancel);
            }
            Some(
                ins.files
                    .iter()
                    .filter_map(|f| f.part.clone())
                    .collect::<Vec<_>>(),
            )
        });
        match parts.flatten() {
            Some(parts) => {
                for p in parts {
                    // Best effort: an upload still writing removes its own part when it sees `stop`.
                    let _ = std::fs::remove_file(p);
                }
                self.emit_transfer(id);
                true
            }
            None => false,
        }
    }
}

impl Engine {
    /// Loads this device's identity, or makes one on first use. Doesn't listen.
    pub fn new(cfg: Config, on_event: Arc<dyn Fn(Event) + Send + Sync>) -> Result<Engine, Error> {
        let mat = identity::load_or_create(&cfg.identity_dir)?;
        Ok(Engine {
            inner: Arc::new(Inner {
                port: AtomicU16::new(cfg.port),
                cfg,
                mat,
                on_event,
                receiving: AtomicBool::new(false),
                devices: Mutex::new(HashMap::new()),
                transfers: Mutex::new(Vec::new()),
                running: tokio::sync::Mutex::new(None),
                last_announce: Mutex::new(None),
                finalize: tokio::sync::Mutex::new(()),
            }),
        })
    }

    pub fn identity(&self) -> Identity {
        let c = &self.inner.cfg;
        Identity {
            fingerprint: self.inner.mat.fingerprint.clone(),
            alias: c.alias.clone(),
            device_model: c.device_model.clone(),
            device_type: c.device_type,
            port: self.inner.port(),
        }
    }

    /// Listens on 0.0.0.0:port over TLS (or one of the next three ports) and, with multicast on,
    /// joins the multicast group and announces this device.
    pub async fn start_receiving(&self) -> Result<(), Error> {
        let inner = &self.inner;
        let mut running = inner.running.lock().await;
        if running.is_some() {
            return Ok(());
        }
        tokio::fs::create_dir_all(&inner.cfg.save_dir).await?;
        let (listener, port) = server::bind(inner.cfg.port).await?;
        inner.port.store(port, Ordering::SeqCst);
        let server = server::spawn(inner.clone(), listener)?;
        let multicast = if inner.cfg.multicast {
            match discovery::listener_socket() {
                Ok(sock) => Some(tokio::spawn(discovery::listen(inner.clone(), sock, true))),
                Err(e) => {
                    log::warn!("multicast unavailable ({e}); devices can still be found by scan");
                    None
                }
            }
        } else {
            None
        };
        *running = Some(Running { server, multicast });
        inner.receiving.store(true, Ordering::SeqCst);
        drop(running);
        log::info!("receiving on port {port}");
        inner.emit(Event::Receiving { on: true });
        if inner.cfg.multicast {
            discovery::announce(inner, true).await;
        }
        Ok(())
    }

    /// Stops listening; incoming transfers in flight become cancelled.
    pub async fn stop_receiving(&self) {
        let inner = &self.inner;
        let mut running = inner.running.lock().await;
        let Some(r) = running.take() else { return };
        inner.receiving.store(false, Ordering::SeqCst);
        r.server.stop().await;
        if let Some(m) = r.multicast {
            m.abort();
            let _ = m.await;
        }
        inner.port.store(inner.cfg.port, Ordering::SeqCst);
        drop(running);
        let active: Vec<String> = inner
            .transfers()
            .iter()
            .filter(|s| matches!(s.side, Side::In(_)) && s.t.state.is_active())
            .map(|s| s.t.id.clone())
            .collect();
        for id in active {
            inner.end_incoming(&id, State::Cancelled, None);
        }
        log::info!("stopped receiving");
        inner.emit(Event::Receiving { on: false });
    }

    pub fn receiving(&self) -> bool {
        self.inner.is_receiving()
    }

    /// Multicast announcement (listening ~8 s for answers), a scan of each private /24 this device
    /// is on, and a probe of every `extra` address. Devices are reported as they are found.
    pub async fn look_around(&self, extra: Vec<(SocketAddr, FoundBy)>) {
        let inner = &self.inner;
        let multicast = async {
            if inner.cfg.multicast {
                discovery::look_multicast(inner).await;
            }
        };
        let extras =
            futures_util::future::join_all(extra.into_iter().map(|(addr, by)| async move {
                if let Err(e) = discovery::probe(inner, addr, by, PROBE_TIMEOUT).await {
                    log::debug!("probe {addr}: {e}");
                }
            }));
        let mine = discovery::local_v4();
        let looked = discovery::Looked::new(&mine);
        looked.tell(inner, false);
        tokio::join!(multicast, discovery::scan(inner, &mine, &looked), extras);
        looked.tell(inner, true);
    }

    /// Introduces this device to one address (`POST /register` over HTTPS) and lists what answers.
    pub async fn probe(&self, addr: SocketAddr, found_by: FoundBy) -> Result<Device, Error> {
        discovery::probe(&self.inner, addr, found_by, PROBE_TIMEOUT).await
    }

    /// Devices seen, most recently seen first.
    pub fn devices(&self) -> Vec<Device> {
        let mut v: Vec<Device> = lock(&self.inner.devices)
            .values()
            .map(|k| k.device.clone())
            .collect();
        v.sort_by_key(|d| std::cmp::Reverse(d.last_seen));
        v
    }

    /// Starts sending to a device found earlier. Returns the transfer id once it exists (waiting);
    /// the rest is reported by `Event::Transfer`.
    pub async fn send(&self, to: &str, items: Vec<Outgoing>) -> Result<String, Error> {
        outgoing::send(&self.inner, to, items).await
    }

    /// Accepts or declines an incoming transfer that is asking.
    pub fn answer(&self, transfer: &str, accept: bool) -> Result<(), Error> {
        let tx = self
            .inner
            .with_slot(transfer, |s| match &mut s.side {
                Side::In(ins) if s.t.state == State::Asking => ins.answer.take(),
                _ => None,
            })
            .flatten()
            .ok_or(Error::NoSuchTransfer)?;
        tx.send(if accept {
            Answer::Accept
        } else {
            Answer::Decline
        })
        .map_err(|_| Error::NoSuchTransfer)
    }

    /// Cancels a transfer in either direction.
    pub async fn cancel(&self, transfer: &str) {
        let inner = &self.inner;
        let is_in = inner.with_slot(transfer, |s| matches!(s.side, Side::In(_)));
        match is_in {
            Some(true) => {
                inner.end_incoming(transfer, State::Cancelled, None);
            }
            Some(false) => outgoing::cancel(inner, transfer).await,
            None => {}
        }
    }

    /// Transfers, newest first (at most 50).
    pub fn transfers(&self) -> Vec<Transfer> {
        self.inner
            .transfers()
            .iter()
            .rev()
            .take(KEEP_TRANSFERS)
            .map(|s| s.t.clone())
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn engine(dir: &std::path::Path) -> Engine {
        let cfg = Config {
            alias: "Josh's MacBook".into(),
            device_model: None,
            device_type: DeviceType::Mobile,
            port: 53317,
            identity_dir: dir.join("id"),
            save_dir: dir.join("in"),
            version: "0.3.0".into(),
            multicast: false,
        };
        Engine::new(cfg, Arc::new(|_| {})).unwrap()
    }

    /// The multicast announcement and its answer, and the register body, field for field.
    #[test]
    fn announcement_and_register_bodies() {
        let dir = tempfile::tempdir().unwrap();
        let e = engine(dir.path());
        let fp = e.identity().fingerprint;
        let announce = serde_json::to_value(e.inner.info(Some(true))).unwrap();
        assert_eq!(
            announce,
            serde_json::json!({
                "alias": "Josh's MacBook", "version": "2.1", "deviceModel": null, "deviceType": "mobile",
                "fingerprint": fp, "port": 53317, "protocol": "https", "download": false, "announce": true,
                "foundation": "0.3.0"
            })
        );
        let answer = serde_json::to_value(e.inner.info(Some(false))).unwrap();
        assert_eq!(answer["announce"], false);
        let register = serde_json::to_value(e.inner.info(None)).unwrap();
        let keys: Vec<&str> = register
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        let mut want = vec![
            "alias",
            "version",
            "deviceModel",
            "deviceType",
            "fingerprint",
            "port",
            "protocol",
            "download",
            "foundation",
        ];
        want.sort();
        assert_eq!(keys, want);
    }

    #[test]
    fn events_and_types_serialize_for_the_page() {
        let ev = Event::Receiving { on: true };
        assert_eq!(
            serde_json::to_value(ev).unwrap(),
            serde_json::json!({"kind": "receiving", "on": true})
        );
        let ev = Event::DeviceGone {
            fingerprint: "x".into(),
        };
        assert_eq!(
            serde_json::to_value(ev).unwrap(),
            serde_json::json!({"kind": "deviceGone", "fingerprint": "x"})
        );
        let item = Item {
            id: "1".into(),
            name: "a".into(),
            size: 1,
            mime: "m".into(),
            text: None,
            saved: None,
        };
        let v = serde_json::to_value(item).unwrap();
        assert!(v.get("saved").is_some());
        assert_eq!(serde_json::to_value(State::Asking).unwrap(), "asking");
        assert_eq!(serde_json::to_value(FoundBy::Tailnet).unwrap(), "tailnet");
        assert_eq!(serde_json::to_value(Direction::In).unwrap(), "in");
        assert_eq!(
            serde_json::to_value(Error::NoAnswer).unwrap(),
            "That device didn't answer"
        );
    }
}
