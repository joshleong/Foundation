//! Send (docs/send.md) as a Tauri plugin: the `foundation-send` engine's commands and events, for
//! Foundation's desktop shell (`apps/client/src-tauri`) and its iPhone shell (`apps/mobile/src-tauri`).
//! The page calls `plugin:send|<command>` and hears the `foundation-send` event (or asks `state`).
//!
//! - Nothing listens until the person turns Receive on (`receive`). The switch is kept in `send.json`
//!   beside the identity, so it is on again at the next start only if they left it on.
//! - The page hands files over as bytes (`stage`, in slices): a file picked or dropped in a web page
//!   has no path. They wait in the app's cache until sent, and are cleared at the next start.
//! - What arrives is written to the app's save folder (`Options::save_dir`). The page may read back
//!   only a file inside it.

use foundation_send::{
    tailnet_peers, Config, Device, DeviceType, Engine, Event, FoundBy, Identity, Outgoing,
    TailnetPeer, Transfer,
};
use serde::{Deserialize, Serialize};
use std::fs;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tokio::sync::RwLock;

/// the event every change is told by
pub const EVENT: &str = "foundation-send";
pub const PORT: u16 = 53317;
/// a slice of a staged file, as the page sends it
const MAX_SLICE: usize = 32 * 1024 * 1024;
const MAX_FILE: u64 = 64 * 1024 * 1024 * 1024;
const MAX_READ: u64 = 256 * 1024 * 1024;

/// what differs between the shells
pub struct Options<R: Runtime> {
    pub device_type: DeviceType,
    pub device_model: String,
    /// LocalSend's multicast discovery (the iPhone needs Apple's entitlement first)
    pub multicast: bool,
    /// where what arrives is written
    pub save_dir: Box<dyn Fn(&AppHandle<R>) -> Result<PathBuf, String> + Send + Sync>,
    /// someone is asking to send this device something (the desktop shows its window)
    pub on_ask: Option<Box<dyn Fn(&AppHandle<R>) + Send + Sync>>,
    /// this device's name until the person gives it one
    pub default_alias: String,
}

struct SendState<R: Runtime> {
    engine: RwLock<Option<Engine>>,
    opts: Options<R>,
    known: std::sync::Mutex<Vec<KnownDevice>>,
}

/// a Foundation device this one has met, kept so it can be found again at its last address (on
/// the tailnet too), without the team's list: the iPhone's shell can't read that list
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct KnownDevice {
    fingerprint: String,
    addr: SocketAddr,
}
const KNOWN_MAX: usize = 40;

fn load_known<R: Runtime>(app: &AppHandle<R>) -> Vec<KnownDevice> {
    base_dir(app)
        .ok()
        .and_then(|d| fs::read(d.join("known.json")).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn remember<R: Runtime>(app: &AppHandle<R>, d: &Device) {
    if d.foundation.is_none()
        || !d.encrypted
        || !reachable_ip(d.addr.ip())
        || d.addr.ip().is_loopback()
    {
        return;
    }
    let state = app.state::<SendState<R>>();
    let mut known = state.known.lock().unwrap_or_else(|p| p.into_inner());
    if known
        .first()
        .is_some_and(|k| k.fingerprint == d.fingerprint && k.addr == d.addr)
    {
        return;
    }
    known.retain(|k| k.fingerprint != d.fingerprint);
    known.insert(
        0,
        KnownDevice {
            fingerprint: d.fingerprint.clone(),
            addr: d.addr,
        },
    );
    known.truncate(KNOWN_MAX);
    if let Ok(dir) = base_dir(app) {
        let _ = fs::write(
            dir.join("known.json"),
            serde_json::to_vec(&*known).unwrap_or_default(),
        );
    }
}

#[derive(Serialize, Deserialize, Default)]
struct Kept {
    receiving: bool,
    alias: Option<String>,
}

fn base_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("send");
    fs::create_dir_all(&dir).map_err(|e| format!("Can't make {}: {e}", dir.display()))?;
    Ok(dir)
}

fn kept<R: Runtime>(app: &AppHandle<R>) -> Kept {
    base_dir(app)
        .ok()
        .and_then(|d| fs::read(d.join("send.json")).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn keep<R: Runtime>(app: &AppHandle<R>, k: &Kept) {
    if let Ok(d) = base_dir(app) {
        let _ = fs::write(
            d.join("send.json"),
            serde_json::to_vec(k).unwrap_or_default(),
        );
    }
}

fn save_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = (app.state::<SendState<R>>().opts.save_dir)(app)?;
    fs::create_dir_all(&dir).map_err(|e| format!("Can't make {}: {e}", dir.display()))?;
    Ok(dir)
}

fn stage_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("send-staged");
    fs::create_dir_all(&dir).map_err(|e| format!("Can't make {}: {e}", dir.display()))?;
    Ok(dir)
}

fn make_engine<R: Runtime>(app: &AppHandle<R>) -> Result<Engine, String> {
    let opts = &app.state::<SendState<R>>().opts;
    let cfg = Config {
        alias: kept(app)
            .alias
            .unwrap_or_else(|| opts.default_alias.clone()),
        device_model: Some(opts.device_model.clone()),
        device_type: opts.device_type,
        port: PORT,
        identity_dir: base_dir(app)?,
        save_dir: save_dir(app)?,
        version: env!("CARGO_PKG_VERSION").into(),
        multicast: opts.multicast,
    };
    let to = app.clone();
    let on_event: Arc<dyn Fn(Event) + Send + Sync> = Arc::new(move |e: Event| {
        if let Event::Device { device } = &e {
            remember(&to, device);
        }
        if let Event::Transfer { transfer } = &e {
            if transfer.state == foundation_send::State::Asking {
                if let Some(ask) = &to.state::<SendState<R>>().opts.on_ask {
                    ask(&to);
                }
            }
        }
        let _ = to.emit(EVENT, e);
    });
    Engine::new(cfg, on_event).map_err(|e| e.to_string())
}

async fn engine<R: Runtime>(app: &AppHandle<R>) -> Result<Engine, String> {
    let state = app.state::<SendState<R>>();
    if let Some(e) = state.engine.read().await.as_ref() {
        return Ok(e.clone());
    }
    let mut slot = state.engine.write().await;
    if let Some(e) = slot.as_ref() {
        return Ok(e.clone());
    }
    let e = make_engine(app)?;
    *slot = Some(e.clone());
    Ok(e)
}

/// this device's addresses others can reach it on: private and tailnet IPv4 only
fn addresses() -> Vec<Ipv4Addr> {
    let mut out: Vec<Ipv4Addr> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter(|i| !i.is_loopback())
        .filter_map(|i| match i.ip() {
            IpAddr::V4(v4)
                if foundation_send::private_v4(v4) || foundation_send::tailnet_v4(v4) =>
            {
                Some(v4)
            }
            _ => None,
        })
        .collect();
    out.sort();
    out.dedup();
    out
}

/// an address a person may ask for: a private network or the tailnet (and this device, for a check)
fn reachable_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            foundation_send::private_v4(v4) || foundation_send::tailnet_v4(v4) || v4.is_loopback()
        }
        IpAddr::V6(_) => false,
    }
}

/// a staged file's folder and name are the page's choice, so both are held to plain names
fn plain(s: &str, max: usize) -> Option<&str> {
    let ok = !s.is_empty()
        && s.len() <= max
        && !s.starts_with('.')
        && !s.chars().any(|c| {
            c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        });
    ok.then_some(s)
}

/// a file that arrived, inside the save folder and nowhere else
pub fn received<R: Runtime>(app: &AppHandle<R>, path: &str) -> Result<PathBuf, String> {
    let dir = save_dir(app)?.canonicalize().map_err(|e| e.to_string())?;
    let p = Path::new(path)
        .canonicalize()
        .map_err(|_| "That file is gone.".to_string())?;
    if !p.starts_with(&dir) || !p.is_file() {
        return Err("Only a file that arrived here can be opened from Send.".into());
    }
    Ok(p)
}

mod commands {
    use super::*;

    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct SendInfo {
        identity: Identity,
        receiving: bool,
        devices: Vec<Device>,
        transfers: Vec<Transfer>,
        addresses: Vec<Ipv4Addr>,
        save_dir: String,
    }

    #[tauri::command]
    pub async fn state<R: Runtime>(app: AppHandle<R>) -> Result<SendInfo, String> {
        let e = engine(&app).await?;
        Ok(SendInfo {
            identity: e.identity(),
            receiving: e.receiving(),
            devices: e.devices(),
            transfers: e.transfers(),
            addresses: addresses(),
            save_dir: save_dir(&app)?.display().to_string(),
        })
    }

    /// the person's switch: listen (and answer nearby devices) or not
    #[tauri::command]
    pub async fn receive<R: Runtime>(app: AppHandle<R>, on: bool) -> Result<bool, String> {
        let e = engine(&app).await?;
        if on {
            e.start_receiving().await.map_err(|err| err.to_string())?;
        } else {
            e.stop_receiving().await;
        }
        let mut k = kept(&app);
        k.receiving = on;
        keep(&app, &k);
        Ok(e.receiving())
    }

    /// this device's name to others; Receive keeps its state across the change
    #[tauri::command]
    pub async fn rename<R: Runtime>(app: AppHandle<R>, alias: String) -> Result<Identity, String> {
        let alias: String = alias
            .chars()
            .filter(|c| !c.is_control())
            .collect::<String>()
            .trim()
            .chars()
            .take(64)
            .collect();
        if alias.is_empty() {
            return Err("A device needs a name.".into());
        }
        let state = app.state::<SendState<R>>();
        let mut slot = state.engine.write().await;
        let was = match slot.take() {
            Some(e) => {
                let on = e.receiving();
                e.stop_receiving().await;
                on
            }
            None => false,
        };
        let mut k = kept(&app);
        k.alias = Some(alias);
        keep(&app, &k);
        let e = make_engine(&app)?;
        if was {
            e.start_receiving().await.map_err(|err| err.to_string())?;
        }
        let id = e.identity();
        *slot = Some(e);
        Ok(id)
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    pub struct Probe {
        ip: IpAddr,
        port: Option<u16>,
        found_by: FoundBy,
    }

    /// look for devices: nearby (multicast and the subnet) and at the addresses the page knows (the
    /// team's devices, the tailnet's peers). Found devices arrive as events.
    #[tauri::command]
    pub async fn look_around<R: Runtime>(
        app: AppHandle<R>,
        extra: Vec<Probe>,
    ) -> Result<(), String> {
        let e = engine(&app).await?;
        let mut extra: Vec<(SocketAddr, FoundBy)> = extra
            .into_iter()
            .filter(|p| reachable_ip(p.ip))
            .map(|p| (SocketAddr::new(p.ip, p.port.unwrap_or(PORT)), p.found_by))
            .collect();
        // the Foundation devices met before, at their last address
        for k in app
            .state::<SendState<R>>()
            .known
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .iter()
        {
            if !extra.iter().any(|(a, _)| *a == k.addr) {
                extra.push((k.addr, FoundBy::Known));
            }
        }
        tauri::async_runtime::spawn(async move { e.look_around(extra).await });
        Ok(())
    }

    /// a device by the address a person typed: an IP, a computer's name, a tailnet name; `:port` optional
    #[tauri::command]
    pub async fn add<R: Runtime>(app: AppHandle<R>, address: String) -> Result<Device, String> {
        let e = engine(&app).await?;
        let address = address.trim();
        let with_port = if address
            .rsplit_once(':')
            .map(|(_, p)| p.parse::<u16>().is_ok())
            .unwrap_or(false)
        {
            address.to_string()
        } else {
            format!("{address}:{PORT}")
        };
        let found = tokio::net::lookup_host(with_port.as_str())
            .await
            .map_err(|_| format!("No device answers to “{address}” here."))?;
        let mut last = format!("No device answers to “{address}” here.");
        for addr in found {
            if !reachable_ip(addr.ip()) {
                last = format!("“{address}” isn't on your network or your tailnet.");
                continue;
            }
            match e.probe(addr, FoundBy::Typed).await {
                Ok(d) => return Ok(d),
                Err(err) => last = err.to_string(),
            }
        }
        Err(last)
    }

    #[tauri::command]
    pub async fn tailnet() -> Result<Vec<TailnetPeer>, String> {
        tailnet_peers().await.map_err(|e| e.to_string())
    }

    fn header<'a>(request: &'a Request<'_>, name: &str) -> Option<&'a str> {
        request.headers().get(name).and_then(|v| v.to_str().ok())
    }

    /// one slice of a file the page will send: `x-send-stage` (an id the page made), `x-send-name`,
    /// `x-send-at` (where it starts); each next slice goes on exactly where the last ended
    #[tauri::command]
    pub fn stage<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> Result<(), String> {
        use std::io::Write;
        let InvokeBody::Raw(bytes) = request.body() else {
            return Err("A file is staged as bytes.".into());
        };
        let id = header(&request, "x-send-stage")
            .and_then(|s| plain(s, 64))
            .ok_or("That isn't a staged file.")?;
        let name = header(&request, "x-send-name")
            .and_then(|s| plain(s, 200))
            .ok_or("That isn't a file name.")?;
        let at: u64 = header(&request, "x-send-at")
            .unwrap_or("0")
            .parse()
            .map_err(|_| "That isn't a place in a file.")?;
        if bytes.len() > MAX_SLICE || at.saturating_add(bytes.len() as u64) > MAX_FILE {
            return Err("That file is too big to send.".into());
        }
        let dir = stage_dir(&app)?.join(id);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(name);
        let mut file = if at == 0 {
            fs::File::create(&path)
        } else {
            fs::OpenOptions::new().append(true).open(&path)
        }
        .map_err(|e| e.to_string())?;
        if file.metadata().map_err(|e| e.to_string())?.len() != at {
            return Err("A piece of that file is missing.".into());
        }
        file.write_all(bytes).map_err(|e| e.to_string())
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase", tag = "kind")]
    pub enum ItemIn {
        Staged { stage: String, name: String },
        Text { text: String },
    }

    /// send these to a device (by fingerprint): a person's press, from the page
    #[tauri::command]
    pub async fn items<R: Runtime>(
        app: AppHandle<R>,
        to: String,
        items: Vec<ItemIn>,
    ) -> Result<String, String> {
        if items.is_empty() {
            return Err("Nothing to send.".into());
        }
        let staged = stage_dir(&app)?;
        let mut out = Vec::with_capacity(items.len());
        for item in items {
            out.push(match item {
                ItemIn::Text { text } => Outgoing::Text { text },
                ItemIn::Staged { stage, name } => {
                    let stage = plain(&stage, 64).ok_or("That isn't a staged file.")?;
                    let name = plain(&name, 200).ok_or("That isn't a file name.")?;
                    let path = staged.join(stage).join(name);
                    if !path.is_file() {
                        return Err(format!("{name} isn't ready to send."));
                    }
                    Outgoing::File { path }
                }
            });
        }
        engine(&app)
            .await?
            .send(&to, out)
            .await
            .map_err(|e| e.to_string())
    }

    #[tauri::command]
    pub async fn answer<R: Runtime>(
        app: AppHandle<R>,
        transfer: String,
        accept: bool,
    ) -> Result<(), String> {
        engine(&app)
            .await?
            .answer(&transfer, accept)
            .map_err(|e| e.to_string())
    }

    #[tauri::command]
    pub async fn cancel<R: Runtime>(app: AppHandle<R>, transfer: String) -> Result<(), String> {
        engine(&app).await?.cancel(&transfer).await;
        Ok(())
    }

    /// the bytes of a file that arrived, for the page to keep a picture as a clip
    #[tauri::command]
    pub fn read<R: Runtime>(app: AppHandle<R>, path: String) -> Result<Response, String> {
        let p = received(&app, &path)?;
        if fs::metadata(&p).map_err(|e| e.to_string())?.len() > MAX_READ {
            return Err("That file is too big to read here.".into());
        }
        fs::read(&p).map(Response::new).map_err(|e| e.to_string())
    }
}

/// what the team's list needs to name this device, when it is receiving (the iPhone's shell registers
/// it from the server's page, where the person's session is: register.js)
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Registration {
    pub fingerprint: String,
    pub alias: String,
    pub device_type: DeviceType,
    pub port: u16,
    pub addresses: Vec<Ipv4Addr>,
}

pub async fn registration<R: Runtime>(app: &AppHandle<R>) -> Option<Registration> {
    let e = app.state::<SendState<R>>().engine.read().await.clone()?;
    if !e.receiving() {
        return None;
    }
    let id = e.identity();
    Some(Registration {
        fingerprint: id.fingerprint,
        alias: id.alias,
        device_type: id.device_type,
        port: id.port,
        addresses: addresses(),
    })
}

/// the plugin: `plugin:send|<command>`. At start, staged files from last time go, and Receive is on
/// again only if the person left it on.
pub fn init<R: Runtime>(opts: Options<R>) -> TauriPlugin<R> {
    Builder::new("send")
        .invoke_handler(tauri::generate_handler![
            commands::state,
            commands::receive,
            commands::rename,
            commands::look_around,
            commands::add,
            commands::tailnet,
            commands::stage,
            commands::items,
            commands::answer,
            commands::cancel,
            commands::read
        ])
        .setup(move |app, _api| {
            app.manage(SendState {
                engine: RwLock::new(None),
                opts,
                known: std::sync::Mutex::new(load_known(app)),
            });
            if let Ok(d) = stage_dir(app) {
                let _ = fs::remove_dir_all(&d);
            }
            if kept(app).receiving {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    match engine(&app).await {
                        Ok(e) => {
                            if let Err(err) = e.start_receiving().await {
                                eprintln!("[send] couldn't start receiving: {err}");
                            }
                        }
                        Err(err) => eprintln!("[send] {err}"),
                    }
                });
            }
            Ok(())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn staged_names_are_plain() {
        assert_eq!(plain("photo.jpg", 200), Some("photo.jpg"));
        assert_eq!(plain("a b (2).png", 200), Some("a b (2).png"));
        for bad in [
            "", "../x", "a/b", "a\\b", ".hidden", "C:x", "x\u{0}y", "x\ny",
        ] {
            assert_eq!(plain(bad, 200), None, "{bad:?}");
        }
        assert_eq!(plain(&"x".repeat(201), 200), None);
    }

    #[test]
    fn only_private_tailnet_and_loopback_are_asked() {
        for ok in [
            "10.0.0.2",
            "192.168.1.5",
            "172.20.0.1",
            "100.64.1.1",
            "127.0.0.1",
        ] {
            assert!(reachable_ip(ok.parse().unwrap()), "{ok}");
        }
        for no in ["8.8.8.8", "1.1.1.1", "169.254.0.1", "::1", "fe80::1"] {
            assert!(!reachable_ip(no.parse().unwrap()), "{no}");
        }
    }
}
