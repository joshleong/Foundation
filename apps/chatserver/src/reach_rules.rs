//! When someone who isn't looking is told, and in what words: the pure half of reaching them (`reach.rs` does it).
//!
//! These are `packages/protocol/src/reach.ts` in Rust, rule for rule and word for word. `tests/reach.json` is the
//! table both servers are held to, and it holds the emails as the TypeScript writes them (`tests/reach-mail.test.mjs`
//! makes and checks those), so a change to one side that the other lacks fails a test.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// with a window open somewhere: how long it has before a device is told
pub const WINDOW_MS: i64 = 45_000;
/// how long a message waits unread before it is emailed
pub const MAIL_MS: i64 = 10 * 60_000;
/// a huddle's invitation, to someone with a window open: how long before the email goes anyway
pub const HUDDLE_MAIL_MS: i64 = 60_000;
pub const CALL_GAP_MS: i64 = 10 * 60_000;
/// one email about unread messages an hour at most; a huddle's invitation is its own
pub const MAIL_GAP_MS: i64 = 60 * 60_000;
pub const DEVICES_MAX: usize = 10;
pub const MAIL_LINES: usize = 6;
const DAY: i64 = 1440;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    Mention,
    Everyone,
    Direct,
    Huddle,
}

impl Why {
    pub fn word(self) -> &'static str {
        match self {
            Why::Mention => "mention",
            Why::Everyone => "everyone",
            Why::Direct => "direct",
            Why::Huddle => "huddle",
        }
    }
    pub fn of(s: &str) -> Option<Why> {
        [Why::Mention, Why::Everyone, Why::Direct, Why::Huddle].into_iter().find(|w| w.word() == s)
    }
}

/// the hours a person isn't told on their devices, in minutes of their own day; `offset`: their clock, minutes east
/// of UTC, as their app last said it
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Quiet {
    pub from: i64,
    pub to: i64,
    pub offset: i64,
}

/// what a person chose
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prefs {
    /// email me about what I haven't read
    pub email: bool,
    /// put the words themselves in the email (else: who and where, and a way back)
    pub words: bool,
    pub quiet: Option<Quiet>,
    /// nothing on my devices until then (ms)
    pub paused_until: Option<i64>,
}

impl Default for Prefs {
    fn default() -> Self {
        Prefs { email: true, words: false, quiet: None, paused_until: None }
    }
}

/// a JSON number that is whole, as JavaScript counts it (`5` and `5.0` alike)
fn whole(v: &Value) -> Option<i64> {
    v.as_i64().or_else(|| v.as_f64().filter(|f| f.fract() == 0.0 && f.abs() < 9e15).map(|f| f as i64))
}

/// prefs as a request or a stored row says them: known fields only, each in range
pub fn read_prefs(raw: &Value, was: &Prefs) -> Prefs {
    let mut out = was.clone();
    if let Some(b) = raw["email"].as_bool() {
        out.email = b;
    }
    if let Some(b) = raw["words"].as_bool() {
        out.words = b;
    }
    match raw.get("pausedUntil") {
        Some(Value::Null) => out.paused_until = None,
        Some(v) => {
            if let Some(f) = v.as_f64() {
                out.paused_until = Some(f.floor().clamp(0.0, 9e15) as i64);
            }
        }
        None => {}
    }
    match raw.get("quiet") {
        Some(Value::Null) => out.quiet = None,
        Some(q) => {
            let within = |k: &str, lo: i64, hi: i64| whole(&q[k]).filter(|n| (lo..=hi).contains(n));
            if let (Some(from), Some(to), Some(offset)) = (within("from", 0, DAY - 1), within("to", 0, DAY - 1), within("offset", -14 * 60, 14 * 60)) {
                out.quiet = Some(Quiet { from, to, offset });
            }
        }
        None => {}
    }
    out
}

/// when a device may next be told: now, or when the pause and the quiet hours are over
pub fn held_until(p: &Prefs, now: i64) -> i64 {
    let mut at = now.max(p.paused_until.unwrap_or(0));
    if let Some(q) = p.quiet.as_ref().filter(|q| q.from != q.to) {
        let minute = (at.div_euclid(60_000) + q.offset).rem_euclid(DAY);
        let inside = if q.from < q.to { minute >= q.from && minute < q.to } else { minute >= q.from || minute < q.to };
        if inside {
            at = (at.div_euclid(60_000) + (q.to - minute).rem_euclid(DAY)) * 60_000;
        }
    }
    at
}

pub struct Ask<'a> {
    pub why: Why,
    /// who wrote it, as ChatParty's kind: only a person's words are emailed
    pub by: &'a str,
    /// they have ChatForm open in some window
    pub online: bool,
    pub prefs: &'a Prefs,
    pub now: i64,
    /// when their last email about unread messages went
    pub last_mail: Option<i64>,
    /// when the last email about a huddle from the same person went, or is to go
    pub last_call: Option<i64>,
}

/// when their devices are told, and when it is emailed (ms); None: not that way
#[derive(Debug, PartialEq, Eq)]
pub struct Plan {
    pub push: Option<i64>,
    pub mail: Option<i64>,
}

pub fn plan(a: &Ask) -> Plan {
    if a.by == "system" {
        return Plan { push: None, mail: None };
    }
    let huddle = a.why == Why::Huddle;
    let soon = a.now + if a.online && !huddle { WINDOW_MS } else { 0 };
    let held = held_until(a.prefs, soon);
    // a call is about now: one that lands in the quiet hours isn't told in the morning
    let push = if huddle && held > soon { None } else { Some(held) };
    let mail = if a.by != "person" || !a.prefs.email || a.why == Why::Everyone {
        None
    } else if huddle {
        // the same person calling again wakes the devices, and isn't another email
        (a.last_call.is_none_or(|t| t <= a.now - CALL_GAP_MS)).then_some(a.now + if a.online { HUDDLE_MAIL_MS } else { 0 })
    } else {
        Some((a.now + MAIL_MS).max(a.last_mail.map_or(0, |t| t + MAIL_GAP_MS)))
    };
    Plan { push, mail }
}

/// Does a message that just arrived concern this person, and how (`noticeFor`). `notify` is how they asked to hear
/// about the channel, None when they are not a member of it. (Whether they may see the channel at all is asked first.)
pub fn notice(message_type: &str, by_me: bool, archived: bool, channel_kind: &str, mentions: &[String], me: &str, notify: Option<&str>) -> Option<Why> {
    if by_me || archived || matches!(message_type, "system" | "draft") || notify == Some("none") {
        return None;
    }
    if mentions.iter().any(|m| m == me) {
        return Some(Why::Mention);
    }
    notify?;
    if matches!(channel_kind, "dm" | "group") {
        return Some(Why::Direct);
    }
    mentions.iter().any(|m| m == "channel" || m == "here").then_some(Why::Everyone)
}

/// is it asking someone into a huddle: one started where they are written to, or a link to one's card on a grid
pub fn asks_into_huddle(message_type: &str, place: Option<&Value>) -> bool {
    message_type == "huddle" || (message_type == "link" && place.is_some_and(|p| p["card"]["kind"] == "panel" && p["card"]["panel"] == "huddle"))
}

/// The push services a device's address may be on: the browsers' own. The address comes from the device, and the
/// server calls it, so anything else is refused.
pub fn push_address_ok(raw: &str) -> bool {
    if raw.len() > 2000 {
        return false;
    }
    let Ok(u) = url::Url::parse(raw) else { return false };
    let Some(url::Host::Domain(host)) = u.host() else { return false };
    let plain = |label: &str| !label.is_empty() && label.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    let under = |service: &str| host == service || host.strip_suffix(service).and_then(|p| p.strip_suffix('.')).is_some_and(|p| p.split('.').all(plain));
    u.scheme() == "https"
        && u.port().is_none()
        && u.username().is_empty()
        && u.password().is_none()
        && u.fragment().is_none_or(str::is_empty)
        && (host == "fcm.googleapis.com" || ["push.services.mozilla.com", "push.apple.com", "notify.windows.com"].iter().any(|s| under(s)))
}

// ---------- the words ----------

#[derive(Clone, Debug)]
pub struct Line {
    pub who: String,
    /// "#general", a group's name, or "" for a direct message
    pub place: String,
    pub why: Why,
    /// a huddle's name, when that is what they were asked into
    pub huddle: Option<String>,
    /// the message's words, only when the person asked for them
    pub words: Option<String>,
    pub url: String,
}

/// one line of plain words, at most `max` characters: no control characters, nothing that turns text around
pub fn one(s: &str, max: usize) -> String {
    let odd = |c: char| matches!(c, '\u{0}'..='\u{1f}' | '\u{7f}' | '\u{2028}' | '\u{2029}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    let flat: String = s.chars().map(|c| if odd(c) { ' ' } else { c }).collect();
    let t = flat.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() > max { format!("{}…", t.chars().take(max - 1).collect::<String>().trim_end()) } else { t }
}

/// what happened, in a sentence: a notification's title and an email's line
pub fn sentence(l: &Line) -> String {
    let who = Some(one(&l.who, 80)).filter(|w| !w.is_empty()).unwrap_or_else(|| "Someone".into());
    let place = one(&l.place, 80);
    let at = if place.is_empty() { String::new() } else { format!(" in {place}") };
    match l.why {
        Why::Huddle => format!("{who} is asking you into {}", l.huddle.as_deref().filter(|h| !h.is_empty()).map(|h| one(h, 80)).unwrap_or_else(|| "a huddle".into())),
        Why::Mention => format!("{who} mentioned you{at}"),
        Why::Everyone => format!("{who} wrote to everyone{at}"),
        Why::Direct => format!("{who} wrote to you{at}"),
    }
}

fn escape(s: &str) -> String {
    crate::auth::html_escape(s).replace('\'', "&#39;")
}

pub struct Mail {
    pub subject: String,
    pub text: String,
    pub html: String,
}

/// The email: one thing said, or several in one. Plain enough for any mail program: a sentence each, one button, and
/// where to turn it off. Nobody's words are in it unless the person asked for them.
pub fn mail(lines: &[Line], name: &str, settings_url: &str, off_url: &str) -> Mail {
    let first = &lines[0];
    let several = lines.len() > 1;
    let subject = if several { format!("{} messages are waiting for you in ChatForm", lines.len()) } else { sentence(first) };
    let shown = &lines[..lines.len().min(MAIL_LINES)];
    let more = lines.len() - shown.len();
    let go = if first.why == Why::Huddle {
        "Join the huddle"
    } else if several {
        "Open ChatForm"
    } else {
        "Open the conversation"
    };
    let why = "You get this because you haven't read it yet. Only you can see what it opens: you sign in as yourself.";
    let words = |l: &Line| l.words.as_deref().filter(|w| !w.is_empty()).map(|w| one(w, 280));

    let mut text = vec![];
    for l in shown {
        text.push(match words(l) {
            Some(w) => format!("{}:\n  {w}", sentence(l)),
            None => format!("{}.", sentence(l)),
        });
        text.extend([l.url.clone(), String::new()]);
    }
    if more > 0 {
        text.extend([format!("And {more} more."), String::new()]);
    }
    text.extend([why.to_string(), format!("Choose what reaches you: {settings_url}"), format!("Stop these emails: {off_url}")]);

    let rows: String = shown
        .iter()
        .enumerate()
        .map(|(i, l)| {
            let said = escape(&sentence(l));
            let said = if several { format!(r##"<a href="{}" style="color:#1c1b19">{said}</a>"##, escape(&l.url)) } else { said };
            let quoted = words(l)
                .map(|w| format!(r##"<p style="margin:6px 0 0;padding-left:12px;border-left:2px solid #d8d5cf;font-size:15px;line-height:22px;color:#4b4945">{}</p>"##, escape(&w)))
                .unwrap_or_default();
            format!(r##"<p style="margin:{}px 0 0;font-size:16px;line-height:24px;color:#1c1b19">{said}</p>{quoted}"##, if i > 0 { 16 } else { 0 })
        })
        .collect();
    let more = if more > 0 { format!(r##"<p style="margin:16px 0 0;font-size:15px;color:#4b4945">And {more} more.</p>"##) } else { String::new() };
    let html = format!(
        r##"<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#f5f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px"><tr><td style="padding:28px"><p style="margin:0 0 16px;font-size:13px;color:#6d6a64">ChatForm · {name}</p>{rows}{more}<p style="margin:24px 0 0"><a href="{url}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1c1b19;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">{go}</a></p><p style="margin:28px 0 0;font-size:12px;line-height:18px;color:#6d6a64">{why} <a href="{settings}" style="color:#6d6a64">Choose what reaches you</a> · <a href="{off}" style="color:#6d6a64">Stop these emails</a></p></td></tr></table></td></tr></table></body></html>"##,
        name = escape(&one(name, 80)),
        url = escape(&first.url),
        settings = escape(settings_url),
        off = escape(off_url),
    );
    Mail { subject: one(&subject, 160), text: text.join("\n"), html }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn table() -> Value {
        serde_json::from_str(include_str!("../tests/reach.json")).expect("the table both servers keep")
    }

    fn line(v: &Value) -> Line {
        let s = |k: &str| v[k].as_str().map(str::to_string);
        Line { who: s("who").unwrap(), place: s("where").unwrap(), why: Why::of(v["why"].as_str().unwrap()).unwrap(), huddle: s("huddle"), words: s("words"), url: s("url").unwrap_or_default() }
    }

    #[test]
    fn each_way_is_due_when_the_shared_table_says() {
        let t = table();
        let at = t["at"].as_i64().unwrap();
        for c in t["plans"].as_array().unwrap() {
            let a = &c["ask"];
            let mut prefs = read_prefs(&a["prefs"], &Prefs::default());
            if let Some(ms) = a["prefs"]["pausedFor"].as_i64() {
                prefs.paused_until = Some(at + ms);
            }
            let got = plan(&Ask {
                why: Why::of(a["why"].as_str().unwrap()).unwrap(),
                by: a["by"].as_str().unwrap(),
                online: a["online"].as_bool().unwrap(),
                prefs: &prefs,
                now: at,
                last_mail: a["lastMail"].as_i64().map(|m| at + m),
                last_call: a["lastCall"].as_i64().map(|m| at + m),
            });
            assert_eq!(json!([got.push.map(|p| p - at), got.mail.map(|m| m - at)]), json!([c["push"], c["mail"]]), "{}", c["name"]);
        }
    }

    #[test]
    fn only_a_browsers_own_push_service_is_called() {
        let t = table();
        for a in t["addresses"]["ok"].as_array().unwrap() {
            assert!(push_address_ok(a.as_str().unwrap()), "{a}");
        }
        for a in t["addresses"]["no"].as_array().unwrap() {
            assert!(!push_address_ok(a.as_str().unwrap()), "{a}");
        }
        assert!(!push_address_ok(&format!("https://fcm.googleapis.com/{}", "a".repeat(2000))));
    }

    #[test]
    fn the_words_are_the_shared_tables() {
        for s in table()["sentences"].as_array().unwrap() {
            assert_eq!(json!(sentence(&line(&s[0]))), s[1]);
        }
    }

    #[test]
    fn the_emails_are_the_ones_the_typescript_writes() {
        let t = table();
        let mails = t["mails"].as_array().expect("made by tests/reach-mail.test.mjs");
        assert!(mails.len() >= 4);
        for m in mails {
            let lines: Vec<Line> = m["lines"].as_array().unwrap().iter().map(line).collect();
            let got = mail(&lines, m["name"].as_str().unwrap(), m["settingsUrl"].as_str().unwrap(), m["offUrl"].as_str().unwrap());
            assert_eq!(json!(got.subject), m["subject"]);
            assert_eq!(json!(got.text), m["text"]);
            assert_eq!(json!(got.html), m["html"]);
        }
    }

    #[test]
    fn choices_are_read_field_by_field_each_in_range() {
        let d = Prefs::default();
        assert_eq!(read_prefs(&json!({ "email": "no", "words": 1, "quiet": { "from": 9999, "to": 1, "offset": 0 }, "pausedUntil": "x", "extra": 1 }), &d), d);
        let q = json!({ "from": 1320, "to": 420, "offset": -600 });
        let some = read_prefs(&json!({ "email": false, "quiet": q, "pausedUntil": 5.9 }), &d);
        assert_eq!(serde_json::to_value(&some).unwrap(), json!({ "email": false, "words": false, "quiet": q, "pausedUntil": 5 }));
        assert_eq!(read_prefs(&json!({ "quiet": null, "pausedUntil": null }), &some), Prefs { email: false, ..d });
    }

    #[test]
    fn what_concerns_a_person() {
        let (me, all) = (vec!["u_me".to_string()], vec!["channel".to_string()]);
        assert_eq!(notice("text", false, false, "open", &me, "u_me", None), Some(Why::Mention), "named where they can see it, member or not");
        assert_eq!(notice("text", false, false, "open", &all, "u_me", None), None, "@channel is for its members");
        assert_eq!(notice("text", false, false, "open", &all, "u_me", Some("all")), Some(Why::Everyone));
        assert_eq!(notice("text", false, false, "dm", &[], "u_me", Some("all")), Some(Why::Direct));
        assert_eq!(notice("text", false, false, "dm", &me, "u_me", Some("none")), None, "muted");
        assert_eq!(notice("text", true, false, "dm", &me, "u_me", Some("all")), None, "their own");
        assert_eq!(notice("system", false, false, "dm", &me, "u_me", Some("all")), None);
        assert_eq!(notice("text", false, true, "dm", &me, "u_me", Some("all")), None, "archived");
        let huddle = json!({ "card": { "kind": "panel", "panel": "huddle" } });
        assert!(asks_into_huddle("link", Some(&huddle)));
        assert!(!asks_into_huddle("text", Some(&huddle)) && !asks_into_huddle("link", Some(&json!({ "card": { "kind": "note" } }))));
    }
}
