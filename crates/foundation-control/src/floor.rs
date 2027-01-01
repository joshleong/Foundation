//! What no script and no model can talk it out of. A script (`scripts/rules.rhai`) can be stricter than this, never
//! looser: the stricter of the two is what counts (`script.rs`).

use crate::act::Act;
use crate::look::{Part, Place};

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Verdict {
    Go,
    /// a person is asked first, and told this
    Ask(String),
    Refuse(String),
}

/// Programs that run whatever is typed into them, change the system, or hold a person's secrets.
const CLOSED: [&str; 34] = [
    "cmd", "powershell", "pwsh", "powershell_ise", "windowsterminal", "wt", "conhost", "openconsole", "bash", "wsl", "mintty", "ubuntu", "alacritty", "wezterm-gui",
    "regedit", "mmc", "taskmgr", "consent", "credentialuibroker", "logonui", "lockapp", "rundll32", "msconfig", "services",
    "1password", "bitwarden", "keepass", "keepassxc", "dashlane", "lastpass", "proton pass", "protonpass", "securityhealthhost", "sechealthui",
];
/// the same, as a person or a model would name them to `open`
const CLOSED_NAMES: [&str; 26] = [
    "command prompt", "powershell", "terminal", "git bash", "git cmd", "wsl", "ubuntu", "debian", "registry editor", "task manager", "computer management", "task scheduler", "services",
    "local security policy", "group policy", "event viewer", "windows security", "device manager", "disk management", "credential manager", "run", "1password", "bitwarden", "keepass", "dashlane", "lastpass",
];
/// Words on a control that mean something leaves, goes, is paid for or is agreed to.
const GRAVE: [&str; 43] = [
    "send", "submit", "post", "publish", "reply", "share", "tweet", "delete", "remove", "discard", "erase", "empty", "format", "uninstall", "install", "reset", "buy", "pay", "purchase", "order",
    "checkout", "subscribe", "donate", "transfer", "withdraw", "bid", "sell", "book", "accept", "agree", "approve", "authorize", "authorise", "allow", "grant", "sign", "confirm", "unsubscribe", "deactivate",
    "shutdown", "restart", "merge", "deploy",
];

pub fn words(s: &str) -> Vec<String> {
    s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_string).collect()
}

pub fn closed_app(app: &str) -> bool {
    CLOSED.contains(&app.to_lowercase().as_str())
}

pub fn grave(name: &str) -> bool {
    words(name).iter().any(|w| GRAVE.contains(&w.as_str()))
}

fn closed_name(name: &str) -> bool {
    let said = words(name).join(" ");
    let named = |c: &str| format!(" {said} ").contains(&format!(" {c} "));
    // "run" is a word in many names; the Run box is only itself
    closed_app(&said) || CLOSED_NAMES.iter().any(|c| if *c == "run" { said == "run" } else { named(c) })
}

/// the address, if it is one a browser may be given
pub fn web_address(s: &str) -> Option<&str> {
    let rest = s.strip_prefix("https://").or_else(|| s.strip_prefix("http://"))?;
    let host = rest.split(['/', '?', '#']).next()?;
    let plain = !host.is_empty() && host.chars().all(|c| c.is_ascii_alphanumeric() || "-.:".contains(c));
    (plain && !s.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"')).then_some(host)
}

fn keys(chord: &[String]) -> Verdict {
    let has = |k: &str| chord.iter().any(|c| c == k);
    let refuse = |w: &str| Verdict::Refuse(w.into());
    if has("win") {
        return refuse("The Windows key's shortcuts reach past the window it is working in.");
    }
    if has("ctrl") && has("alt") || has("ctrl") && has("shift") && has("esc") || has("ctrl") && has("esc") || has("alt") && (has("tab") || has("space") || has("esc")) {
        return refuse("That shortcut is the system's, not this window's.");
    }
    if has("alt") && has("f4") || has("ctrl") && (has("w") || has("q") || has("f4")) {
        return Verdict::Ask("This closes something, and what isn't saved could be lost.".into());
    }
    if has("delete") || has("ctrl") && (has("d") || has("backspace")) {
        return Verdict::Ask("This can delete what is selected.".into());
    }
    if has("enter") && (has("ctrl") || has("alt")) || has("alt") && has("s") {
        return Verdict::Ask("This sends, in many programs.".into());
    }
    Verdict::Go
}

/// `part` is what it lands on: the part named or under the point, or for keys and bare typing what has the keyboard.
pub fn judge(act: &Act, place: &Place, part: Option<&Part>) -> Verdict {
    if !act.touches() {
        return Verdict::Go;
    }
    let refuse = |w: &str| Verdict::Refuse(w.into());
    if let Act::Open(what) = act {
        if web_address(what).is_some() {
            return Verdict::Go;
        }
        // no file, no other scheme, no program with words after it
        if what.contains([':', '\\', '/', '"', '|', '<', '>']) || what.chars().any(char::is_control) || what.starts_with('-') {
            return refuse("It may open a program by its name, or a web address. Nothing else.");
        }
        return if closed_name(what) { refuse("That program runs commands, changes the system or keeps passwords. Open it yourself.") } else { Verdict::Go };
    }
    if place.own {
        return refuse("It doesn't work in its own window, where it could say yes to itself.");
    }
    if closed_app(&place.app) {
        return refuse("That program runs commands, changes the system or keeps passwords. Use it yourself.");
    }
    if part.is_some_and(|p| p.secret) && !matches!(act, Act::Scroll(..)) {
        return refuse("That is a password. Type it yourself.");
    }
    let named = part.is_some_and(|p| grave(&p.name));
    match act {
        Act::Keys(chord) => {
            let presses = chord.iter().any(|k| k == "enter" || k == "space");
            match keys(chord) {
                Verdict::Go if presses && named => Verdict::Ask(format!("This presses \u{201c}{}\u{201d}.", part.unwrap().name)),
                v => v,
            }
        }
        // a field called "Share your thoughts" is only a field
        Act::Press(..) if named && part.is_some_and(|p| p.role != "field") => Verdict::Ask(format!("This presses \u{201c}{}\u{201d}.", part.unwrap().name)),
        Act::Drag(..) => Verdict::Ask("This drags something from one place to another.".into()),
        Act::Type(_, text) if text.contains(['\n', '\r', '\t']) => Verdict::Ask("What it types has Enter or Tab in it, which can send it or move on.".into()),
        Act::Type(_, text) if text.chars().any(char::is_control) => refuse("What it wants to type has characters in it that can't be seen."),
        _ => Verdict::Go,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::act::{parse, At, Press};

    fn at(app: &str) -> Place {
        Place { app: app.into(), ..Place::default() }
    }
    fn part(role: &str, name: &str) -> Part {
        Part { role: role.into(), name: name.into(), ..Part::default() }
    }
    fn of(line: &str, place: &Place, p: Option<&Part>) -> &'static str {
        match judge(&parse(line).unwrap().unwrap(), place, p) {
            Verdict::Go => "go",
            Verdict::Ask(_) => "ask",
            Verdict::Refuse(_) => "refuse",
        }
    }

    #[test]
    fn what_can_not_be_undone_is_asked_and_the_rest_goes() {
        let chrome = at("chrome");
        for (line, name, want) in [
            ("press #1", "Send now", "ask"), ("press #1", "Delete selected", "ask"), ("press #1", "Place your order", "ask"), ("press #1", "Sign in", "ask"),
            ("press #1", "Next page", "go"), ("press #1", "Sender", "go"), ("keys enter", "Submit", "ask"), ("keys space", "Pay", "ask"), ("keys tab", "Pay", "go"),
            ("keys ctrl+enter", "Message", "ask"), ("keys ctrl+w", "", "ask"), ("keys delete", "", "ask"), ("keys ctrl+l", "", "go"), (r#"type "hi\n""#, "Message", "ask"), (r#"type "hi""#, "Message", "go"), ("drag 1 1 2 2", "", "ask"),
        ] {
            assert_eq!(of(line, &chrome, Some(&part("button", name))), want, "{line} on {name}");
        }
        assert_eq!(of("press #1", &chrome, Some(&part("field", "Share your thoughts"))), "go");
    }

    #[test]
    fn nothing_is_done_in_a_terminal_a_password_or_its_own_window() {
        for app in ["cmd", "WindowsTerminal", "pwsh", "regedit", "consent", "1Password"] {
            for line in ["press #1", r#"type "x""#, "keys enter", "scroll down"] {
                assert_eq!(of(line, &at(app), None), "refuse", "{line} in {app}");
            }
        }
        let secret = Part { secret: true, ..part("field", "Password") };
        assert_eq!(of(r#"type "x""#, &at("chrome"), Some(&secret)), "refuse");
        assert_eq!(judge(&Act::Press(At::Part(1), Press::Once), &Place { own: true, ..at("tauri-app") }, None), judge(&Act::Keys(vec!["enter".into()]), &Place { own: true, ..at("x") }, None));
        assert_eq!(of("press #1", &Place { own: true, ..at("x") }, None), "refuse");
    }

    #[test]
    fn it_opens_programs_and_web_addresses_and_nothing_else() {
        let x = at("chrome");
        for (what, want) in [
            ("Notepad", "go"), ("https://example.com/a?b=c", "go"), ("Trailrun Planner", "go"),
            ("Windows PowerShell", "refuse"), ("Command Prompt", "refuse"), ("cmd", "refuse"), ("Run", "refuse"), ("Terminal", "refuse"), ("Developer PowerShell for VS 2022", "refuse"),
            ("file:///C:/x", "refuse"), ("C:/Windows/System32/cmd.exe", "refuse"), ("javascript:alert(1)", "refuse"), ("ms-settings:privacy", "refuse"), ("notepad /p x", "refuse"),
            ("https://user@evil.example", "refuse"), ("https://", "refuse"),
        ] {
            assert_eq!(of(&format!("open {what:?}"), &x, None), want, "{what}");
        }
    }

    #[test]
    fn the_system_s_own_shortcuts_are_refused() {
        for k in ["win", "win+r", "win+l", "ctrl+alt+delete", "alt+tab", "ctrl+esc", "ctrl+shift+esc", "alt+space"] {
            assert_eq!(of(&format!("keys {k}"), &at("chrome"), None), "refuse", "{k}");
        }
    }
}
