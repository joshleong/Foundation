fn main() {
    // the app's own commands (the server switch, src/local_server.rs). The window is the app's
    // http://localhost:31440 page, a remote origin to Tauri, so each command needs a permission
    // the capability grants (capabilities/default.json)
    println!("cargo:rerun-if-changed=icons/chatform.ico");
    // Keep Foundation's icon (32512) first when Explorer reads the executable.
    let windows = tauri_build::WindowsAttributes::new().append_rc_content(
        "32513 ICON \"icons/chatform.ico\"\n",
    );
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows).app_manifest(
        tauri_build::AppManifest::new().commands(&["chat_window", "take_team_link", "camera_follow", "set_camera_follow", "local_server_status", "start_local_server", "stop_local_server", "start_meeting_models", "code_sessions", "code_session", "open_code_session", "t3_here", "capture_shell", "capture_set_hotkey", "capture_start", "capture_info", "capture_frame", "capture_ready", "capture_strip", "capture_end", "clip_save", "clip_drag", "clip_forget", "clipboard_window", "clipboard_room", "clipboard_quit", "ready_for_update", "control_start", "control_stop", "control_answer", "control_runs", "control_clear", "control_watch", "control_note", "open_foundation", "send_open", "browser_profiles", "open_in_profile"]),
    ))
    .expect("failed to run tauri-build");
}
