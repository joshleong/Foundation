const COMMANDS: &[&str] = &["state", "receive", "rename", "look_around", "add", "tailnet", "stage", "items", "answer", "cancel", "read"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).build();
}
