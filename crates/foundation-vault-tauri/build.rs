const COMMANDS: &[&str] = &[
    "state", "create", "tune_open", "tune_set", "passkey_open", "passkey_add", "passkey_remove", "face_open", "face_set", "recovery_open", "recovery_new", "recovery_keep", "mail_make", "mail_open",
    "mail_forget", "lock", "touch", "lock_after", "cards", "card_save", "card_front", "card_remove", "reveal", "copy", "drives", "drive_put", "drive_sync", "drive_join", "export", "take",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).build();
}
