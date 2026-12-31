//! ChatForm shares Foundation's process. Only its own window gets this taskbar identity.

use std::path::Path;
use windows::Win32::{
    Foundation::PROPERTYKEY,
    Storage::EnhancedStorage::{
        PKEY_AppUserModel_ID, PKEY_AppUserModel_RelaunchCommand, PKEY_AppUserModel_RelaunchDisplayNameResource,
        PKEY_AppUserModel_RelaunchIconResource,
    },
    System::{
        Com::StructuredStorage::{PropVariantChangeType, PROPVARIANT, PVCHF_DEFAULT},
        Variant::VT_LPWSTR,
    },
    UI::Shell::{
        PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow},
        SetCurrentProcessExplicitAppUserModelID,
    },
};

/// Even if a ChatForm shortcut launched us, all the other windows belong to Foundation.
pub fn foundation() {
    if let Err(e) = unsafe { SetCurrentProcessExplicitAppUserModelID(windows_core::w!("co.normallab.foundation")) } {
        eprintln!("[chatform] couldn't set Foundation's taskbar identity: {e}");
    }
}

// Publish the ID last so the shell has the complete relaunch information when it groups the window.
const KEYS: [PROPERTYKEY; 4] = [
    PKEY_AppUserModel_RelaunchCommand,
    PKEY_AppUserModel_RelaunchDisplayNameResource,
    PKEY_AppUserModel_RelaunchIconResource,
    PKEY_AppUserModel_ID,
];

fn values(exe: &Path) -> Result<[String; KEYS.len()], &'static str> {
    // A pin never carries this launch's other arguments (in particular a team invitation).
    let icon = exe.with_file_name("chatform.ico");
    let exe = exe.to_str().ok_or("Invalid Foundation executable path")?;
    let icon = icon.to_str().ok_or("Invalid ChatForm icon path")?;
    Ok([
        format!(r#""{exe}" --chatform"#),
        "ChatForm".into(),
        format!("{icon},0"),
        "co.normallab.foundation.chatform".into(),
    ])
}

fn store(win: &tauri::WebviewWindow) -> Result<IPropertyStore, String> {
    let hwnd = win.hwnd().map_err(|e| e.to_string())?;
    // The caller holds the live window on its UI thread for all property operations.
    unsafe { SHGetPropertyStoreForWindow(hwnd) }.map_err(|e| e.to_string())
}

fn set(store: &IPropertyStore, key: &PROPERTYKEY, text: &str) -> windows_core::Result<()> {
    // The Rust string conversion gives VT_BSTR. Shell string properties take VT_LPWSTR.
    // SetValue copies the value immediately and both variants free their strings on drop.
    let mut value = PROPVARIANT::default();
    unsafe {
        PropVariantChangeType(&mut value, &PROPVARIANT::from(text), PVCHF_DEFAULT, VT_LPWSTR)?;
        store.SetValue(key, &value)
    }
}

/// Call on the UI thread before showing the new window.
pub fn identify(win: &tauri::WebviewWindow) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    install(&store(win)?, &exe)
}

fn install(store: &IPropertyStore, exe: &Path) -> Result<(), String> {
    for (key, value) in KEYS.iter().zip(values(exe)?) {
        if let Err(e) = set(store, key, &value) {
            remove(store);
            return Err(e.to_string());
        }
    }
    Ok(())
}

fn remove(store: &IPropertyStore) {
    // Window property stores require VT_EMPTY before destruction to release their contents.
    let empty = PROPVARIANT::default();
    for key in KEYS.iter().rev() {
        let _ = unsafe { store.SetValue(key, &empty) };
    }
}

/// Call before the window is destroyed. Hiding it in the tray keeps its identity.
pub fn clear(win: &tauri::WebviewWindow) {
    if let Ok(store) = store(win) {
        remove(&store);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pin_launches_only_chat_from_the_installed_executable() {
        let exe = Path::new(r"C:\Program Files\Form Industries\Foundation.exe");
        let [command, name, icon, id] = values(exe).unwrap();
        assert_eq!(command, r#""C:\Program Files\Form Industries\Foundation.exe" --chatform"#);
        assert_eq!(name, "ChatForm");
        assert_eq!(icon, r"C:\Program Files\Form Industries\chatform.ico,0");
        assert_eq!(id, "co.normallab.foundation.chatform");
    }

    #[test]
    fn windows_keeps_the_identity_until_the_window_is_closed() {
        use windows::Win32::{
            System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
            UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, WS_POPUP},
        };
        use windows_core::w;

        // A hidden window with the built-in STATIC class. No WebView, app launch or pin.
        let exe = Path::new(r"C:\Users\Zoë\AppData\Local\Form Industries\Foundation.exe");
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok().unwrap();
            let hwnd = CreateWindowExW(
                Default::default(),
                w!("STATIC"),
                w!(""),
                WS_POPUP,
                0,
                0,
                1,
                1,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            let store: IPropertyStore = SHGetPropertyStoreForWindow(hwnd).unwrap();
            install(&store, exe).unwrap();
            let read = KEYS.map(|key| store.GetValue(&key).unwrap().to_string());
            remove(&store);
            let removed = KEYS.map(|key| store.GetValue(&key).unwrap().is_empty());
            drop(store);
            DestroyWindow(hwnd).unwrap();
            CoUninitialize();
            assert_eq!(read, values(exe).unwrap());
            assert!(removed.into_iter().all(|empty| empty));
        }
    }
}
