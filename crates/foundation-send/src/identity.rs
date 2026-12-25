//! A device is its certificate (docs/send.md rule 3): one self-signed certificate, made on first
//! use and kept in `identity.pem`; its fingerprint is the SHA-256 of the certificate (DER), in hex.

use std::fs;
use std::io::Write;
use std::path::Path;

use rustls_pki_types::pem::PemObject;
use rustls_pki_types::{CertificateDer, PrivateKeyDer};

use crate::Error;

pub(crate) const FILE: &str = "identity.pem";

pub(crate) struct Material {
    pub cert: CertificateDer<'static>,
    pub key: PrivateKeyDer<'static>,
    pub fingerprint: String,
}

/// Lowercase hex SHA-256.
pub(crate) fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(ring::digest::digest(&ring::digest::SHA256, bytes).as_ref())
}

pub(crate) fn fingerprint(cert: &[u8]) -> String {
    sha256_hex(cert)
}

pub(crate) fn load_or_create(dir: &Path) -> Result<Material, Error> {
    let path = dir.join(FILE);
    match fs::read(&path) {
        Ok(pem) => match parse(&pem) {
            Some(m) => return Ok(m),
            None => {
                // Keep the damaged file for a person to look at; a new identity is the only way on.
                let aside = dir.join(format!("{FILE}.bad"));
                log::warn!(
                    "identity at {} is unreadable; moving it to {} and making a new one",
                    path.display(),
                    aside.display()
                );
                fs::rename(&path, &aside).map_err(|e| Error::Identity(e.to_string()))?;
            }
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(Error::Identity(e.to_string())),
    }
    let (pem, material) = generate()?;
    fs::create_dir_all(dir).map_err(|e| Error::Identity(e.to_string()))?;
    let tmp = dir.join(format!("{FILE}.tmp"));
    write_private(&tmp, pem.as_bytes()).map_err(|e| Error::Identity(e.to_string()))?;
    fs::rename(&tmp, &path).map_err(|e| Error::Identity(e.to_string()))?;
    log::info!("made a new identity {}", material.fingerprint);
    Ok(material)
}

fn parse(pem: &[u8]) -> Option<Material> {
    let cert = CertificateDer::from_pem_slice(pem).ok()?;
    let key = PrivateKeyDer::from_pem_slice(pem).ok()?;
    Some(Material {
        fingerprint: fingerprint(&cert),
        cert,
        key,
    })
}

fn generate() -> Result<(String, Material), Error> {
    let err = |e: rcgen::Error| Error::Identity(e.to_string());
    let key = rcgen::KeyPair::generate_for(&rcgen::PKCS_ECDSA_P256_SHA256).map_err(err)?;
    let mut params = rcgen::CertificateParams::new(Vec::<String>::new()).map_err(err)?;
    let mut dn = rcgen::DistinguishedName::new();
    dn.push(rcgen::DnType::CommonName, "Foundation");
    params.distinguished_name = dn;
    let now = time::OffsetDateTime::now_utc();
    params.not_before = now - time::Duration::days(1);
    params.not_after = now + time::Duration::days(3650);
    let cert = params.self_signed(&key).map_err(err)?;
    let pem = format!("{}{}", key.serialize_pem(), cert.pem());
    let material = parse(pem.as_bytes())
        .ok_or_else(|| Error::Identity("the new certificate didn't read back".into()))?;
    Ok((pem, material))
}

fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut opts = fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f = opts.open(path)?;
    f.write_all(bytes)?;
    f.sync_all()
}
