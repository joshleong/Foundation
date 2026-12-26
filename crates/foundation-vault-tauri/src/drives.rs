//! Drives a person can pull out and carry: USB sticks, and SSDs on a USB cable, which Windows calls
//! "fixed" like the disk inside.

use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    pub root: String,
    pub name: String,
    pub free: u64,
}

pub const HAS: bool = cfg!(any(windows, target_os = "macos"));
/// everything Foundation puts on a drive is in here
pub const FOLDER: &str = "Foundation Clipboard";
pub const FILE: &str = "vault.fvault";

pub fn vault_on(root: &Path) -> Result<PathBuf, String> {
    Ok(folder(root)?.join(FILE))
}

/// Foundation's folder on a drive. A drive is somebody else's to prepare: a folder that is really a link
/// would have what we write land somewhere on this computer.
fn folder(root: &Path) -> Result<PathBuf, String> {
    let at = root.join(FOLDER);
    match std::fs::symlink_metadata(&at) {
        Ok(m) if elsewhere(&m) || !m.is_dir() => Err(format!("“{FOLDER}” on that drive isn't a plain folder. Remove it, then try again.")),
        _ => Ok(at),
    }
}
fn elsewhere(m: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const REPARSE_POINT: u32 = 0x400;
        m.file_attributes() & REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    m.file_type().is_symlink()
}

/// the app is on it, beside the note that says it is being carried
pub fn has_app(root: &Path) -> bool {
    folder(root).is_ok_and(|f| f.join(CARRIED).is_file())
}

/// one of these drives, never a path the page made up
pub fn known(root: &str) -> Result<PathBuf, String> {
    list().into_iter().find(|d| d.root == root).map(|d| PathBuf::from(d.root)).ok_or_else(|| "That drive isn't connected any more.".into())
}

#[cfg(windows)]
pub fn list() -> Vec<Drive> {
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
    const REMOVABLE: u32 = 2;
    const FIXED: u32 = 3;
    // SAFETY: plain queries into buffers of the sizes given
    unsafe {
        let bits = GetLogicalDrives();
        (0..26u8)
            .filter(|i| bits & (1 << i) != 0)
            .filter_map(|i| {
                let letter = (b'A' + i) as char;
                let root = format!("{letter}:\\");
                let w: Vec<u16> = root.encode_utf16().chain([0]).collect();
                let kind = GetDriveTypeW(w.as_ptr());
                if !(kind == REMOVABLE || (kind == FIXED && on_usb(letter))) {
                    return None;
                }
                let mut name = [0u16; 64];
                // a card reader with nothing in it answers no
                if GetVolumeInformationW(w.as_ptr(), name.as_mut_ptr(), 64, std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), 0) == 0 {
                    return None;
                }
                let mut free = 0u64;
                GetDiskFreeSpaceExW(w.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut());
                let n = name.iter().position(|c| *c == 0).unwrap_or(64);
                let name = String::from_utf16_lossy(&name[..n]);
                Some(Drive { name: if name.trim().is_empty() { format!("Drive {letter}") } else { name }, root, free })
            })
            .collect()
    }
}

#[cfg(windows)]
fn on_usb(letter: char) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{BusTypeUsb, CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
    use windows_sys::Win32::System::Ioctl::{PropertyStandardQuery, StorageDeviceProperty, IOCTL_STORAGE_QUERY_PROPERTY, STORAGE_DEVICE_DESCRIPTOR, STORAGE_PROPERTY_QUERY};
    use windows_sys::Win32::System::IO::DeviceIoControl;
    let path: Vec<u16> = format!("\\\\.\\{letter}:").encode_utf16().chain([0]).collect();
    // SAFETY: opened with no access, only to ask what it is; both buffers are ours
    unsafe {
        let h = CreateFileW(path.as_ptr(), 0, FILE_SHARE_READ | FILE_SHARE_WRITE, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut());
        if h == INVALID_HANDLE_VALUE {
            return false;
        }
        let q = STORAGE_PROPERTY_QUERY { PropertyId: StorageDeviceProperty, QueryType: PropertyStandardQuery, AdditionalParameters: [0] };
        // a header; what doesn't fit is left out, and only the bus is wanted
        let mut d: STORAGE_DEVICE_DESCRIPTOR = std::mem::zeroed();
        let mut got = 0u32;
        let ok = DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, &q as *const _ as _, std::mem::size_of_val(&q) as u32, &mut d as *mut _ as _, std::mem::size_of_val(&d) as u32, &mut got, std::ptr::null_mut());
        CloseHandle(h);
        ok != 0 && d.BusType == BusTypeUsb
    }
}

#[cfg(target_os = "macos")]
pub fn list() -> Vec<Drive> {
    // the system's own disk is a link in there; what a person plugged in is a folder
    std::fs::read_dir("/Volumes")
        .map(|r| {
            r.flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                .map(|e| Drive { root: e.path().display().to_string(), name: e.file_name().to_string_lossy().into(), free: 0 })
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn list() -> Vec<Drive> {
    vec![]
}

/// The app itself onto the drive, beside the vault, with the note that tells it it is being carried.
/// Windows only: there the whole app is one file.
pub fn put_app(root: &Path) -> Result<(), String> {
    let to = folder(root)?;
    std::fs::create_dir_all(&to).map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let new = to.join("Foundation Clipboard.exe.new");
    let app = to.join("Foundation Clipboard.exe");
    // one left by a copy that was cut short, or a link put there: itself removed, never written through
    let _ = std::fs::remove_file(&new);
    let copied = std::fs::File::open(&me).and_then(|mut from| {
        let mut f = std::fs::File::create_new(&new)?;
        std::io::copy(&mut from, &mut f)?;
        f.sync_all()
    });
    copied.map_err(|e| {
        let _ = std::fs::remove_file(&new);
        format!("The app didn't fit on the drive: {e}")
    })?;
    std::fs::rename(&new, &app).map_err(|e| format!("The app on the drive is running: close it first. ({e})"))?;
    foundation_vault::put(&to.join(CARRIED), b"{\"v\":1}\n").map_err(|e| e.to_string())
}
/// beside the app on a drive: start as the clipboard alone, with the vault that is here
pub const CARRIED: &str = "carried.json";

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn a_folder_that_is_really_a_link_is_not_written_through() {
        let d = tempfile::tempdir().unwrap();
        let (drive, mine) = (d.path().join("drive"), d.path().join("mine"));
        std::fs::create_dir_all(&drive).unwrap();
        std::fs::create_dir_all(&mine).unwrap();
        // a junction, which needs no rights to make
        let made = std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(drive.join(super::FOLDER)).arg(&mine).output().unwrap();
        assert!(made.status.success(), "{}", String::from_utf8_lossy(&made.stderr));
        assert!(super::vault_on(&drive).is_err() && super::put_app(&drive).is_err() && !super::has_app(&drive));
        assert_eq!(std::fs::read_dir(&mine).unwrap().count(), 0);
    }

    #[test]
    fn the_app_goes_onto_a_drive_whole_with_its_note() {
        let d = tempfile::tempdir().unwrap();
        // twice: the second is an update over the first
        for _ in 0..2 {
            super::put_app(d.path()).unwrap();
            let to = d.path().join(super::FOLDER);
            let size = |p: &std::path::Path| std::fs::metadata(p).unwrap().len();
            assert_eq!(size(&to.join("Foundation Clipboard.exe")), size(&std::env::current_exe().unwrap()));
            assert_eq!(std::fs::read_dir(&to).unwrap().count(), 2, "nothing half-written is left");
            assert!(to.join(super::CARRIED).is_file());
        }
    }

    #[test]
    fn the_disk_windows_runs_from_is_never_offered() {
        let system = std::env::var("SystemDrive").unwrap();
        assert!(super::list().iter().all(|d| !d.root.starts_with(&system)));
        assert!(super::known(&format!("{system}\\")).is_err());
        assert!(super::known("C:\\Users").is_err());
    }
}
