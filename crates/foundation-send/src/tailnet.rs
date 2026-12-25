//! The machines on this person's tailnet, from `tailscale status --json`.
#![cfg_attr(target_os = "ios", allow(dead_code))]

use std::net::IpAddr;

use serde::Deserialize;

use crate::{Error, TailnetPeer};

/// Reads the tailnet through the Tailscale CLI (8 s at most). Not available on the iPhone.
pub async fn tailnet_peers() -> Result<Vec<TailnetPeer>, Error> {
    #[cfg(target_os = "ios")]
    {
        Err(Error::NotAvailable)
    }
    #[cfg(not(target_os = "ios"))]
    {
        cli::status().await
    }
}

#[cfg(not(target_os = "ios"))]
mod cli {
    use std::path::PathBuf;
    use std::process::Stdio;
    use std::time::Duration;

    use super::parse_status;
    use crate::{Error, TailnetPeer};

    /// `$FOUNDATION_TAILSCALE`, then PATH, then where the installers put it.
    fn find() -> Option<PathBuf> {
        if let Some(p) = std::env::var_os("FOUNDATION_TAILSCALE").map(PathBuf::from) {
            if p.is_file() {
                return Some(p);
            }
        }
        let exe = if cfg!(windows) {
            "tailscale.exe"
        } else {
            "tailscale"
        };
        if let Some(path) = std::env::var_os("PATH") {
            if let Some(p) = std::env::split_paths(&path)
                .map(|d| d.join(exe))
                .find(|p| p.is_file())
            {
                return Some(p);
            }
        }
        let mut known = Vec::new();
        if let Some(pf) = std::env::var_os("ProgramFiles") {
            known.push(PathBuf::from(pf).join("Tailscale").join("tailscale.exe"));
        }
        known.push(PathBuf::from(
            "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
        ));
        known.into_iter().find(|p| p.is_file())
    }

    pub(super) async fn status() -> Result<Vec<TailnetPeer>, Error> {
        let exe = find()
            .ok_or_else(|| Error::Tailscale("Tailscale isn't installed on this computer".into()))?;
        let mut cmd = tokio::process::Command::new(exe);
        cmd.args(["status", "--json"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flashing up
        let out = tokio::time::timeout(Duration::from_secs(8), cmd.output())
            .await
            .map_err(|_| Error::Tailscale("Tailscale didn't answer".into()))?
            .map_err(|e| Error::Tailscale(format!("Couldn't run Tailscale: {e}")))?;
        if !out.status.success() && out.stdout.is_empty() {
            return Err(Error::Tailscale("Tailscale isn't running".into()));
        }
        parse_status(&out.stdout)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Status {
    #[serde(default)]
    backend_state: Option<String>,
    #[serde(default, rename = "Self")]
    me: Option<Node>,
    #[serde(default)]
    peer: Option<std::collections::HashMap<String, Node>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Node {
    #[serde(default)]
    host_name: String,
    #[serde(default, rename = "DNSName")]
    dns_name: String,
    #[serde(default, rename = "OS")]
    os: String,
    #[serde(default)]
    online: bool,
    #[serde(default, rename = "TailscaleIPs")]
    tailscale_ips: Option<Vec<String>>,
}

fn peer(n: Node, is_self: bool) -> TailnetPeer {
    let ip = n
        .tailscale_ips
        .unwrap_or_default()
        .iter()
        .filter_map(|s| s.parse::<IpAddr>().ok())
        .find(IpAddr::is_ipv4);
    let dns = Some(n.dns_name.trim_end_matches('.').to_string()).filter(|s| !s.is_empty());
    let name = if n.host_name.is_empty() {
        dns.as_deref()
            .and_then(|d| d.split('.').next())
            .unwrap_or("")
            .to_string()
    } else {
        n.host_name
    };
    TailnetPeer {
        name,
        dns,
        os: Some(n.os).filter(|s| !s.is_empty()),
        // Tailscale answering at all means this machine is on the tailnet.
        online: n.online || is_self,
        ip,
        is_self,
    }
}

/// `Self` and every `Peer`; online ones first, then by name.
#[cfg_attr(target_os = "ios", allow(dead_code))]
pub(crate) fn parse_status(json: &[u8]) -> Result<Vec<TailnetPeer>, Error> {
    let s: Status = serde_json::from_slice(json)
        .map_err(|_| Error::Tailscale("Tailscale's answer couldn't be read".into()))?;
    if let Some(state) = s.backend_state.as_deref() {
        if state != "Running" {
            return Err(Error::Tailscale(format!(
                "Tailscale isn't connected ({state})"
            )));
        }
    }
    let mut out: Vec<TailnetPeer> = s.me.into_iter().map(|n| peer(n, true)).collect();
    out.extend(
        s.peer
            .unwrap_or_default()
            .into_values()
            .map(|n| peer(n, false)),
    );
    out.sort_by(|a, b| {
        b.online
            .cmp(&a.online)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = r#"{
      "Version": "1.76.1-t1234",
      "BackendState": "Running",
      "TailscaleIPs": ["100.101.1.2", "fd7a:115c:a1e0::1"],
      "Self": {
        "ID": "n1", "PublicKey": "nodekey:aa", "HostName": "office-pc", "DNSName": "office-pc.tail1234.ts.net.",
        "OS": "windows", "TailscaleIPs": ["100.101.1.2", "fd7a:115c:a1e0::1"], "Online": true
      },
      "MagicDNSSuffix": "tail1234.ts.net",
      "Peer": {
        "nodekey:bb": {
          "ID": "n2", "HostName": "josh-iphone", "DNSName": "josh-iphone.tail1234.ts.net.", "OS": "iOS",
          "TailscaleIPs": ["fd7a:115c:a1e0::2", "100.90.3.4"], "Online": false
        },
        "nodekey:cc": {
          "ID": "n3", "HostName": "MacBook", "DNSName": "macbook.tail1234.ts.net.", "OS": "macOS",
          "TailscaleIPs": ["100.80.5.6"], "Online": true
        },
        "nodekey:dd": {
          "ID": "n4", "HostName": "", "DNSName": "", "OS": "", "TailscaleIPs": null, "Online": false
        }
      },
      "User": {}
    }"#;

    #[test]
    fn parses_status() {
        let peers = parse_status(FIXTURE.as_bytes()).unwrap();
        let names: Vec<&str> = peers.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, ["MacBook", "office-pc", "", "josh-iphone"]);
        let mac = &peers[0];
        assert!(mac.online && !mac.is_self);
        assert_eq!(mac.dns.as_deref(), Some("macbook.tail1234.ts.net"));
        assert_eq!(mac.os.as_deref(), Some("macOS"));
        assert_eq!(mac.ip, Some("100.80.5.6".parse().unwrap()));
        assert!(peers[1].is_self && peers[1].online);
        assert_eq!(peers[1].ip, Some("100.101.1.2".parse().unwrap()));
        let phone = &peers[3];
        assert!(!phone.online);
        assert_eq!(
            phone.ip,
            Some("100.90.3.4".parse().unwrap()),
            "first IPv4, not the IPv6 listed first"
        );
        assert_eq!(peers[2].dns, None);
        assert_eq!(peers[2].ip, None);
    }

    #[test]
    fn not_running() {
        let err =
            parse_status(br#"{"BackendState":"NeedsLogin","Self":null,"Peer":null}"#).unwrap_err();
        assert!(err.to_string().contains("NeedsLogin"));
    }
}
