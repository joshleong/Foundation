//! Finding devices: multicast announcements, a scan of the local /24s, and single probes.
//! Everything found is only a suggestion (docs/send.md rule 4).

use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use socket2::{Domain, Protocol, SockRef, Socket, Type};
use tokio::net::{TcpStream, UdpSocket};

use crate::wire::{self, InfoDto};
use crate::{
    client, now_ms, server, Device, DeviceType, Error, Event, FoundBy, Inner, PROBE_TIMEOUT,
};

const SCAN_TIMEOUT: Duration = Duration::from_millis(600);
const SCAN_PARALLEL: usize = 48;
/// A scan says how far it is once for this many addresses.
const TELL_EVERY: u32 = 12;
/// How long Look around listens for multicast answers when this device isn't receiving.
const LISTEN_FOR: Duration = Duration::from_secs(8);

/// 10/8, 172.16/12, 192.168/16.
pub fn private_v4(ip: Ipv4Addr) -> bool {
    ip.is_private()
}

/// Tailscale's range, 100.64/10.
pub fn tailnet_v4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 100 && (o[1] & 0xc0) == 64
}

/// This device's IPv4 addresses on interfaces that are up, without loopback.
pub(crate) fn local_v4() -> Vec<Ipv4Addr> {
    let Ok(ifaces) = if_addrs::get_if_addrs() else {
        return Vec::new();
    };
    let mut out: Vec<Ipv4Addr> = ifaces
        .into_iter()
        .filter(|i| !i.is_loopback())
        .filter(|i| {
            !matches!(
                i.oper_status,
                if_addrs::IfOperStatus::Down | if_addrs::IfOperStatus::NotPresent
            )
        })
        .filter_map(|i| match i.ip() {
            IpAddr::V4(v4) => Some(v4),
            IpAddr::V6(_) => None,
        })
        .collect();
    out.sort();
    out.dedup();
    out
}

/// `POST /register` to one address over HTTPS. The device's fingerprint is the certificate it
/// presents (the body's is ignored, as the spec says for HTTPS).
pub(crate) async fn probe(
    inner: &Inner,
    addr: SocketAddr,
    found_by: FoundBy,
    limit: Duration,
) -> Result<Device, Error> {
    let attempt = async {
        let mut conn = client::connect(&inner.mat, addr, None).await?;
        if conn.fingerprint == inner.fingerprint() {
            return Err(Error::Itself);
        }
        let resp = conn.post_json(wire::REGISTER, &inner.info(None)).await?;
        if !resp.status().is_success() {
            return Err(Error::Refused(resp.status().as_u16()));
        }
        let fingerprint = conn.fingerprint.clone();
        let body = client::read_body(resp, 64 * 1024).await?;
        let info: InfoDto = serde_json::from_slice(&body).map_err(|_| Error::BadReply)?;
        Ok(Device {
            fingerprint,
            alias: info.alias,
            device_model: info.device_model,
            device_type: info.device_type.unwrap_or(DeviceType::Desktop),
            foundation: info.foundation,
            addr,
            found_by,
            encrypted: true,
            last_seen: now_ms(),
        })
    };
    let device = tokio::time::timeout(limit, attempt)
        .await
        .map_err(|_| Error::NoAnswer)??;
    inner.upsert(device.clone(), true);
    Ok(device)
}

/// The networks a scan asks: each private /24 this device is on. Never public or tailnet ranges.
pub(crate) fn networks(mine: &[Ipv4Addr]) -> Vec<[u8; 3]> {
    let mut nets: Vec<[u8; 3]> = mine
        .iter()
        .filter(|ip| private_v4(**ip))
        .map(|ip| [ip.octets()[0], ip.octets()[1], ip.octets()[2]])
        .collect();
    nets.sort();
    nets.dedup();
    nets
}

/// How far a Look around is, told as `Event::Looking`.
pub(crate) struct Looked {
    networks: Vec<String>,
    of: u32,
    asked: AtomicU32,
}

impl Looked {
    pub fn new(mine: &[Ipv4Addr]) -> Looked {
        let nets = networks(mine);
        Looked {
            of: targets(mine).len() as u32,
            networks: nets
                .iter()
                .map(|n| format!("{}.{}.{}.0/24", n[0], n[1], n[2]))
                .collect(),
            asked: AtomicU32::new(0),
        }
    }

    pub fn tell(&self, inner: &Inner, done: bool) {
        inner.emit(Event::Looking {
            asked: self.asked.load(Ordering::SeqCst),
            of: self.of,
            networks: self.networks.clone(),
            done,
        });
    }
}

/// Every other host of those networks.
fn targets(mine: &[Ipv4Addr]) -> Vec<Ipv4Addr> {
    networks(mine)
        .into_iter()
        .flat_map(|n| (1..=254u8).map(move |h| Ipv4Addr::new(n[0], n[1], n[2], h)))
        .filter(|ip| !mine.contains(ip))
        .collect()
}

/// Asks every other host of each private /24 this device is on.
pub(crate) async fn scan(inner: &Inner, mine: &[Ipv4Addr], looked: &Looked) {
    let targets = targets(mine);
    log::debug!("scanning {} addresses", targets.len());
    futures_util::stream::iter(targets)
        .for_each_concurrent(SCAN_PARALLEL, |ip| async move {
            ask(inner, IpAddr::V4(ip), wire::DEFAULT_PORT).await;
            if (looked.asked.fetch_add(1, Ordering::SeqCst) + 1).is_multiple_of(TELL_EVERY) {
                looked.tell(inner, false);
            }
        })
        .await;
}

/// One host: `port`, and where something is there, the three after it (a device whose port another
/// app holds listens on the next that is free: `server::bind`). An address that says nothing within
/// `SCAN_TIMEOUT` is empty, and is left at that.
async fn ask(inner: &Inner, ip: IpAddr, port: u16) {
    let first =
        tokio::time::timeout(SCAN_TIMEOUT, TcpStream::connect(SocketAddr::new(ip, port))).await;
    let from = match first {
        Ok(Ok(_)) => 0,
        Ok(Err(e)) if e.kind() == std::io::ErrorKind::ConnectionRefused => 1,
        _ => return,
    };
    let ports = (from..server::PORTS).filter_map(|i| port.checked_add(i));
    futures_util::future::join_all(
        ports.map(|p| probe(inner, SocketAddr::new(ip, p), FoundBy::Scan, PROBE_TIMEOUT)),
    )
    .await;
}

/// The socket that hears the multicast group: 0.0.0.0:53317, shared, joined on every interface.
pub(crate) fn listener_socket() -> std::io::Result<UdpSocket> {
    let s = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    s.set_reuse_address(true)?;
    #[cfg(all(unix, not(any(target_os = "solaris", target_os = "illumos"))))]
    s.set_reuse_port(true)?;
    s.bind(&SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, wire::MULTICAST_PORT).into())?;
    let mut joined = 0;
    for ip in local_v4() {
        match s.join_multicast_v4(&wire::MULTICAST_GROUP, &ip) {
            Ok(()) => joined += 1,
            Err(e) => log::debug!("join multicast on {ip}: {e}"),
        }
    }
    if joined == 0 {
        s.join_multicast_v4(&wire::MULTICAST_GROUP, &Ipv4Addr::UNSPECIFIED)?;
    }
    s.set_multicast_loop_v4(false)?;
    s.set_nonblocking(true)?;
    UdpSocket::from_std(s.into())
}

/// Sends this device's announcement (or, with `announce` false, an answer) on every interface.
pub(crate) async fn announce(inner: &Inner, announce: bool) {
    let msg = match serde_json::to_vec(&inner.info(Some(announce))) {
        Ok(m) => m,
        Err(_) => return,
    };
    let sock = match UdpSocket::bind(SocketAddr::from(([0, 0, 0, 0], 0))).await {
        Ok(s) => s,
        Err(e) => {
            log::warn!("multicast send socket: {e}");
            return;
        }
    };
    let _ = SockRef::from(&sock).set_multicast_loop_v4(false);
    let to = SocketAddr::from((wire::MULTICAST_GROUP, wire::MULTICAST_PORT));
    let mut ifaces = local_v4();
    if ifaces.is_empty() {
        ifaces.push(Ipv4Addr::UNSPECIFIED);
    }
    for ip in ifaces {
        if let Err(e) = SockRef::from(&sock).set_multicast_if_v4(&ip) {
            log::debug!("multicast interface {ip}: {e}");
            continue;
        }
        if let Err(e) = sock.send_to(&msg, to).await {
            log::debug!("multicast send on {ip}: {e}");
        }
    }
    inner.mark_announced();
}

/// Look around's multicast part: announce, and when not receiving, listen a while for answers
/// (without answering anyone: a device that isn't receiving answers nothing).
pub(crate) async fn look_multicast(inner: &Arc<Inner>) {
    if inner.is_receiving() {
        announce(inner, true).await;
        return;
    }
    let sock = match listener_socket() {
        Ok(s) => Some(s),
        Err(e) => {
            log::warn!("multicast unavailable ({e})");
            None
        }
    };
    announce(inner, true).await;
    if let Some(sock) = sock {
        let _ = tokio::time::timeout(LISTEN_FOR, listen(inner.clone(), sock, false)).await;
    }
}

/// Reads multicast messages. Every message lists its sender; with `respond`, an announcement is
/// answered with `POST /register` or, failing that, a multicast reply.
pub(crate) async fn listen(inner: Arc<Inner>, sock: UdpSocket, respond: bool) {
    let mut buf = vec![0u8; 64 * 1024];
    let mut answered: HashMap<String, Instant> = HashMap::new();
    let answering = Arc::new(tokio::sync::Semaphore::new(8));
    loop {
        let (n, from) = match sock.recv_from(&mut buf).await {
            Ok(x) => x,
            Err(e) => {
                log::debug!("multicast receive: {e}");
                tokio::time::sleep(Duration::from_millis(200)).await;
                continue;
            }
        };
        let Ok(msg) = serde_json::from_slice::<InfoDto>(&buf[..n]) else {
            continue;
        };
        if msg.fingerprint.is_empty() || msg.fingerprint == inner.fingerprint() {
            continue;
        }
        let addr = SocketAddr::new(from.ip(), msg.port.unwrap_or(wire::DEFAULT_PORT));
        inner.upsert(
            Device {
                fingerprint: msg.fingerprint.clone(),
                alias: msg.alias.clone(),
                device_model: msg.device_model.clone(),
                device_type: msg.device_type.unwrap_or(DeviceType::Desktop),
                foundation: msg.foundation.clone(),
                addr,
                found_by: FoundBy::Multicast,
                encrypted: msg.is_https(),
                last_seen: now_ms(),
            },
            false,
        );
        if !respond || msg.announce != Some(true) {
            continue;
        }
        answered.retain(|_, t| t.elapsed() < Duration::from_secs(2));
        if answered.contains_key(&msg.fingerprint) {
            continue;
        }
        let Ok(permit) = answering.clone().try_acquire_owned() else {
            continue;
        };
        answered.insert(msg.fingerprint.clone(), Instant::now());
        let inner = inner.clone();
        tokio::spawn(async move {
            let _permit = permit;
            let ok = msg.is_https()
                && probe(&inner, addr, FoundBy::Multicast, PROBE_TIMEOUT)
                    .await
                    .is_ok();
            if !ok {
                announce(&inner, false).await;
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inner(alias: &str, dir: &std::path::Path, port: u16) -> crate::Engine {
        let cfg = crate::Config {
            alias: alias.into(),
            device_model: None,
            device_type: DeviceType::Desktop,
            port,
            identity_dir: dir.join("id"),
            save_dir: dir.join("in"),
            version: "0.3.0".into(),
            multicast: false,
        };
        crate::Engine::new(cfg, Arc::new(|_| {})).unwrap()
    }

    #[tokio::test]
    async fn a_device_whose_port_was_taken_is_found_on_the_next() {
        // another app has the port, so the device listens on the one after it
        let other = std::net::TcpListener::bind("0.0.0.0:0").unwrap();
        let port = other.local_addr().unwrap().port();
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let device = inner("B", b.path(), port);
        device.start_receiving().await.unwrap();
        assert_ne!(device.identity().port, port);
        let me = inner("A", a.path(), 1);
        let here = IpAddr::V4(Ipv4Addr::LOCALHOST);
        ask(&me.inner, here, port).await;
        assert_eq!(me.devices()[0].fingerprint, device.identity().fingerprint);
        assert_eq!(me.devices()[0].found_by, FoundBy::Scan);
        // and where nothing holds the port at all
        drop(other);
        let me = inner("C", tempfile::tempdir().unwrap().path(), 1);
        ask(&me.inner, here, port).await;
        assert_eq!(me.devices().len(), 1);
    }

    #[test]
    fn a_scan_asks_each_private_network_once_and_never_itself() {
        let mine = [
            Ipv4Addr::new(192, 168, 1, 20),
            Ipv4Addr::new(192, 168, 1, 21),
            Ipv4Addr::new(100, 64, 0, 9),
            Ipv4Addr::new(8, 8, 8, 8),
        ];
        assert_eq!(networks(&mine), vec![[192, 168, 1]]);
        let asked = targets(&mine);
        assert_eq!(asked.len(), 252);
        assert!(asked.iter().all(|ip| private_v4(*ip) && !mine.contains(ip)));
        let looked = Looked::new(&mine);
        assert_eq!(
            (looked.of, looked.networks),
            (252, vec!["192.168.1.0/24".to_string()])
        );
    }

    #[test]
    fn ranges() {
        assert!(private_v4(Ipv4Addr::new(10, 1, 2, 3)));
        assert!(private_v4(Ipv4Addr::new(172, 16, 0, 1)));
        assert!(private_v4(Ipv4Addr::new(172, 31, 255, 1)));
        assert!(!private_v4(Ipv4Addr::new(172, 32, 0, 1)));
        assert!(private_v4(Ipv4Addr::new(192, 168, 1, 1)));
        assert!(!private_v4(Ipv4Addr::new(8, 8, 8, 8)));
        assert!(!private_v4(Ipv4Addr::new(100, 64, 0, 1)));
        assert!(tailnet_v4(Ipv4Addr::new(100, 64, 0, 1)));
        assert!(tailnet_v4(Ipv4Addr::new(100, 127, 255, 254)));
        assert!(!tailnet_v4(Ipv4Addr::new(100, 128, 0, 1)));
        assert!(!tailnet_v4(Ipv4Addr::new(100, 63, 0, 1)));
    }
}
