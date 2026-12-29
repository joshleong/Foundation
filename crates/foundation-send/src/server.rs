//! The receiving side: HTTPS on 0.0.0.0:port, only between start_receiving and stop_receiving.

use std::convert::Infallible;
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::body::Incoming;
use hyper::service::service_fn;
use hyper::{Method, Request, Response, StatusCode};
use hyper_util::rt::{TokioIo, TokioTimer};
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio::net::TcpListener;
use tokio::sync::oneshot;
use tokio::task::{JoinHandle, JoinSet};
use tokio_rustls::TlsAcceptor;

use crate::identity::fingerprint;
use crate::wire::{self, FileDto, InfoDto, PrepareUploadDto, PrepareUploadReply};
use crate::{
    names, now_ms, random_hex, Answer, Device, Direction, Error, FileStatus, FoundBy, InFile,
    InSide, Inner, Item, Peer, Side, Slot, State, Transfer,
};

type Resp = Response<Full<Bytes>>;

/// How long a sender's request waits for the person here to answer before it is declined.
const ASK_TIMEOUT: Duration = Duration::from_secs(120);
const BODY_LIMIT: usize = 1 << 20;
const MAX_CONNECTIONS: usize = 128;
const IDLE: Duration = Duration::from_secs(30);

pub(crate) struct ServerHandle {
    shutdown: oneshot::Sender<()>,
    task: JoinHandle<()>,
}

impl ServerHandle {
    /// Closes the listener and every connection, and waits until they are gone.
    pub async fn stop(self) {
        let _ = self.shutdown.send(());
        let _ = self.task.await;
    }
}

/// How many ports a device may be on: the usual one, and the three after it.
pub(crate) const PORTS: u16 = 4;

/// Binds `port`, or the next three if it's taken.
pub(crate) async fn bind(port: u16) -> Result<(TcpListener, u16), Error> {
    let mut why = String::new();
    for p in (0..PORTS).filter_map(|i| port.checked_add(i)) {
        match TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], p))).await {
            Ok(l) => {
                let real = l.local_addr().map(|a| a.port()).unwrap_or(p);
                return Ok((l, real));
            }
            Err(e) => {
                log::debug!("port {p}: {e}");
                why = e.to_string();
            }
        }
    }
    Err(Error::Listen { port, why })
}

pub(crate) fn spawn(inner: Arc<Inner>, listener: TcpListener) -> Result<ServerHandle, Error> {
    let acceptor = TlsAcceptor::from(crate::tls::server_config(&inner.mat)?);
    let (shutdown, mut stop) = oneshot::channel::<()>();
    let task = tokio::spawn(async move {
        let mut conns = JoinSet::new();
        loop {
            tokio::select! {
                _ = &mut stop => break,
                Some(_) = conns.join_next(), if !conns.is_empty() => {}
                r = listener.accept() => match r {
                    Ok((tcp, peer)) => {
                        if conns.len() >= MAX_CONNECTIONS {
                            log::warn!("too many connections; dropping one from {peer}");
                            continue;
                        }
                        conns.spawn(serve(inner.clone(), acceptor.clone(), tcp, peer));
                    }
                    Err(e) => {
                        log::warn!("accept: {e}");
                        tokio::time::sleep(Duration::from_millis(100)).await;
                    }
                },
            }
        }
        drop(listener);
        conns.shutdown().await;
    });
    Ok(ServerHandle { shutdown, task })
}

fn canonical(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map(IpAddr::V4).unwrap_or(ip),
        v4 => v4,
    }
}

async fn serve(
    inner: Arc<Inner>,
    acceptor: TlsAcceptor,
    tcp: tokio::net::TcpStream,
    peer: SocketAddr,
) {
    let tls = match tokio::time::timeout(Duration::from_secs(10), acceptor.accept(tcp)).await {
        Ok(Ok(s)) => s,
        Ok(Err(e)) => {
            log::debug!("tls from {peer}: {e}");
            return;
        }
        Err(_) => return,
    };
    // A client certificate, when shown, proves who is calling; the body's fingerprint can't.
    let peer_fp = tls
        .get_ref()
        .1
        .peer_certificates()
        .and_then(|c| c.first())
        .map(|c| fingerprint(c));
    let caller = canonical(peer.ip());
    let svc = service_fn(move |req| {
        let inner = inner.clone();
        let peer_fp = peer_fp.clone();
        async move { Ok::<_, Infallible>(route(inner, caller, peer_fp, req).await) }
    });
    let conn = hyper::server::conn::http1::Builder::new()
        .timer(TokioTimer::new())
        .header_read_timeout(IDLE)
        .serve_connection(TokioIo::new(tls), svc);
    if let Err(e) = conn.await {
        log::debug!("connection from {peer}: {e}");
    }
}

fn status(code: StatusCode) -> Resp {
    let mut r = Response::new(Full::new(Bytes::new()));
    *r.status_mut() = code;
    r
}

fn json<T: serde::Serialize>(value: &T) -> Resp {
    match serde_json::to_vec(value) {
        Ok(body) => {
            let mut r = Response::new(Full::new(Bytes::from(body)));
            r.headers_mut().insert(
                hyper::header::CONTENT_TYPE,
                hyper::header::HeaderValue::from_static("application/json"),
            );
            r
        }
        Err(_) => status(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

fn query(req: &Request<Incoming>, key: &str) -> Option<String> {
    let q = req.uri().query()?;
    form_urlencoded::parse(q.as_bytes())
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.into_owned())
}

async fn read_json<T: serde::de::DeserializeOwned>(req: Request<Incoming>) -> Option<T> {
    let bytes = Limited::new(req.into_body(), BODY_LIMIT)
        .collect()
        .await
        .ok()?
        .to_bytes();
    serde_json::from_slice(&bytes).ok()
}

async fn route(
    inner: Arc<Inner>,
    caller: IpAddr,
    peer_fp: Option<String>,
    req: Request<Incoming>,
) -> Resp {
    let path = req.uri().path().to_string();
    match (req.method(), path.as_str()) {
        (&Method::POST, wire::REGISTER) => register(&inner, caller, peer_fp, req).await,
        (&Method::GET, wire::INFO) | (&Method::POST, wire::INFO) => json(&inner.info(None)),
        (&Method::POST, wire::PREPARE_UPLOAD) => prepare_upload(inner, caller, peer_fp, req).await,
        (&Method::POST, wire::UPLOAD) => upload(&inner, caller, req).await,
        (&Method::POST, wire::CANCEL) => cancel(&inner, caller, req),
        _ => status(StatusCode::NOT_FOUND),
    }
}

/// The device a request's `info` describes, at the caller's address.
fn device_from(info: &InfoDto, fp: String, caller: IpAddr, found_by: FoundBy) -> Device {
    Device {
        fingerprint: fp,
        alias: info.alias.clone(),
        device_model: info.device_model.clone(),
        device_type: info.device_type.unwrap_or(crate::DeviceType::Desktop),
        foundation: info.foundation.clone(),
        addr: SocketAddr::new(caller, info.port.unwrap_or(wire::DEFAULT_PORT)),
        found_by,
        encrypted: info.is_https(),
        last_seen: now_ms(),
    }
}

async fn register(
    inner: &Inner,
    caller: IpAddr,
    peer_fp: Option<String>,
    req: Request<Incoming>,
) -> Resp {
    let Some(info) = read_json::<InfoDto>(req).await else {
        return status(StatusCode::BAD_REQUEST);
    };
    let verified = peer_fp.is_some();
    let fp = peer_fp.unwrap_or_else(|| info.fingerprint.clone());
    let by = if inner.recently_announced() {
        FoundBy::Multicast
    } else {
        FoundBy::Scan
    };
    let by = inner.device(&fp).map(|d| d.found_by).unwrap_or(by);
    inner.upsert(device_from(&info, fp, caller, by), verified);
    json(&inner.info(None))
}

/// Sets the transfer to cancelled if the sender's request goes away before the person answers.
struct AskGuard<'a> {
    inner: &'a Inner,
    id: String,
}

impl Drop for AskGuard<'_> {
    fn drop(&mut self) {
        let asking = self
            .inner
            .with_slot(&self.id, |s| s.t.state == State::Asking);
        if asking == Some(true) {
            self.inner.end_incoming(&self.id, State::Cancelled, None);
        }
    }
}

async fn prepare_upload(
    inner: Arc<Inner>,
    caller: IpAddr,
    peer_fp: Option<String>,
    req: Request<Incoming>,
) -> Resp {
    let Some(dto) = read_json::<PrepareUploadDto>(req).await else {
        return status(StatusCode::BAD_REQUEST);
    };
    if dto.files.is_empty() {
        return status(StatusCode::BAD_REQUEST);
    }
    let verified = peer_fp.is_some();
    let fp = peer_fp.unwrap_or_else(|| dto.info.fingerprint.clone());
    if !fp.is_empty() && fp != inner.fingerprint() {
        let by = inner
            .device(&fp)
            .map(|d| d.found_by)
            .unwrap_or(FoundBy::Scan);
        inner.upsert(device_from(&dto.info, fp.clone(), caller, by), verified);
    }

    let mut items = Vec::new();
    let mut files = Vec::new();
    let mut total = 0u64;
    for (id, f) in &dto.files {
        let text = f.is_text().then(|| f.preview.clone()).flatten();
        let name = names::safe_name(&f.file_name);
        if text.is_none() {
            total = total.saturating_add(f.size);
            files.push(in_file(id, items.len(), &name, f));
        }
        items.push(Item {
            id: id.clone(),
            name,
            size: f.size,
            mime: f.file_type.clone(),
            text,
            saved: None,
        });
    }

    let (tx, rx) = oneshot::channel();
    let id = random_hex(16);
    let session = random_hex(16);
    let slot = Slot {
        t: Transfer {
            id: id.clone(),
            direction: Direction::In,
            peer: Peer {
                fingerprint: fp,
                alias: dto.info.alias.clone(),
                device_type: dto.info.device_type.unwrap_or(crate::DeviceType::Desktop),
            },
            items,
            state: State::Asking,
            sent: 0,
            total,
            error: None,
            saved_to: Vec::new(),
            at: now_ms(),
        },
        side: Side::In(InSide {
            session,
            caller,
            answer: Some(tx),
            files,
            stop: Arc::new(AtomicBool::new(false)),
        }),
    };
    if !inner.push_incoming(slot) {
        return status(StatusCode::CONFLICT);
    }

    let guard = AskGuard {
        inner: &inner,
        id: id.clone(),
    };
    let answer = tokio::time::timeout(ASK_TIMEOUT, rx).await;
    let accept = matches!(answer, Ok(Ok(Answer::Accept)));
    if !accept {
        if matches!(answer, Err(_) | Ok(Ok(Answer::Decline))) {
            inner.finish(&id, State::Declined, None);
        }
        drop(guard);
        return status(StatusCode::FORBIDDEN);
    }
    // Accepted: text needs nothing more; files get a token each.
    let reply = inner.with_slot(&id, |s| {
        if s.t.state != State::Asking {
            return None;
        }
        let Side::In(ins) = &s.side else { return None };
        if ins.files.is_empty() {
            s.t.state = State::Done;
            return Some(None);
        }
        s.t.state = State::Moving;
        let files = ins
            .files
            .iter()
            .map(|f| (f.id.clone(), f.token.clone()))
            .collect();
        Some(Some(PrepareUploadReply {
            session_id: ins.session.clone(),
            files,
        }))
    });
    drop(guard);
    inner.emit_transfer(&id);
    match reply.flatten() {
        Some(Some(r)) => json(&r),
        Some(None) => status(StatusCode::NO_CONTENT),
        None => status(StatusCode::FORBIDDEN),
    }
}

fn in_file(id: &str, item: usize, name: &str, f: &FileDto) -> InFile {
    InFile {
        id: id.to_string(),
        item,
        name: name.to_string(),
        size: f.size,
        sha256: f.sha256.clone().filter(|s| !s.is_empty()),
        token: random_hex(16),
        status: FileStatus::Waiting,
        part: None,
        received: 0,
    }
}

struct Claim {
    transfer: String,
    file: String,
    name: String,
    size: u64,
    sha256: Option<String>,
    part: PathBuf,
    stop: Arc<AtomicBool>,
}

#[derive(Debug)]
enum RecvError {
    TooBig,
    Short,
    Mismatch,
    Stopped,
    Stalled,
    Io(std::io::Error),
}

async fn upload(inner: &Inner, caller: IpAddr, req: Request<Incoming>) -> Resp {
    let (Some(sid), Some(fid), Some(token)) = (
        query(&req, "sessionId"),
        query(&req, "fileId"),
        query(&req, "token"),
    ) else {
        return status(StatusCode::BAD_REQUEST);
    };
    let claim = {
        let mut ts = inner.transfers();
        let found = ts.iter_mut().find_map(|s| match &mut s.side {
            Side::In(ins) if ins.session == sid => Some((&s.t, ins)),
            _ => None,
        });
        let Some((t, ins)) = found else {
            return status(StatusCode::FORBIDDEN);
        };
        if t.state != State::Moving || ins.caller != caller {
            return status(StatusCode::FORBIDDEN);
        }
        let transfer = t.id.clone();
        let stop = ins.stop.clone();
        let Some(f) = ins.files.iter_mut().find(|f| f.id == fid) else {
            return status(StatusCode::FORBIDDEN);
        };
        if f.token != token {
            return status(StatusCode::FORBIDDEN);
        }
        if f.status != FileStatus::Waiting {
            return status(StatusCode::CONFLICT);
        }
        let part = inner
            .cfg
            .save_dir
            .join(format!(".{}.{}.part", f.name, random_hex(4)));
        f.status = FileStatus::Receiving;
        f.part = Some(part.clone());
        Claim {
            transfer,
            file: f.id.clone(),
            name: f.name.clone(),
            size: f.size,
            sha256: f.sha256.clone(),
            part,
            stop,
        }
    };

    match receive(inner, &claim, req.into_body()).await {
        Ok(()) => finalize(inner, &claim).await,
        Err(e) => {
            let _ = tokio::fs::remove_file(&claim.part).await;
            let (code, why) = match &e {
                RecvError::TooBig => (
                    StatusCode::BAD_REQUEST,
                    "The sender sent more than it said it would",
                ),
                RecvError::Short => (StatusCode::BAD_REQUEST, "A file arrived incomplete"),
                RecvError::Mismatch => (
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "A file arrived damaged (its checksum didn't match)",
                ),
                RecvError::Stalled => (StatusCode::BAD_REQUEST, "The sender stopped sending"),
                RecvError::Stopped => (StatusCode::CONFLICT, ""),
                RecvError::Io(_) => (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Couldn't write a received file",
                ),
            };
            match &e {
                RecvError::Io(io) => log::warn!("upload of {} failed: {io}", claim.name),
                other => log::info!("upload of {} failed: {other:?}", claim.name),
            }
            if !matches!(e, RecvError::Stopped) {
                inner.end_incoming(&claim.transfer, State::Failed, Some(why.to_string()));
            }
            status(code)
        }
    }
}

async fn receive(inner: &Inner, c: &Claim, mut body: Incoming) -> Result<(), RecvError> {
    let file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&c.part)
        .await
        .map_err(RecvError::Io)?;
    let mut out = BufWriter::with_capacity(256 * 1024, file);
    let mut hash = ring::digest::Context::new(&ring::digest::SHA256);
    let mut n = 0u64;
    let mut last = Instant::now();
    loop {
        if c.stop.load(Ordering::SeqCst) {
            return Err(RecvError::Stopped);
        }
        let frame = match tokio::time::timeout(IDLE, body.frame()).await {
            Err(_) => return Err(RecvError::Stalled),
            Ok(None) => break,
            Ok(Some(Err(e))) => return Err(RecvError::Io(std::io::Error::other(e))),
            Ok(Some(Ok(f))) => f,
        };
        let Ok(data) = frame.into_data() else {
            continue;
        };
        if n.saturating_add(data.len() as u64) > c.size {
            return Err(RecvError::TooBig);
        }
        hash.update(&data);
        out.write_all(&data).await.map_err(RecvError::Io)?;
        n += data.len() as u64;
        if last.elapsed() >= Duration::from_millis(100) {
            last = Instant::now();
            progress(inner, c, n);
        }
    }
    out.flush().await.map_err(RecvError::Io)?;
    drop(out);
    if c.stop.load(Ordering::SeqCst) {
        return Err(RecvError::Stopped);
    }
    if n != c.size {
        return Err(RecvError::Short);
    }
    if let Some(want) = &c.sha256 {
        if !want.eq_ignore_ascii_case(&hex::encode(hash.finish().as_ref())) {
            return Err(RecvError::Mismatch);
        }
    }
    progress(inner, c, n);
    Ok(())
}

fn progress(inner: &Inner, c: &Claim, n: u64) {
    inner.with_slot(&c.transfer, |s| {
        if let Side::In(ins) = &mut s.side {
            if let Some(f) = ins.files.iter_mut().find(|f| f.id == c.file) {
                f.received = n;
            }
            s.t.sent = ins.files.iter().map(|f| f.received).sum();
        }
    });
    inner.emit_transfer(&c.transfer);
}

/// Renames the part file to a free name in the save folder and, when it was the last, finishes.
async fn finalize(inner: &Inner, c: &Claim) -> Resp {
    let lock = inner.finalize.lock().await;
    let moving = inner.with_slot(&c.transfer, |s| s.t.state == State::Moving) == Some(true);
    if !moving {
        let _ = tokio::fs::remove_file(&c.part).await;
        return status(StatusCode::CONFLICT);
    }
    let dest = names::unique_path(&inner.cfg.save_dir, &c.name);
    if let Err(e) = tokio::fs::rename(&c.part, &dest).await {
        log::warn!("couldn't move {} into place: {e}", c.name);
        let _ = tokio::fs::remove_file(&c.part).await;
        drop(lock);
        inner.end_incoming(
            &c.transfer,
            State::Failed,
            Some("Couldn't save a received file".into()),
        );
        return status(StatusCode::INTERNAL_SERVER_ERROR);
    }
    drop(lock);
    inner.with_slot(&c.transfer, |s| {
        let Side::In(ins) = &mut s.side else { return };
        if let Some(f) = ins.files.iter_mut().find(|f| f.id == c.file) {
            f.status = FileStatus::Done;
            f.part = None;
            f.received = f.size;
            if let Some(item) = s.t.items.get_mut(f.item) {
                item.saved = Some(dest.clone());
            }
        }
        s.t.sent = ins.files.iter().map(|f| f.received).sum();
        if ins.files.iter().all(|f| f.status == FileStatus::Done) {
            s.t.state = State::Done;
            s.t.saved_to = s.t.items.iter().filter_map(|i| i.saved.clone()).collect();
        }
    });
    inner.emit_transfer(&c.transfer);
    log::info!("received {}", dest.display());
    status(StatusCode::OK)
}

fn cancel(inner: &Inner, caller: IpAddr, req: Request<Incoming>) -> Resp {
    let sid = query(&req, "sessionId");
    let id = inner.transfers().iter().find_map(|s| match &s.side {
        Side::In(ins)
            if s.t.state.is_active()
                && ins.caller == caller
                && sid.as_ref().is_none_or(|sid| *sid == ins.session) =>
        {
            Some(s.t.id.clone())
        }
        _ => None,
    });
    match id {
        Some(id) => {
            inner.end_incoming(&id, State::Cancelled, None);
            status(StatusCode::OK)
        }
        None => status(StatusCode::FORBIDDEN),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::client::{self, Conn};
    use crate::{Config, DeviceType, Engine, Event};
    use std::sync::Mutex;

    struct Side {
        engine: Engine,
        _dir: tempfile::TempDir,
        save: PathBuf,
    }

    fn side(alias: &str) -> Side {
        let dir = tempfile::tempdir().unwrap();
        let port = std::net::TcpListener::bind("0.0.0.0:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let cfg = Config {
            alias: alias.into(),
            device_model: None,
            device_type: DeviceType::Desktop,
            port,
            identity_dir: dir.path().join("id"),
            save_dir: dir.path().join("in"),
            version: "0.3.0".into(),
            multicast: false,
        };
        let events = Arc::new(Mutex::new(Vec::<Event>::new()));
        let engine = Engine::new(cfg, Arc::new(move |e| events.lock().unwrap().push(e))).unwrap();
        Side {
            save: dir.path().join("in"),
            engine,
            _dir: dir,
        }
    }

    fn addr(s: &Side) -> SocketAddr {
        SocketAddr::from(([127, 0, 0, 1], s.engine.identity().port))
    }

    async fn conn(from: &Side, to: &Side) -> Conn {
        client::connect(
            &from.engine.inner.mat,
            addr(to),
            Some(&to.engine.identity().fingerprint),
        )
        .await
        .unwrap()
    }

    fn prepare(from: &Side, sha256: Option<String>) -> PrepareUploadDto {
        let file = FileDto {
            id: "f1".into(),
            file_name: "ten.bin".into(),
            size: 10,
            file_type: "application/octet-stream".into(),
            sha256,
            preview: None,
            metadata: None,
        };
        PrepareUploadDto {
            info: from.engine.inner.info(None),
            files: vec![("f1".into(), file)],
        }
    }

    /// Runs prepare-upload from `a` to `b`, accepts on `b`, and returns the session and token.
    async fn accepted(a: &Side, b: &Side, sha256: Option<String>) -> (String, String, String) {
        let body = prepare(a, sha256);
        let mut c = conn(a, b).await;
        let ask = tokio::spawn(async move {
            let resp = c.post_json(wire::PREPARE_UPLOAD, &body).await.unwrap();
            assert_eq!(resp.status(), StatusCode::OK);
            let bytes = client::read_body(resp, 1 << 20).await.unwrap();
            serde_json::from_slice::<PrepareUploadReply>(&bytes).unwrap()
        });
        let id = loop {
            if let Some(t) = b
                .engine
                .transfers()
                .into_iter()
                .find(|t| t.state == State::Asking)
            {
                break t.id;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        };
        b.engine.answer(&id, true).unwrap();
        let reply = ask.await.unwrap();
        let token = reply.files["f1"].clone();
        (id, reply.session_id, token)
    }

    async fn upload_raw(c: &mut Conn, session: &str, token: &str, bytes: &[u8]) -> StatusCode {
        let path = format!(
            "{}?sessionId={session}&fileId=f1&token={token}",
            wire::UPLOAD
        );
        let body = client::full(Bytes::copy_from_slice(bytes));
        c.request(
            Method::POST,
            &path,
            "application/octet-stream",
            bytes.len() as u64,
            body,
        )
        .await
        .unwrap()
        .status()
    }

    fn state(b: &Side, id: &str) -> State {
        b.engine
            .transfers()
            .into_iter()
            .find(|t| t.id == id)
            .unwrap()
            .state
    }

    fn files(dir: &std::path::Path) -> Vec<String> {
        std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect()
    }

    #[tokio::test]
    async fn uploads_are_checked() {
        let a = side("A");
        let b = side("B");
        b.engine.start_receiving().await.unwrap();

        // wrong token, wrong session, missing parameters
        let (id, session, token) = accepted(&a, &b, None).await;
        let mut c = conn(&a, &b).await;
        assert_eq!(
            upload_raw(&mut c, &session, "nope", b"0123456789").await,
            StatusCode::FORBIDDEN
        );
        let mut c = conn(&a, &b).await;
        assert_eq!(
            upload_raw(&mut c, "nope", &token, b"0123456789").await,
            StatusCode::FORBIDDEN
        );
        let mut c = conn(&a, &b).await;
        let r = c.post_empty(wire::UPLOAD).await.unwrap();
        assert_eq!(r.status(), StatusCode::BAD_REQUEST);
        assert_eq!(
            state(&b, &id),
            State::Moving,
            "refused requests don't disturb the transfer"
        );

        // from another address than the one that asked
        #[cfg(target_os = "linux")]
        {
            let sock = tokio::net::TcpSocket::new_v4().unwrap();
            sock.bind(SocketAddr::from(([127, 0, 0, 2], 0))).unwrap();
            let tcp = sock.connect(addr(&b)).await.unwrap();
            let mut c = client::handshake(
                &a.engine.inner.mat,
                addr(&b),
                tcp,
                Some(&b.engine.identity().fingerprint),
            )
            .await
            .unwrap();
            assert_eq!(
                upload_raw(&mut c, &session, &token, b"0123456789").await,
                StatusCode::FORBIDDEN
            );
        }

        // more bytes than declared
        let mut c = conn(&a, &b).await;
        assert_eq!(
            upload_raw(&mut c, &session, &token, b"0123456789X").await,
            StatusCode::BAD_REQUEST
        );
        assert_eq!(state(&b, &id), State::Failed);
        assert!(
            files(&b.save).is_empty(),
            "no part file left: {:?}",
            files(&b.save)
        );

        // a checksum that doesn't match
        let wrong = crate::identity::sha256_hex(b"something else");
        let (id, session, token) = accepted(&a, &b, Some(wrong)).await;
        let mut c = conn(&a, &b).await;
        assert_eq!(
            upload_raw(&mut c, &session, &token, b"0123456789").await,
            StatusCode::UNPROCESSABLE_ENTITY
        );
        assert_eq!(state(&b, &id), State::Failed);
        assert!(
            files(&b.save).is_empty(),
            "no file left: {:?}",
            files(&b.save)
        );

        // and one that does, uploaded once only
        let right = crate::identity::sha256_hex(b"0123456789");
        let (id, session, token) = accepted(&a, &b, Some(right)).await;
        let mut c = conn(&a, &b).await;
        assert_eq!(
            upload_raw(&mut c, &session, &token, b"0123456789").await,
            StatusCode::OK
        );
        assert_eq!(state(&b, &id), State::Done);
        assert_eq!(files(&b.save), ["ten.bin"]);
        let mut c = conn(&a, &b).await;
        assert_eq!(
            upload_raw(&mut c, &session, &token, b"0123456789").await,
            StatusCode::FORBIDDEN
        );
    }

    #[tokio::test]
    async fn routes_and_bad_bodies() {
        let a = side("A");
        let b = side("B");
        b.engine.start_receiving().await.unwrap();
        let mut c = conn(&a, &b).await;
        let r = c
            .request(
                Method::GET,
                wire::INFO,
                "application/json",
                0,
                client::full(Bytes::new()),
            )
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::OK);
        let info: InfoDto =
            serde_json::from_slice(&client::read_body(r, 1 << 16).await.unwrap()).unwrap();
        assert_eq!(info.fingerprint, b.engine.identity().fingerprint);
        for path in [
            "/api/localsend/v2/prepare-download",
            "/api/localsend/v2/download",
            "/",
            "/api/localsend/v1/info",
        ] {
            let mut c = conn(&a, &b).await;
            assert_eq!(
                c.post_empty(path).await.unwrap().status(),
                StatusCode::NOT_FOUND,
                "{path}"
            );
        }
        let mut c = conn(&a, &b).await;
        let r = c
            .request(
                Method::POST,
                wire::PREPARE_UPLOAD,
                "application/json",
                5,
                client::full(Bytes::from_static(b"{nope")),
            )
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::BAD_REQUEST);
        let big = Bytes::from(vec![b' '; (1 << 20) + 10]);
        let mut c = conn(&a, &b).await;
        let r = c
            .request(
                Method::POST,
                wire::REGISTER,
                "application/json",
                big.len() as u64,
                client::full(big),
            )
            .await;
        assert!(r
            .map(|r| r.status() == StatusCode::BAD_REQUEST)
            .unwrap_or(true));
        assert!(b.engine.transfers().is_empty());
    }

    /// A LocalSend device with encryption off is listed but never sent to.
    #[tokio::test]
    async fn plain_http_devices_are_listed_not_used() {
        let a = side("A");
        let b = side("B");
        b.engine.start_receiving().await.unwrap();
        let mut info = a.engine.inner.info(None);
        info.protocol = Some("http".into());
        let mut c = client::connect(&a.engine.inner.mat, addr(&b), None)
            .await
            .unwrap();
        assert_eq!(
            c.post_json(wire::REGISTER, &info).await.unwrap().status(),
            StatusCode::OK
        );
        let d = b.engine.devices().into_iter().next().unwrap();
        assert!(!d.encrypted);
        let r = b
            .engine
            .send(
                &d.fingerprint,
                vec![crate::Outgoing::Text { text: "x".into() }],
            )
            .await;
        assert!(matches!(r, Err(Error::NotEncrypted)));
        assert!(Error::NotEncrypted.to_string().contains("not encrypted"));
    }
}
