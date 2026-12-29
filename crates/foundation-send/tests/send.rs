//! Two engines on 127.0.0.1, multicast off, in temp folders.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use foundation_send::{
    Config, Device, DeviceType, Direction, Engine, Error, Event, FoundBy, Outgoing, State, Transfer,
};

struct Node {
    engine: Engine,
    events: Arc<Mutex<Vec<Event>>>,
    dir: tempfile::TempDir,
}

impl Node {
    fn save_dir(&self) -> PathBuf {
        self.dir.path().join("in")
    }
    fn addr(&self) -> SocketAddr {
        SocketAddr::from(([127, 0, 0, 1], self.engine.identity().port))
    }
    fn fingerprint(&self) -> String {
        self.engine.identity().fingerprint
    }
}

fn free_port() -> u16 {
    std::net::TcpListener::bind("0.0.0.0:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port()
}

fn config(alias: &str, dir: &Path, port: u16) -> Config {
    Config {
        alias: alias.into(),
        device_model: Some("Linux".into()),
        device_type: DeviceType::Desktop,
        port,
        identity_dir: dir.join("id"),
        save_dir: dir.join("in"),
        version: "0.3.0".into(),
        multicast: false,
    }
}

fn node_in(alias: &str, dir: tempfile::TempDir, port: u16) -> Node {
    let events = Arc::new(Mutex::new(Vec::new()));
    let sink = events.clone();
    let engine = Engine::new(
        config(alias, dir.path(), port),
        Arc::new(move |e| sink.lock().unwrap().push(e)),
    )
    .unwrap();
    Node {
        engine,
        events,
        dir,
    }
}

fn node(alias: &str) -> Node {
    node_in(alias, tempfile::tempdir().unwrap(), free_port())
}

async fn receiving(alias: &str) -> Node {
    let n = node(alias);
    n.engine.start_receiving().await.unwrap();
    n
}

/// Polls until `f` gives something, or fails the test after 10 s.
async fn until<T>(what: &str, mut f: impl FnMut() -> Option<T>) -> T {
    for _ in 0..1000 {
        if let Some(v) = f() {
            return v;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("timed out waiting for {what}");
}

async fn transfer_in(n: &Node, state: State) -> Transfer {
    until(&format!("an incoming transfer {state:?}"), || {
        n.engine
            .transfers()
            .into_iter()
            .find(|t| t.direction == Direction::In && t.state == state)
    })
    .await
}

async fn settled(n: &Node, id: &str) -> Transfer {
    until("the transfer to settle", || {
        n.engine
            .transfers()
            .into_iter()
            .find(|t| t.id == id && !t.state.is_active())
    })
    .await
}

fn files_in(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = match std::fs::read_dir(dir) {
        Ok(rd) => rd
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect(),
        Err(_) => Vec::new(),
    };
    v.sort();
    v
}

async fn introduce(a: &Node, b: &Node) -> Device {
    a.engine.probe(b.addr(), FoundBy::Typed).await.unwrap()
}

// 1
#[tokio::test]
async fn identity_is_made_once_and_kept() {
    let dir = tempfile::tempdir().unwrap();
    let first = Engine::new(config("A", dir.path(), 53317), Arc::new(|_| {}))
        .unwrap()
        .identity();
    let pem = std::fs::read_to_string(dir.path().join("id/identity.pem")).unwrap();
    assert!(pem.contains("BEGIN CERTIFICATE") && pem.contains("PRIVATE KEY"));
    let again = Engine::new(config("A", dir.path(), 53317), Arc::new(|_| {}))
        .unwrap()
        .identity();
    assert_eq!(first.fingerprint, again.fingerprint);
    assert_eq!(first.fingerprint.len(), 64);
    assert!(first
        .fingerprint
        .chars()
        .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));

    // The fingerprint is the SHA-256 of the certificate's DER.
    let b64: String = pem
        .split("-----BEGIN CERTIFICATE-----")
        .nth(1)
        .unwrap()
        .split("-----END CERTIFICATE-----")
        .next()
        .unwrap()
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    let der = base64_decode(&b64);
    let digest = ring_sha256(&der);
    assert_eq!(digest, first.fingerprint);

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(dir.path().join("id/identity.pem"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
    }
    let other = Engine::new(
        config("B", tempfile::tempdir().unwrap().path(), 53317),
        Arc::new(|_| {}),
    )
    .unwrap();
    assert_ne!(other.identity().fingerprint, first.fingerprint);
}

// 2
#[tokio::test]
async fn probe_is_two_way() {
    let a = node("Office PC");
    let b = receiving("Josh's iPhone").await;
    let found = introduce(&a, &b).await;
    assert_eq!(found.fingerprint, b.fingerprint());
    assert_eq!(found.alias, "Josh's iPhone");
    assert_eq!(found.foundation.as_deref(), Some("0.3.0"));
    assert_eq!(found.found_by, FoundBy::Typed);
    assert!(found.encrypted);
    assert_eq!(a.engine.devices().len(), 1);
    assert!(a
        .events
        .lock()
        .unwrap()
        .iter()
        .any(|e| matches!(e, Event::Device { device } if device.fingerprint == b.fingerprint())));
    // B recorded A, by the certificate A showed.
    let seen = until("B to record A", || {
        b.engine
            .devices()
            .into_iter()
            .find(|d| d.fingerprint == a.fingerprint())
    })
    .await;
    assert_eq!(seen.alias, "Office PC");
    assert!(b
        .events
        .lock()
        .unwrap()
        .iter()
        .any(|e| matches!(e, Event::Receiving { on: true })));
    // A device never lists itself.
    assert!(matches!(
        b.engine.probe(b.addr(), FoundBy::Typed).await,
        Err(Error::Itself)
    ));
}

// 3
#[tokio::test]
async fn text_is_done_on_accept() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    let id = a
        .engine
        .send(
            &b.fingerprint(),
            vec![Outgoing::Text {
                text: "the door code is 4711".into(),
            }],
        )
        .await
        .unwrap();
    assert_eq!(a.engine.transfers()[0].state, State::Waiting);
    let incoming = transfer_in(&b, State::Asking).await;
    assert_eq!(incoming.items.len(), 1);
    assert_eq!(
        incoming.items[0].text.as_deref(),
        Some("the door code is 4711")
    );
    assert_eq!(incoming.items[0].mime, "text/plain");
    assert_eq!(incoming.peer.fingerprint, a.fingerprint());
    b.engine.answer(&incoming.id, true).unwrap();
    assert_eq!(settled(&a, &id).await.state, State::Done);
    let got = settled(&b, &incoming.id).await;
    assert_eq!(got.state, State::Done);
    assert!(got.saved_to.is_empty() && got.items[0].saved.is_none());
    assert!(files_in(&b.save_dir()).is_empty());
    assert!(matches!(
        b.engine.answer(&incoming.id, true),
        Err(Error::NoSuchTransfer)
    ));
}

// 4
#[tokio::test]
async fn file_arrives_whole() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    let data: Vec<u8> = (0..3 * 1024 * 1024u32)
        .map(|i| (i * 7 + i / 1000) as u8)
        .collect();
    let src = a.dir.path().join("photo.jpg");
    std::fs::write(&src, &data).unwrap();
    let id = a
        .engine
        .send(&b.fingerprint(), vec![Outgoing::File { path: src }])
        .await
        .unwrap();
    let incoming = transfer_in(&b, State::Asking).await;
    assert_eq!(incoming.items[0].name, "photo.jpg");
    assert_eq!(incoming.items[0].mime, "image/jpeg");
    assert_eq!(incoming.total, data.len() as u64);
    b.engine.answer(&incoming.id, true).unwrap();
    let out = settled(&a, &id).await;
    assert_eq!(out.state, State::Done, "{:?}", out.error);
    assert_eq!(out.sent, out.total);
    assert_eq!(out.total, data.len() as u64);
    assert!(out.items[0].saved.is_none());
    let got = settled(&b, &incoming.id).await;
    assert_eq!(got.state, State::Done);
    let saved = b.save_dir().join("photo.jpg");
    assert_eq!(got.saved_to, vec![saved.clone()]);
    assert_eq!(
        got.items[0].saved.as_ref(),
        Some(&saved),
        "item.saved is the exact final path"
    );
    assert_eq!(got.sent, data.len() as u64);
    assert_eq!(std::fs::read(&saved).unwrap(), data);
    assert_eq!(files_in(&b.save_dir()), ["photo.jpg"], "no part file left");
    // progress was reported along the way
    let updates = b
        .events
        .lock()
        .unwrap()
        .iter()
        .filter(|e| matches!(e, Event::Transfer { transfer } if transfer.id == incoming.id))
        .count();
    assert!(updates >= 3);
}

// 5
#[tokio::test]
async fn decline_writes_nothing() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    let src = a.dir.path().join("notes.pdf");
    std::fs::write(&src, b"%PDF-1.4").unwrap();
    let id = a
        .engine
        .send(&b.fingerprint(), vec![Outgoing::File { path: src }])
        .await
        .unwrap();
    let incoming = transfer_in(&b, State::Asking).await;
    b.engine.answer(&incoming.id, false).unwrap();
    assert_eq!(settled(&a, &id).await.state, State::Declined);
    assert_eq!(settled(&b, &incoming.id).await.state, State::Declined);
    assert!(files_in(&b.save_dir()).is_empty());
}

// 6
#[tokio::test]
async fn a_changed_certificate_is_refused() {
    let a = node("A");
    let port = free_port();
    let b = node_in("B", tempfile::tempdir().unwrap(), port);
    b.engine.start_receiving().await.unwrap();
    let pinned = introduce(&a, &b).await.fingerprint;
    b.engine.stop_receiving().await;

    // Something else now answers at B's address, with its own certificate.
    let impostor = node_in("B", tempfile::tempdir().unwrap(), port);
    impostor.engine.start_receiving().await.unwrap();
    assert_eq!(impostor.engine.identity().port, port);
    assert_ne!(impostor.fingerprint(), pinned);

    let src = a.dir.path().join("secret.txt");
    std::fs::write(&src, b"for B only").unwrap();
    let id = a
        .engine
        .send(&pinned, vec![Outgoing::File { path: src }])
        .await
        .unwrap();
    let out = settled(&a, &id).await;
    assert_eq!(out.state, State::Failed);
    assert_eq!(
        out.error.as_deref(),
        Some(Error::CertificateChanged.to_string().as_str())
    );
    assert!(
        impostor.engine.transfers().is_empty(),
        "the impostor was never asked"
    );
    assert!(files_in(&impostor.save_dir()).is_empty());
}

// 8
#[tokio::test]
async fn hostile_names_stay_in_the_save_folder() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    let long = "n".repeat(500);
    let names = [
        "../../etc/passwd",
        "a\\b\\c.txt",
        ".hidden",
        long.as_str(),
        "",
        "photo.jpg",
        "photo.jpg",
    ];
    let items = names
        .iter()
        .map(|n| Outgoing::Bytes {
            name: n.to_string(),
            mime: "application/octet-stream".into(),
            bytes: n.as_bytes().to_vec(),
        })
        .collect();
    let id = a.engine.send(&b.fingerprint(), items).await.unwrap();
    let incoming = transfer_in(&b, State::Asking).await;
    b.engine.answer(&incoming.id, true).unwrap();
    assert_eq!(settled(&a, &id).await.state, State::Done);
    let got = settled(&b, &incoming.id).await;
    assert_eq!(got.state, State::Done);
    let saved: Vec<String> = got
        .items
        .iter()
        .map(|i| {
            i.saved
                .as_ref()
                .unwrap()
                .file_name()
                .unwrap()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    assert_eq!(
        saved,
        [
            "passwd",
            "c.txt",
            "hidden",
            "n".repeat(200).as_str(),
            "file",
            "photo.jpg",
            "photo (2).jpg"
        ]
    );
    for item in &got.items {
        assert_eq!(item.saved.as_ref().unwrap().parent().unwrap(), b.save_dir());
    }
    assert_eq!(got.saved_to.len(), 7);
    assert_eq!(
        std::fs::read(b.save_dir().join("passwd")).unwrap(),
        b"../../etc/passwd"
    );
    assert_eq!(files_in(&b.save_dir()).len(), 7);
    assert!(!b.dir.path().join("etc").exists());
}

// 9
#[tokio::test]
async fn nothing_listens_unless_receiving() {
    let a = node("A");
    let b = node("B");
    assert!(!b.engine.receiving());
    assert!(matches!(
        a.engine.probe(b.addr(), FoundBy::Typed).await,
        Err(Error::NoAnswer)
    ));
    b.engine.start_receiving().await.unwrap();
    assert!(b.engine.receiving());
    introduce(&a, &b).await;
    b.engine.stop_receiving().await;
    assert!(!b.engine.receiving());
    assert!(matches!(
        a.engine.probe(b.addr(), FoundBy::Typed).await,
        Err(Error::NoAnswer)
    ));
    std::net::TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], b.engine.identity().port)))
        .expect("the port is free again");
    assert!(b
        .events
        .lock()
        .unwrap()
        .iter()
        .any(|e| matches!(e, Event::Receiving { on: false })));
}

#[tokio::test]
async fn taken_port_moves_to_the_next() {
    let port = free_port();
    let _squatter = std::net::TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], port))).unwrap();
    let b = node_in("B", tempfile::tempdir().unwrap(), port);
    b.engine.start_receiving().await.unwrap();
    let real = b.engine.identity().port;
    assert!(real > port && real <= port + 3, "{real}");
    introduce(&node("A"), &b).await;
}

#[tokio::test]
async fn sender_cancel_while_asking_reaches_the_receiver() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    let id = a
        .engine
        .send(&b.fingerprint(), vec![Outgoing::Text { text: "hi".into() }])
        .await
        .unwrap();
    let incoming = transfer_in(&b, State::Asking).await;
    a.engine.cancel(&id).await;
    assert_eq!(settled(&a, &id).await.state, State::Cancelled);
    assert_eq!(settled(&b, &incoming.id).await.state, State::Cancelled);
}

#[tokio::test]
async fn sender_cancel_while_moving_cleans_up() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    // Big enough to still be moving when the cancel lands (sparse, and past the hashing limit).
    let src = a.dir.path().join("big.bin");
    std::fs::File::create(&src)
        .unwrap()
        .set_len(1 << 30)
        .unwrap();
    let id = a
        .engine
        .send(&b.fingerprint(), vec![Outgoing::File { path: src }])
        .await
        .unwrap();
    let incoming = transfer_in(&b, State::Asking).await;
    b.engine.answer(&incoming.id, true).unwrap();
    until("bytes to move", || {
        a.engine
            .transfers()
            .into_iter()
            .find(|t| t.id == id && t.state == State::Moving && t.sent > 0)
    })
    .await;
    a.engine.cancel(&id).await;
    assert_eq!(settled(&a, &id).await.state, State::Cancelled);
    assert_eq!(settled(&b, &incoming.id).await.state, State::Cancelled);
    until("the part file to go", || {
        files_in(&b.save_dir()).is_empty().then_some(())
    })
    .await;
}

#[tokio::test]
async fn stop_receiving_cancels_what_is_asking() {
    let a = node("A");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    let id = a
        .engine
        .send(&b.fingerprint(), vec![Outgoing::Text { text: "hi".into() }])
        .await
        .unwrap();
    let incoming = transfer_in(&b, State::Asking).await;
    b.engine.stop_receiving().await;
    assert_eq!(settled(&b, &incoming.id).await.state, State::Cancelled);
    assert_eq!(settled(&a, &id).await.state, State::Failed);
}

#[tokio::test]
async fn one_incoming_transfer_at_a_time() {
    let a = node("A");
    let c = node("C");
    let b = receiving("B").await;
    introduce(&a, &b).await;
    introduce(&c, &b).await;
    let first = a
        .engine
        .send(
            &b.fingerprint(),
            vec![Outgoing::Text { text: "one".into() }],
        )
        .await
        .unwrap();
    let asking = transfer_in(&b, State::Asking).await;
    let second = c
        .engine
        .send(
            &b.fingerprint(),
            vec![Outgoing::Text { text: "two".into() }],
        )
        .await
        .unwrap();
    let out = settled(&c, &second).await;
    assert_eq!(out.state, State::Failed);
    assert_eq!(out.error.as_deref(), Some(Error::Busy.to_string().as_str()));
    b.engine.answer(&asking.id, true).unwrap();
    assert_eq!(settled(&a, &first).await.state, State::Done);
}

#[tokio::test]
async fn send_needs_a_known_encrypted_device() {
    let a = node("A");
    assert!(matches!(
        a.engine
            .send("nobody", vec![Outgoing::Text { text: "x".into() }])
            .await,
        Err(Error::UnknownDevice)
    ));
}

#[tokio::test]
async fn look_around_probes_the_extra_addresses() {
    let a = node("A");
    let b = receiving("B").await;
    a.engine.look_around(vec![(b.addr(), FoundBy::Known)]).await;
    let d = a
        .engine
        .devices()
        .into_iter()
        .find(|d| d.fingerprint == b.fingerprint())
        .expect("B found");
    assert_eq!(d.found_by, FoundBy::Known);
    // it says how far it is as it goes, and that it is over: every address was asked by then
    let looks: Vec<(u32, u32, bool)> = a
        .events
        .lock()
        .unwrap()
        .iter()
        .filter_map(|e| match e {
            Event::Looking {
                asked, of, done, ..
            } => Some((*asked, *of, *done)),
            _ => None,
        })
        .collect();
    assert_eq!(looks.first().unwrap().0, 0);
    let (asked, of, done) = *looks.last().unwrap();
    assert!(done && asked == of);
    assert_eq!(looks.iter().filter(|l| l.2).count(), 1);
}

// --- small helpers so the identity test needs no extra crates ---

fn base64_decode(s: &str) -> Vec<u8> {
    let val = |c: u8| -> u32 {
        match c {
            b'A'..=b'Z' => (c - b'A') as u32,
            b'a'..=b'z' => (c - b'a' + 26) as u32,
            b'0'..=b'9' => (c - b'0' + 52) as u32,
            b'+' => 62,
            b'/' => 63,
            _ => 0,
        }
    };
    let bytes: Vec<u8> = s.bytes().filter(|&c| c != b'=').collect();
    let mut out = Vec::new();
    for chunk in bytes.chunks(4) {
        let mut n = 0u32;
        for (i, &c) in chunk.iter().enumerate() {
            n |= val(c) << (18 - 6 * i);
        }
        out.push((n >> 16) as u8);
        if chunk.len() > 2 {
            out.push((n >> 8) as u8);
        }
        if chunk.len() > 3 {
            out.push(n as u8);
        }
    }
    out
}

fn ring_sha256(bytes: &[u8]) -> String {
    ring::digest::digest(&ring::digest::SHA256, bytes)
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
