//! Foundation's clipboard carried on a drive (docs/vault.md). Started beside `carried.json`, which the
//! vault puts there with a copy of this program, it is the clipboard alone: no main window, no server, a
//! port of its own so it can run beside an installed Foundation, and everything it keeps (the vault,
//! captures, the window's own data) in its folder on the drive. Only this computer's ways into the vault
//! stay on this computer.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// beside 31440, the installed window's (lib.rs), and granted the same commands (capabilities/capture.json, vault.json)
pub const PORT: u16 = 31441;

fn folder_of(exe: &Path) -> Option<PathBuf> {
    let dir = exe.parent()?;
    dir.join(foundation_vault_tauri::drives::CARRIED).is_file().then(|| dir.to_path_buf())
}

/// the folder on the drive, when that is where this is running from
pub fn home() -> Option<&'static Path> {
    static HOME: OnceLock<Option<PathBuf>> = OnceLock::new();
    HOME.get_or_init(|| folder_of(&std::env::current_exe().ok()?)).as_deref()
}

#[cfg(test)]
mod tests {
    #[test]
    fn carried_only_beside_the_note_that_says_so() {
        let d = std::env::temp_dir().join(format!("foundation-carried-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let exe = d.join("Foundation Clipboard.exe");
        assert_eq!(super::folder_of(&exe), None);
        std::fs::write(d.join("carried.json"), "{}").unwrap();
        assert_eq!(super::folder_of(&exe), Some(d.clone()));
        std::fs::remove_dir_all(&d).unwrap();
    }
}
