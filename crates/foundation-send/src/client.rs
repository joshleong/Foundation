//! HTTPS to one peer: a fresh pinned connection per request.

use std::net::SocketAddr;
use std::sync::Arc;

use bytes::Bytes;
use http_body_util::combinators::BoxBody;
use http_body_util::{BodyExt, Full, Limited};
use hyper::body::Incoming;
use hyper::client::conn::http1::SendRequest;
use hyper::{header, Method, Request, Response};
use hyper_util::rt::TokioIo;
use rustls_pki_types::ServerName;
use tokio::net::TcpStream;
use tokio_rustls::TlsConnector;

use crate::identity::Material;
use crate::tls::{client_config, PinVerifier};
use crate::Error;

pub(crate) type Body = BoxBody<Bytes, std::io::Error>;

pub(crate) struct Conn {
    send: SendRequest<Body>,
    addr: SocketAddr,
    /// The fingerprint of the certificate the peer presented.
    pub fingerprint: String,
}

/// Connects and completes the TLS handshake. With `expect`, any other certificate is refused.
pub(crate) async fn connect(
    m: &Material,
    addr: SocketAddr,
    expect: Option<&str>,
) -> Result<Conn, Error> {
    let tcp = TcpStream::connect(addr).await.map_err(|e| {
        log::debug!("connect {addr}: {e}");
        Error::NoAnswer
    })?;
    handshake(m, addr, tcp, expect).await
}

/// TLS and HTTP/1 over a connected socket.
pub(crate) async fn handshake(
    m: &Material,
    addr: SocketAddr,
    tcp: TcpStream,
    expect: Option<&str>,
) -> Result<Conn, Error> {
    let _ = tcp.set_nodelay(true);
    let verifier = Arc::new(PinVerifier::new(expect));
    let cfg = client_config(m, verifier.clone())?;
    let tls = TlsConnector::from(cfg)
        .connect(ServerName::from(addr.ip()), tcp)
        .await
        .map_err(|e| {
            if verifier.mismatch() {
                Error::CertificateChanged
            } else {
                log::debug!("tls {addr}: {e}");
                Error::NoAnswer
            }
        })?;
    let fingerprint = verifier.seen().ok_or(Error::NoAnswer)?;
    let (send, conn) = hyper::client::conn::http1::handshake(TokioIo::new(tls))
        .await
        .map_err(|e| {
            log::debug!("http handshake {addr}: {e}");
            Error::NoAnswer
        })?;
    tokio::spawn(async move {
        if let Err(e) = conn.await {
            log::debug!("connection to {addr} ended: {e}");
        }
    });
    Ok(Conn {
        send,
        addr,
        fingerprint,
    })
}

impl Conn {
    pub async fn request(
        &mut self,
        method: Method,
        path_and_query: &str,
        content_type: &str,
        length: u64,
        body: Body,
    ) -> Result<Response<Incoming>, Error> {
        let req = Request::builder()
            .method(method)
            .uri(path_and_query)
            .header(header::HOST, self.addr.to_string())
            .header(header::CONTENT_TYPE, content_type)
            .header(header::CONTENT_LENGTH, length)
            .body(body)
            .map_err(|e| Error::Tls(e.to_string()))?;
        self.send.ready().await.map_err(|_| Error::NoAnswer)?;
        self.send.send_request(req).await.map_err(|e| {
            log::debug!("request to {}: {e}", self.addr);
            Error::NoAnswer
        })
    }

    pub async fn post_json<T: serde::Serialize>(
        &mut self,
        path: &str,
        value: &T,
    ) -> Result<Response<Incoming>, Error> {
        let bytes = Bytes::from(serde_json::to_vec(value).map_err(|_| Error::BadReply)?);
        let len = bytes.len() as u64;
        self.request(Method::POST, path, "application/json", len, full(bytes))
            .await
    }

    pub async fn post_empty(&mut self, path: &str) -> Result<Response<Incoming>, Error> {
        self.request(
            Method::POST,
            path,
            "application/octet-stream",
            0,
            full(Bytes::new()),
        )
        .await
    }
}

pub(crate) fn full(bytes: Bytes) -> Body {
    Full::new(bytes).map_err(|never| match never {}).boxed()
}

/// The whole reply body, at most `limit` bytes.
pub(crate) async fn read_body(resp: Response<Incoming>, limit: usize) -> Result<Bytes, Error> {
    Limited::new(resp.into_body(), limit)
        .collect()
        .await
        .map(|c| c.to_bytes())
        .map_err(|_| Error::BadReply)
}
