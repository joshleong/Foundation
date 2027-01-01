//! What a model may ask for: one line each. Whatever isn't one of these can't be done.

use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Press {
    Once,
    Twice,
    Right,
}

/// Where: a part by its number in the list the model was given, or a point in its picture.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum At {
    Part(usize),
    Point(i32, i32),
}

#[derive(Clone, Debug, PartialEq)]
pub enum Act {
    Press(At, Press),
    /// into a part, or into whatever has the keyboard
    Type(Option<At>, String),
    /// one chord, the modifiers first: ["ctrl", "l"]
    Keys(Vec<String>),
    /// notches; down is positive
    Scroll(Option<At>, i32),
    Drag((i32, i32), (i32, i32)),
    /// a program or a web address
    Open(String),
    Wait(u64),
    Think(String),
    Say(String),
    Done(String),
}

pub const MODIFIERS: [&str; 4] = ["ctrl", "alt", "shift", "win"];
const NAMED: [&str; 14] = ["enter", "tab", "esc", "space", "backspace", "delete", "up", "down", "left", "right", "home", "end", "pageup", "pagedown"];
pub const LONGEST_TYPED: usize = 1000;

impl Act {
    pub fn verb(&self) -> &'static str {
        match self {
            Act::Press(..) => "press",
            Act::Type(..) => "type",
            Act::Keys(_) => "keys",
            Act::Scroll(..) => "scroll",
            Act::Drag(..) => "drag",
            Act::Open(_) => "open",
            Act::Wait(_) => "wait",
            Act::Think(_) => "think",
            Act::Say(_) => "say",
            Act::Done(_) => "done",
        }
    }

    /// it does something to the computer
    pub fn touches(&self) -> bool {
        matches!(self, Act::Press(..) | Act::Type(..) | Act::Keys(_) | Act::Scroll(..) | Act::Drag(..) | Act::Open(_))
    }

    /// it names a place in the last look, which holds only until something has been done
    pub fn at(&self) -> Option<At> {
        match self {
            Act::Press(at, _) => Some(*at),
            Act::Type(at, _) | Act::Scroll(at, _) => *at,
            Act::Drag(from, _) => Some(At::Point(from.0, from.1)),
            _ => None,
        }
    }
}

fn quoted(s: &str) -> Result<String, String> {
    let s = s.trim();
    if !s.starts_with('"') {
        return Err("put the words in \"quotes\"".into());
    }
    serde_json::from_str::<String>(s).or_else(|_| {
        // a path written with single backslashes, or a quote left open
        let inner = s[1..].strip_suffix('"').unwrap_or(&s[1..]);
        Ok(inner.replace("\\\"", "\"").replace("\\n", "\n").replace("\\t", "\t"))
    })
}

/// a place at the start of `s`, and what follows it
fn place(s: &str) -> Option<(At, &str)> {
    let s = s.trim_start();
    if let Some(rest) = s.strip_prefix('#') {
        let end = rest.find(|c: char| !c.is_ascii_digit()).unwrap_or(rest.len());
        return Some((At::Part(rest[..end].parse().ok()?), &rest[end..]));
    }
    let (x, rest) = s.split_once(char::is_whitespace)?;
    let rest = rest.trim_start();
    let end = rest.find(char::is_whitespace).unwrap_or(rest.len());
    Some((At::Point(x.parse().ok()?, rest[..end].parse().ok()?), &rest[end..]))
}

fn key(k: &str) -> Option<String> {
    let k = k.trim().to_lowercase();
    let k = match k.as_str() {
        "return" => "enter",
        "escape" => "esc",
        "control" => "ctrl",
        "option" => "alt",
        "cmd" | "super" | "windows" | "meta" => "win",
        "del" => "delete",
        other => other,
    };
    let f = k.strip_prefix('f').and_then(|n| n.parse::<u8>().ok()).is_some_and(|n| (1..=12).contains(&n));
    let one = k.chars().count() == 1 && k.chars().all(|c| c.is_ascii_graphic());
    (MODIFIERS.contains(&k) || NAMED.contains(&k) || f || one).then(|| k.to_string())
}

fn chord(s: &str) -> Result<Vec<String>, String> {
    let keys = s.trim().split('+').map(|k| key(k).ok_or_else(|| format!("there is no key called {k:?}"))).collect::<Result<Vec<_>, _>>()?;
    let (mods, rest): (Vec<_>, Vec<_>) = keys.into_iter().partition(|k| MODIFIERS.contains(&k.as_str()));
    match (mods.len(), rest.len()) {
        (_, 1) => Ok(MODIFIERS.iter().map(|m| m.to_string()).filter(|m| mods.contains(m)).chain(rest).collect()),
        (1, 0) if mods[0] == "win" => Ok(mods),
        _ => Err("press one key, with ctrl, alt or shift before it if they are needed".into()),
    }
}

/// One line. `None`: it isn't a command at all, so it is the model thinking aloud.
pub fn parse(line: &str) -> Option<Result<Act, String>> {
    let line = line.trim();
    let (verb, rest) = line.split_once(char::is_whitespace).unwrap_or((line, ""));
    let rest = rest.trim();
    Some(match verb {
        "press" => place(rest).ok_or_else(|| "press takes #N or X Y; a key is written keys NAME".to_string()).and_then(|(at, how)| match how.trim() {
            "" => Ok(Act::Press(at, Press::Once)),
            "twice" => Ok(Act::Press(at, Press::Twice)),
            "right" => Ok(Act::Press(at, Press::Right)),
            other => Err(format!("press doesn't know {other:?}")),
        }),
        "type" => {
            let (at, words) = match place(rest) {
                Some((at @ At::Part(_), words)) => (Some(at), words),
                _ => (None, rest),
            };
            quoted(words).and_then(|w| match w.chars().count() {
                0 => Err("there is nothing to type".into()),
                n if n > LONGEST_TYPED => Err(format!("type at most {LONGEST_TYPED} characters at once")),
                _ => Ok(Act::Type(at, w)),
            })
        }
        "keys" => chord(rest).map(Act::Keys),
        "scroll" => {
            let (at, how) = place(rest).map_or((None, rest), |(at, how)| (Some(at), how));
            let mut words = how.split_whitespace();
            let way = match words.next() {
                Some("down") => 1,
                Some("up") => -1,
                _ => return Some(Err("scroll takes up or down".into())),
            };
            Ok(Act::Scroll(at, way * words.next().and_then(|n| n.parse::<i32>().ok()).unwrap_or(5).clamp(1, 30)))
        }
        "drag" => match place(rest).and_then(|(a, rest)| Some((a, place(rest)?.0))) {
            Some((At::Point(a, b), At::Point(c, d))) => Ok(Act::Drag((a, b), (c, d))),
            _ => Err("drag takes X1 Y1 X2 Y2".into()),
        },
        "open" => quoted(rest).map(|w| w.trim().to_string()).and_then(|w| if w.is_empty() { Err("say what to open".into()) } else { Ok(Act::Open(w)) }),
        "wait" => rest.parse::<u64>().map(|ms| Act::Wait(ms.min(5000))).map_err(|_| "wait takes milliseconds".into()),
        "think" => quoted(rest).map(Act::Think),
        "say" => quoted(rest).map(Act::Say),
        "done" => quoted(rest).map(Act::Done),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(line: &str) -> Act {
        parse(line).unwrap().unwrap()
    }

    #[test]
    fn each_line_is_read_as_one_thing() {
        assert_eq!(ok("press #12"), Act::Press(At::Part(12), Press::Once));
        assert_eq!(ok("press 40 60 twice"), Act::Press(At::Point(40, 60), Press::Twice));
        assert_eq!(ok(r#"type #3 "it said \"no\"""#), Act::Type(Some(At::Part(3)), "it said \"no\"".into()));
        assert_eq!(ok(r#"type "C:\Temp\x""#), Act::Type(None, r"C:\Temp\x".into()));
        assert_eq!(ok("keys Shift+Ctrl+T"), Act::Keys(vec!["ctrl".into(), "shift".into(), "t".into()]));
        assert_eq!(ok("scroll 10 20 up 3"), Act::Scroll(Some(At::Point(10, 20)), -3));
        assert_eq!(ok("scroll down"), Act::Scroll(None, 5));
        assert_eq!(ok("drag 1 2 3 4"), Act::Drag((1, 2), (3, 4)));
        assert_eq!(ok("wait 999999"), Act::Wait(5000));
    }

    #[test]
    fn a_line_that_is_nearly_a_command_says_what_is_wrong_and_prose_is_a_thought() {
        for bad in ["press enter", "press", "type hello", "type \"\"", "keys ctrl", "keys a+b", "keys hyper+x", "scroll sideways", "open \"\"", "drag 1 2", "press #99999999999999999999999"] {
            assert!(parse(bad).unwrap().is_err(), "{bad}");
        }
        assert!(parse("The list is below, so I scroll.").is_none());
        assert!(parse("").is_none());
        // never cut inside a letter
        assert!(parse("type \"é").unwrap().is_ok());
    }
}
