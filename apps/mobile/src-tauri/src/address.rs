//! Which server addresses this phone opens: a private LAN address, a tailnet address, or a name that only
//! resolves on such a network. Never loopback, link-local or a public address. The shell applies the same rule
//! to what a person types (src/address.ts); this is the one that decides what the webview opens. Both read
//! test/address-cases.json.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use url::{Host, Url};

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Kind {
    Lan,
    Tailnet,
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Refusal {
    Empty,
    Malformed,
    Scheme,
    Credentials,
    Loopback,
    LinkLocal,
    Public,
}

impl Refusal {
    pub fn as_str(self) -> &'static str {
        match self {
            Refusal::Empty => "empty",
            Refusal::Malformed => "malformed",
            Refusal::Scheme => "scheme",
            Refusal::Credentials => "credentials",
            Refusal::Loopback => "loopback",
            Refusal::LinkLocal => "link-local",
            Refusal::Public => "public",
        }
    }
}

fn v4(ip: Ipv4Addr) -> Result<Kind, Refusal> {
    let [a, b, ..] = ip.octets();
    if a == 127 || a == 0 {
        Err(Refusal::Loopback)
    } else if a == 169 && b == 254 {
        Err(Refusal::LinkLocal)
    } else if a == 10 || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168) {
        Ok(Kind::Lan)
    } else if a == 100 && (64..=127).contains(&b) {
        // 100.64.0.0/10, where Tailscale puts a tailnet
        Ok(Kind::Tailnet)
    } else {
        Err(Refusal::Public)
    }
}

fn v6(ip: Ipv6Addr) -> Result<Kind, Refusal> {
    if let Some(mapped) = ip.to_ipv4_mapped() {
        return v4(mapped);
    }
    let s = ip.segments();
    if ip.is_loopback() || ip.is_unspecified() {
        Err(Refusal::Loopback)
    } else if s[0] & 0xffc0 == 0xfe80 {
        Err(Refusal::LinkLocal)
    } else if s[0] == 0xfd7a && s[1] == 0x115c && s[2] == 0xa1e0 {
        Ok(Kind::Tailnet)
    } else if s[0] & 0xfe00 == 0xfc00 {
        Ok(Kind::Lan)
    } else {
        Err(Refusal::Public)
    }
}

/// an address a connection would really be made to: private or tailnet, nothing else
pub fn private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => v4(ip).is_ok(),
        IpAddr::V6(ip) => v6(ip).is_ok(),
    }
}

fn name(host: &str) -> Result<Kind, Refusal> {
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    if host.is_empty() {
        Err(Refusal::Malformed)
    } else if host == "localhost" || host.ends_with(".localhost") {
        Err(Refusal::Loopback)
    } else if host.ends_with(".ts.net") {
        Ok(Kind::Tailnet)
    } else if !host.contains('.') || host.ends_with(".local") {
        Ok(Kind::Lan)
    } else {
        Err(Refusal::Public)
    }
}

/// The origin a typed address names (scheme, host and port, nothing after), if this phone opens it.
pub fn accept(typed: &str) -> Result<(Url, Kind), Refusal> {
    let typed = typed.trim();
    if typed.is_empty() {
        return Err(Refusal::Empty);
    }
    let has_scheme = typed.split_once("://").is_some_and(|(scheme, _)| {
        scheme.starts_with(|c: char| c.is_ascii_alphabetic()) && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
    });
    let with_scheme = if has_scheme { typed.to_string() } else { format!("http://{typed}") };
    let url = Url::parse(&with_scheme).map_err(|_| Refusal::Malformed)?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(Refusal::Scheme);
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(Refusal::Credentials);
    }
    let kind = match url.host() {
        Some(Host::Ipv4(ip)) => v4(ip)?,
        Some(Host::Ipv6(ip)) => v6(ip)?,
        Some(Host::Domain(host)) => name(host)?,
        None => return Err(Refusal::Malformed),
    };
    let origin = Url::parse(&url.origin().ascii_serialization()).map_err(|_| Refusal::Malformed)?;
    Ok((origin, kind))
}

/// `http://host:port`, as the shell and the server list write it
pub fn origin_of(url: &Url) -> String {
    url.origin().ascii_serialization()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[derive(Deserialize)]
    struct Accepted {
        typed: String,
        origin: String,
        kind: String,
    }
    #[derive(Deserialize)]
    struct Refused {
        typed: String,
        why: String,
    }
    #[derive(Deserialize)]
    struct Cases {
        accepted: Vec<Accepted>,
        refused: Vec<Refused>,
    }

    fn cases() -> Cases {
        serde_json::from_str(include_str!("../../test/address-cases.json")).expect("address-cases.json")
    }

    #[test]
    fn accepts_private_and_tailnet_addresses() {
        for c in cases().accepted {
            let (origin, kind) = accept(&c.typed).unwrap_or_else(|r| panic!("{} was refused: {}", c.typed, r.as_str()));
            assert_eq!(origin_of(&origin), c.origin, "{}", c.typed);
            assert_eq!(if kind == Kind::Lan { "lan" } else { "tailnet" }, c.kind, "{}", c.typed);
        }
    }

    #[test]
    fn refuses_public_loopback_and_link_local_addresses() {
        for c in cases().refused {
            match accept(&c.typed) {
                Ok((origin, _)) => panic!("{} was accepted as {}", c.typed, origin),
                Err(r) => assert_eq!(r.as_str(), c.why, "{}", c.typed),
            }
        }
    }

    #[test]
    fn a_name_that_resolves_to_a_public_or_loopback_address_is_not_private() {
        for ip in ["8.8.8.8", "127.0.0.1", "169.254.1.1", "::1", "fe80::1", "2001:db8::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8"] {
            assert!(!private_ip(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["192.168.1.20", "10.0.0.5", "172.16.0.47", "100.64.0.1", "fd7a:115c:a1e0::1", "fd12::1", "::ffff:192.168.1.20"] {
            assert!(private_ip(ip.parse().unwrap()), "{ip}");
        }
    }
}
