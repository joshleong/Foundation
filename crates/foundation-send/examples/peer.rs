//! A second device on the command line, for checking Send against a real app (docs/send.md):
//!
//!   cargo run --example peer -- receive <dir> [port] [alias]     receive, accepting everything, until stopped
//!   cargo run --example peer -- send <ip:port> <file>...         send files to the device there
//!   cargo run --example peer -- say <ip:port> <words>            send words
//!
//! It prints every event as a line of JSON. Multicast is off: point it at an address.

use foundation_send::{Config, DeviceType, Engine, Event, FoundBy, Outgoing, State};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mode = args.first().map(String::as_str).unwrap_or("");
    let dir = std::env::temp_dir().join("foundation-send-peer");
    let (save, port, alias) = match mode {
        "receive" => (
            PathBuf::from(args.get(1).expect("receive <dir>")),
            args.get(2).and_then(|p| p.parse().ok()).unwrap_or(53318),
            args.get(3).cloned().unwrap_or("Peer".into()),
        ),
        _ => (dir.join("in"), 53319, "Peer".into()),
    };
    let engine_slot: Arc<std::sync::OnceLock<Engine>> = Arc::new(std::sync::OnceLock::new());
    let slot = engine_slot.clone();
    let accept = mode == "receive";
    let on_event: Arc<dyn Fn(Event) + Send + Sync> = Arc::new(move |e: Event| {
        println!("{}", serde_json::to_string(&e).unwrap_or_default());
        if let Event::Transfer { transfer } = &e {
            if accept && transfer.state == State::Asking {
                if let Some(engine) = slot.get() {
                    let _ = engine.answer(&transfer.id, true);
                }
            }
        }
    });
    let cfg = Config {
        alias,
        device_model: Some("command line".into()),
        device_type: DeviceType::Headless,
        port,
        identity_dir: dir.join(format!("identity-{port}")),
        save_dir: save,
        version: env!("CARGO_PKG_VERSION").into(),
        multicast: false,
    };
    let engine = Engine::new(cfg, on_event).expect("engine");
    let _ = engine_slot.set(engine.clone());
    println!("{{\"fingerprint\":\"{}\"}}", engine.identity().fingerprint);
    match mode {
        "receive" => {
            engine.start_receiving().await.expect("listen");
            println!("{{\"listening\":{}}}", engine.identity().port);
            tokio::signal::ctrl_c().await.ok();
            engine.stop_receiving().await;
        }
        "send" | "say" => {
            let addr = args.get(1).expect("an ip:port").parse().expect("ip:port");
            let device = engine.probe(addr, FoundBy::Typed).await.expect("probe");
            let items = if mode == "say" {
                vec![Outgoing::Text { text: args[2..].join(" ") }]
            } else {
                args[2..].iter().map(|p| Outgoing::File { path: p.into() }).collect()
            };
            let id = engine.send(&device.fingerprint, items).await.expect("send");
            loop {
                tokio::time::sleep(Duration::from_millis(200)).await;
                if let Some(t) = engine.transfers().into_iter().find(|t| t.id == id) {
                    if !matches!(t.state, State::Waiting | State::Moving) {
                        println!("{{\"finished\":{}}}", serde_json::to_string(&t.state).unwrap_or_default());
                        break;
                    }
                }
            }
        }
        _ => eprintln!("peer receive <dir> [port] [alias] | peer send <ip:port> <file>... | peer say <ip:port> <words>"),
    }
}
