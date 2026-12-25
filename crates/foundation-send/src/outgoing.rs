//! The sending side: prepare-upload, then each file in turn, to a pinned device.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use bytes::Bytes;
use http_body_util::{BodyExt, StreamBody};
use hyper::body::Frame;
use hyper::{Method, StatusCode};
use tokio::io::AsyncReadExt;

use crate::client::{self, Body, Conn};
use crate::wire::{self, FileDto, PrepareUploadDto, PrepareUploadReply};
use crate::{
    now_ms, random_hex, Device, Direction, Error, Inner, Item, OutSide, Outgoing, Peer, Side, Slot,
    State, Transfer,
};

/// Text up to this size travels in `preview` (no upload); longer text is sent as a .txt file.
const TEXT_INLINE: usize = 256 * 1024;
/// Files up to this size carry a SHA-256 for the receiver to check.
const HASH_LIMIT: u64 = 256 * 1024 * 1024;
const CONNECT: Duration = Duration::from_secs(5);
const ASK_WAIT: Duration = Duration::from_secs(130);
const IDLE: Duration = Duration::from_secs(30);
const CHUNK: usize = 64 * 1024;

enum Source {
    File(PathBuf),
    Bytes(Bytes),
    Text,
}

struct Part {
    item: Item,
    source: Source,
}

impl Part {
    fn is_text(&self) -> bool {
        matches!(self.source, Source::Text)
    }
}

pub(crate) async fn send(
    inner: &Arc<Inner>,
    to: &str,
    items: Vec<Outgoing>,
) -> Result<String, Error> {
    let device = inner.device(to).ok_or(Error::UnknownDevice)?;
    if !device.encrypted {
        return Err(Error::NotEncrypted);
    }
    if device.fingerprint == inner.fingerprint() {
        return Err(Error::Itself);
    }
    if items.is_empty() {
        return Err(Error::Nothing);
    }
    let mut parts = Vec::new();
    for o in items {
        parts.push(part(o).await?);
    }
    let total = parts
        .iter()
        .filter(|p| !p.is_text())
        .map(|p| p.item.size)
        .sum();
    let id = random_hex(16);
    inner.push_slot(Slot {
        t: Transfer {
            id: id.clone(),
            direction: Direction::Out,
            peer: Peer {
                fingerprint: device.fingerprint.clone(),
                alias: device.alias.clone(),
                device_type: device.device_type,
            },
            items: parts.iter().map(|p| p.item.clone()).collect(),
            state: State::Waiting,
            sent: 0,
            total,
            error: None,
            saved_to: Vec::new(),
            at: now_ms(),
        },
        side: Side::Out(OutSide {
            addr: device.addr,
            fingerprint: device.fingerprint.clone(),
            session: None,
            task: None,
        }),
    });
    let task = tokio::spawn(run(inner.clone(), id.clone(), device, parts));
    inner.with_slot(&id, |s| {
        if let Side::Out(o) = &mut s.side {
            o.task = Some(task.abort_handle());
        }
    });
    Ok(id)
}

async fn part(o: Outgoing) -> Result<Part, Error> {
    let id = random_hex(8);
    Ok(match o {
        Outgoing::File { path } => {
            let meta = tokio::fs::metadata(&path).await?;
            if !meta.is_file() {
                return Err(Error::NotAFile(path.display().to_string()));
            }
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "file".into());
            let mime = mime_guess::from_path(&path)
                .first_or_octet_stream()
                .essence_str()
                .to_string();
            Part {
                item: Item {
                    id,
                    name,
                    size: meta.len(),
                    mime,
                    text: None,
                    saved: None,
                },
                source: Source::File(path),
            }
        }
        Outgoing::Bytes { name, mime, bytes } => {
            let mime = if mime.is_empty() {
                mime_guess::from_path(&name)
                    .first_or_octet_stream()
                    .essence_str()
                    .to_string()
            } else {
                mime
            };
            let item = Item {
                id,
                name,
                size: bytes.len() as u64,
                mime,
                text: None,
                saved: None,
            };
            Part {
                item,
                source: Source::Bytes(Bytes::from(bytes)),
            }
        }
        Outgoing::Text { text } if text.len() <= TEXT_INLINE => {
            let item = Item {
                name: format!("{id}.txt"),
                id,
                size: text.len() as u64,
                mime: "text/plain".into(),
                text: Some(text),
                saved: None,
            };
            Part {
                item,
                source: Source::Text,
            }
        }
        Outgoing::Text { text } => {
            let item = Item {
                name: format!("{id}.txt"),
                id,
                size: text.len() as u64,
                mime: "text/plain".into(),
                text: None,
                saved: None,
            };
            Part {
                item,
                source: Source::Bytes(Bytes::from(text.into_bytes())),
            }
        }
    })
}

enum Outcome {
    Done,
    Declined,
}

async fn run(inner: Arc<Inner>, id: String, device: Device, parts: Vec<Part>) {
    match deliver(&inner, &id, &device, &parts).await {
        Ok(Outcome::Done) => inner.finish(&id, State::Done, None),
        Ok(Outcome::Declined) => inner.finish(&id, State::Declined, None),
        Err(e) => {
            log::info!("sending to {} failed: {e}", device.alias);
            inner.finish(&id, State::Failed, Some(e.to_string()));
        }
    }
}

async fn connect(inner: &Inner, device: &Device) -> Result<Conn, Error> {
    tokio::time::timeout(
        CONNECT,
        client::connect(&inner.mat, device.addr, Some(&device.fingerprint)),
    )
    .await
    .map_err(|_| Error::NoAnswer)?
}

fn prepare_body(inner: &Inner, parts: &[Part], hashes: Vec<Option<String>>) -> PrepareUploadDto {
    let files = parts
        .iter()
        .zip(hashes)
        .map(|(p, sha256)| {
            let f = FileDto {
                id: p.item.id.clone(),
                file_name: p.item.name.clone(),
                size: p.item.size,
                file_type: p.item.mime.clone(),
                sha256,
                preview: p.item.text.clone(),
                metadata: None,
            };
            (p.item.id.clone(), f)
        })
        .collect();
    PrepareUploadDto {
        info: inner.info(None),
        files,
    }
}

async fn deliver(
    inner: &Inner,
    id: &str,
    device: &Device,
    parts: &[Part],
) -> Result<Outcome, Error> {
    let mut hashes = Vec::new();
    for p in parts {
        hashes.push(match &p.source {
            Source::File(path) if p.item.size <= HASH_LIMIT => Some(hash_file(path.clone()).await?),
            Source::Bytes(b) => Some(crate::identity::sha256_hex(b)),
            _ => None,
        });
    }
    let body = prepare_body(inner, parts, hashes);

    let mut conn = connect(inner, device).await?;
    let resp = tokio::time::timeout(ASK_WAIT, conn.post_json(wire::PREPARE_UPLOAD, &body))
        .await
        .map_err(|_| Error::NoAnswer)??;
    let reply: PrepareUploadReply = match resp.status() {
        StatusCode::OK => {
            let bytes =
                tokio::time::timeout(Duration::from_secs(10), client::read_body(resp, 1 << 20))
                    .await
                    .map_err(|_| Error::NoAnswer)??;
            serde_json::from_slice(&bytes).map_err(|_| Error::BadReply)?
        }
        StatusCode::NO_CONTENT => return Ok(Outcome::Done),
        StatusCode::FORBIDDEN => return Ok(Outcome::Declined),
        StatusCode::CONFLICT => return Err(Error::Busy),
        StatusCode::UNAUTHORIZED => return Err(Error::PinRequired),
        s => return Err(Error::Refused(s.as_u16())),
    };
    drop(conn);

    // Only the files the receiver took (it may accept some), in our order.
    let accepted: Vec<(&Part, &String)> = parts
        .iter()
        .filter(|p| !p.is_text())
        .filter_map(|p| reply.files.get(&p.item.id).map(|t| (p, t)))
        .collect();
    let total = accepted.iter().map(|(p, _)| p.item.size).sum();
    let still = inner.with_slot(id, |s| {
        if s.t.state != State::Waiting {
            return false;
        }
        s.t.state = State::Moving;
        s.t.total = total;
        if let Side::Out(o) = &mut s.side {
            o.session = Some(reply.session_id.clone());
        }
        true
    });
    if still != Some(true) {
        return Ok(Outcome::Done);
    }
    inner.emit_transfer(id);

    let counter = Arc::new(AtomicU64::new(0));
    for (p, token) in accepted {
        upload(inner, id, device, &reply.session_id, p, token, &counter).await?;
    }
    Ok(Outcome::Done)
}

async fn upload(
    inner: &Inner,
    id: &str,
    device: &Device,
    session: &str,
    p: &Part,
    token: &str,
    counter: &Arc<AtomicU64>,
) -> Result<(), Error> {
    let enc = |s: &str| form_urlencoded::byte_serialize(s.as_bytes()).collect::<String>();
    let path = format!(
        "{}?sessionId={}&fileId={}&token={}",
        wire::UPLOAD,
        enc(session),
        enc(&p.item.id),
        enc(token)
    );
    let body = match &p.source {
        Source::File(path) => file_body(tokio::fs::File::open(path).await?, counter.clone()),
        Source::Bytes(b) => bytes_body(b.clone(), counter.clone()),
        Source::Text => return Ok(()),
    };
    let mut conn = connect(inner, device).await?;
    let request = conn.request(
        Method::POST,
        &path,
        "application/octet-stream",
        p.item.size,
        body,
    );
    tokio::pin!(request);

    // Report progress about ten times a second; give up if nothing moves for 30 s.
    let mut tick = tokio::time::interval(Duration::from_millis(100));
    let mut seen = counter.load(Ordering::Relaxed);
    let mut moved = Instant::now();
    let resp = loop {
        tokio::select! {
            r = &mut request => break r?,
            _ = tick.tick() => {
                let n = counter.load(Ordering::Relaxed);
                if n != seen {
                    seen = n;
                    moved = Instant::now();
                    inner.with_slot(id, |s| s.t.sent = n);
                    inner.emit_transfer(id);
                } else if moved.elapsed() > IDLE {
                    return Err(Error::Stalled);
                }
            }
        }
    };
    match resp.status() {
        s if s.is_success() => Ok(()),
        StatusCode::UNPROCESSABLE_ENTITY => Err(Error::Damaged),
        s => Err(Error::Refused(s.as_u16())),
    }
}

fn file_body(file: tokio::fs::File, counter: Arc<AtomicU64>) -> Body {
    let stream = futures_util::stream::unfold(Some(file), move |state| {
        let counter = counter.clone();
        async move {
            let mut f = state?;
            let mut buf = vec![0u8; CHUNK];
            match f.read(&mut buf).await {
                Ok(0) => None,
                Ok(n) => {
                    buf.truncate(n);
                    counter.fetch_add(n as u64, Ordering::Relaxed);
                    Some((Ok(Frame::data(Bytes::from(buf))), Some(f)))
                }
                Err(e) => Some((Err(e), None)),
            }
        }
    });
    StreamBody::new(stream).boxed()
}

fn bytes_body(bytes: Bytes, counter: Arc<AtomicU64>) -> Body {
    let stream = futures_util::stream::unfold(bytes, move |mut rest| {
        let counter = counter.clone();
        async move {
            if rest.is_empty() {
                return None;
            }
            let chunk = rest.split_to(rest.len().min(CHUNK));
            counter.fetch_add(chunk.len() as u64, Ordering::Relaxed);
            Some((Ok::<_, std::io::Error>(Frame::data(chunk)), rest))
        }
    });
    StreamBody::new(stream).boxed()
}

async fn hash_file(path: PathBuf) -> Result<String, Error> {
    tokio::task::spawn_blocking(move || -> std::io::Result<String> {
        use std::io::Read;
        let mut f = std::fs::File::open(path)?;
        let mut ctx = ring::digest::Context::new(&ring::digest::SHA256);
        let mut buf = vec![0u8; 256 * 1024];
        loop {
            let n = f.read(&mut buf)?;
            if n == 0 {
                break;
            }
            ctx.update(&buf[..n]);
        }
        Ok(hex::encode(ctx.finish().as_ref()))
    })
    .await
    .map_err(|e| Error::Io(std::io::Error::other(e)))?
    .map_err(Error::Io)
}

/// Stops an outgoing transfer. The receiver is told first (if it gave a session), so it sees a
/// cancel rather than a broken upload; then the bytes stop.
pub(crate) async fn cancel(inner: &Inner, id: &str) {
    let found = inner.with_slot(id, |s| {
        if !s.t.state.is_active() {
            return None;
        }
        s.t.state = State::Cancelled;
        let Side::Out(o) = &mut s.side else {
            return None;
        };
        Some((
            o.addr,
            o.fingerprint.clone(),
            o.session.clone(),
            o.task.take(),
        ))
    });
    let Some(Some((addr, fp, session, task))) = found else {
        return;
    };
    inner.emit_transfer(id);
    if let Some(session) = session {
        let path = format!(
            "{}?sessionId={}",
            wire::CANCEL,
            form_urlencoded::byte_serialize(session.as_bytes()).collect::<String>()
        );
        let tell = async {
            let mut conn = client::connect(&inner.mat, addr, Some(&fp)).await?;
            conn.post_empty(&path).await.map(|_| ())
        };
        if let Err(e) = tokio::time::timeout(Duration::from_secs(3), tell)
            .await
            .unwrap_or(Err(Error::NoAnswer))
        {
            log::debug!("couldn't tell {addr} about the cancel: {e}");
        }
    }
    if let Some(t) = task {
        t.abort();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Config, DeviceType, Engine};

    #[tokio::test]
    async fn prepare_upload_body_uses_localsend_names() {
        let dir = tempfile::tempdir().unwrap();
        let cfg = Config {
            alias: "Office PC".into(),
            device_model: Some("Windows".into()),
            device_type: DeviceType::Desktop,
            port: 53317,
            identity_dir: dir.path().join("id"),
            save_dir: dir.path().join("in"),
            version: "0.3.0".into(),
            multicast: false,
        };
        let engine = Engine::new(cfg, std::sync::Arc::new(|_| {})).unwrap();
        let text = part(Outgoing::Text {
            text: "hello".into(),
        })
        .await
        .unwrap();
        let bytes = part(Outgoing::Bytes {
            name: "a.png".into(),
            mime: String::new(),
            bytes: vec![1, 2, 3],
        })
        .await
        .unwrap();
        let (tid, bid) = (text.item.id.clone(), bytes.item.id.clone());
        let body = prepare_body(&engine.inner, &[text, bytes], vec![None, Some("ab".into())]);
        let v = serde_json::to_value(&body).unwrap();
        let info = &v["info"];
        assert_eq!(info["alias"], "Office PC");
        assert_eq!(info["version"], "2.1");
        assert_eq!(info["deviceModel"], "Windows");
        assert_eq!(info["deviceType"], "desktop");
        assert_eq!(info["fingerprint"], engine.identity().fingerprint.as_str());
        assert_eq!(info["port"], 53317);
        assert_eq!(info["protocol"], "https");
        assert_eq!(info["download"], false);
        assert_eq!(info["foundation"], "0.3.0");
        assert!(info.get("announce").is_none());
        let t = &v["files"][&tid];
        assert_eq!(t["id"], tid.as_str());
        assert_eq!(t["fileName"], format!("{tid}.txt"));
        assert_eq!(t["size"], 5);
        assert_eq!(t["fileType"], "text/plain");
        assert_eq!(t["preview"], "hello");
        assert!(t["sha256"].is_null());
        let b = &v["files"][&bid];
        assert_eq!(b["fileName"], "a.png");
        assert_eq!(b["fileType"], "image/png");
        assert_eq!(b["sha256"], "ab");
        assert!(b["preview"].is_null());
        // and it reads back as LocalSend's shape
        let back: PrepareUploadDto = serde_json::from_value(v).unwrap();
        assert!(back.files.iter().any(|(_, f)| f.is_text()));
    }
}
