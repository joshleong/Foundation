//! Codes a person reads, writes down and types: the recovery key and the half that goes by email.
//! Letters and digits that can't be taken for one another (Crockford's), in groups of four, with
//! two at the end that catch a slip before anything is tried.

use crate::{crypt::random, Error, Result};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

const ABC: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

fn check(data: &str) -> [u8; 2] {
    let h = Sha256::digest(data.as_bytes());
    [ABC[(h[0] & 31) as usize], ABC[(h[1] & 31) as usize]]
}

/// `groups` groups of four; 5 bits a character, less the two that check it (8 groups: 150 bits)
pub fn make(groups: usize) -> Zeroizing<String> {
    let bytes = Zeroizing::new(random::<64>());
    let data = Zeroizing::new(bytes.iter().take(groups * 4 - 2).map(|b| ABC[(b & 31) as usize] as char).collect::<String>());
    let c = check(&data);
    let all = Zeroizing::new(format!("{}{}{}", *data, c[0] as char, c[1] as char));
    Zeroizing::new(all.as_bytes().chunks(4).map(|g| std::str::from_utf8(g).unwrap()).collect::<Vec<_>>().join("-"))
}

/// what was typed, as the characters that count; a slip is said as a slip, not as a wrong code
pub fn read(typed: &str, groups: usize) -> Result<Zeroizing<String>> {
    let mut out = Zeroizing::new(String::with_capacity(groups * 4));
    for ch in typed.chars() {
        let c = match ch.to_ascii_uppercase() {
            'O' => '0',
            'I' | 'L' => '1',
            c if c.is_ascii_alphanumeric() => c,
            c if c.is_whitespace() || c == '-' || c == '–' || c == '—' => continue,
            _ => return Err(Error::Slip),
        };
        if !ABC.contains(&(c as u8)) {
            return Err(Error::Slip);
        }
        out.push(c);
    }
    if out.len() != groups * 4 {
        return Err(Error::Slip);
    }
    let (data, end) = out.split_at(groups * 4 - 2);
    if check(data) != end.as_bytes() {
        return Err(Error::Slip);
    }
    Ok(Zeroizing::new(data.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_reads_back_however_it_is_typed() {
        for groups in [6, 8] {
            let c = make(groups);
            let want = read(&c, groups).unwrap();
            assert_eq!(c.len(), groups * 5 - 1);
            let sloppy = c.to_lowercase().replace('-', "  ").replace('0', "o").replace('1', "l");
            assert_eq!(*read(&sloppy, groups).unwrap(), *want);
        }
    }

    #[test]
    fn a_slip_is_caught() {
        let c = make(8);
        assert!(matches!(read(&c[..c.len() - 1], 8), Err(Error::Slip)));
        let mut caught = 0;
        for i in 0..c.len() {
            if c.as_bytes()[i] == b'-' {
                continue;
            }
            let mut b = c.as_bytes().to_vec();
            b[i] = if b[i] == b'7' { b'8' } else { b'7' };
            caught += read(std::str::from_utf8(&b).unwrap(), 8).is_err() as u32;
        }
        assert!(caught >= 31, "{caught} of 32");
        assert!(matches!(read("u".repeat(32).as_str(), 8), Err(Error::Slip)));
    }
}
