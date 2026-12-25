//! File names from the network are untrusted (docs/send.md rule 7).

use std::path::{Path, PathBuf};

const MAX_NAME: usize = 200;

/// Names Windows won't create (with any extension).
const RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// The last path part, without control characters or leading dots, at most 200 bytes; never empty.
/// Characters Windows treats specially (`:` would open an alternate data stream) become `_`.
pub fn safe_name(raw: &str) -> String {
    let last = raw.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = last
        .chars()
        .filter(|c| !c.is_control())
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') {
                '_'
            } else {
                c
            }
        })
        .collect();
    // Windows drops trailing dots and spaces itself, which could turn "a.txt." into another name.
    let trimmed = cleaned
        .trim_start_matches(['.', ' '])
        .trim_end_matches(['.', ' ']);
    if trimmed.is_empty() {
        return "file".to_string();
    }
    let mut name = trimmed.to_string();
    let base = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    if RESERVED.contains(&base.as_str()) {
        name.insert(0, '_');
    }
    cap(name, MAX_NAME)
}

/// Cut to `max` bytes on a character boundary, keeping a short extension.
fn cap(name: String, max: usize) -> String {
    if name.len() <= max {
        return name;
    }
    let (stem, ext) = split_ext(&name);
    if !ext.is_empty() && ext.len() <= 20 {
        let keep = floor_boundary(stem, max - ext.len());
        format!("{}{}", &stem[..keep], ext)
    } else {
        let keep = floor_boundary(&name, max);
        name[..keep].to_string()
    }
}

fn floor_boundary(s: &str, at: usize) -> usize {
    if at >= s.len() {
        return s.len();
    }
    let mut i = at;
    while !s.is_char_boundary(i) {
        i -= 1;
    }
    i
}

/// ("photo", ".jpg"); a name without a dot (or only a leading one) has no extension.
pub fn split_ext(name: &str) -> (&str, &str) {
    match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    }
}

/// `dir/name`, or `dir/name (2)`, `(3)`, ... — the first that doesn't exist. Never overwrites.
pub fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = split_ext(name);
    let mut n = 2u32;
    loop {
        let candidate = dir.join(format!("{stem} ({n}){ext}"));
        if !candidate.exists() {
            return candidate;
        }
        n += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hostile_names() {
        assert_eq!(safe_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_name("a\\b\\c.txt"), "c.txt");
        assert_eq!(safe_name(".hidden"), "hidden");
        assert_eq!(safe_name(""), "file");
        assert_eq!(safe_name(".."), "file");
        assert_eq!(safe_name("dir/"), "file");
        assert_eq!(safe_name("a\u{0}b\nc.txt"), "abc.txt");
        assert_eq!(safe_name("c:stream.txt"), "c_stream.txt");
        assert_eq!(safe_name("CON.txt"), "_CON.txt");
        assert_eq!(safe_name("photo.jpg. "), "photo.jpg");
        let long = format!("{}.jpg", "é".repeat(250));
        let s = safe_name(&long);
        assert!(s.len() <= 200 && s.ends_with(".jpg"), "{} bytes", s.len());
        let s = safe_name(&"x".repeat(500));
        assert_eq!(s.len(), 200);
    }

    #[test]
    fn unique_names() {
        let dir = tempfile::tempdir().unwrap();
        let p = unique_path(dir.path(), "photo.jpg");
        assert_eq!(p, dir.path().join("photo.jpg"));
        std::fs::write(&p, b"1").unwrap();
        assert_eq!(
            unique_path(dir.path(), "photo.jpg"),
            dir.path().join("photo (2).jpg")
        );
        std::fs::write(dir.path().join("photo (2).jpg"), b"2").unwrap();
        assert_eq!(
            unique_path(dir.path(), "photo.jpg"),
            dir.path().join("photo (3).jpg")
        );
        std::fs::write(dir.path().join("notes"), b"1").unwrap();
        assert_eq!(
            unique_path(dir.path(), "notes"),
            dir.path().join("notes (2)")
        );
    }
}
