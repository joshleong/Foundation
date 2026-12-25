//! Parse only the three Foundation destinations. Never forward the operating
//! system's URL, other arguments or working directory to the page.

use std::ffi::OsStr;
use std::sync::Mutex;

const MEETINGS: &str = "foundation://grid/company/meetings";
const HUDDLE: &str = "foundation://huddle/";
const CHAT: &str = "foundation://chat/";

#[derive(Debug, PartialEq)]
pub enum Destination {
    Meetings,
    Huddle { board: String, portal: String },
    /// ChatForm at one message: its channel, and its number there
    Chat { channel: String, seq: u64 },
}

fn valid_id(id: &str) -> bool {
    (1..=80).contains(&id.len())
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}

/// a message's number, written one way: digits, no sign, no leading zero, never past what a page's number holds
fn valid_seq(seq: &str) -> Option<u64> {
    let plain = (1..=15).contains(&seq.len())
        && !seq.starts_with('0')
        && seq.bytes().all(|c| c.is_ascii_digit());
    seq.parse().ok().filter(|_| plain)
}

/// The caller removes the executable name for CLI deliveries. macOS sends
/// URL opens directly, without an executable name.
pub fn destination<T: AsRef<OsStr>>(mut args: impl Iterator<Item = T>) -> Option<Destination> {
    let first = args.next()?;
    if args.next().is_some() {
        return None;
    }
    let link = first.as_ref().to_str()?;
    if link == MEETINGS {
        return Some(Destination::Meetings);
    }
    if let Some(rest) = link.strip_prefix(CHAT) {
        let (channel, seq) = rest.split_once('/')?;
        let seq = valid_seq(seq).filter(|_| valid_id(channel))?;
        return Some(Destination::Chat { channel: channel.to_owned(), seq });
    }
    let (board, portal) = link.strip_prefix(HUDDLE)?.split_once('/')?;
    (valid_id(board) && valid_id(portal)).then(|| Destination::Huddle {
        board: board.to_owned(),
        portal: portal.to_owned(),
    })
}

/// The most recent valid request waits for a signed-in page. One subscriber
/// consumes it, even if startup and a warm launch both triggered a check.
#[derive(Default)]
pub struct TeamLink(Mutex<Option<Destination>>);

impl TeamLink {
    pub fn request(&self, link: Destination) {
        *self.0.lock().expect("team link") = Some(link);
    }

    pub fn take(&self) -> Option<Destination> {
        self.0.lock().expect("team link").take()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_one_exact_meetings_link() {
        assert_eq!(
            destination([MEETINGS].into_iter()),
            Some(Destination::Meetings)
        );
        assert_eq!(destination(std::iter::empty::<String>()), None);
        for bad in [
            "https://grid/company/meetings",
            "foundation://grid/company/meetings/",
            "foundation://grid/company/meetings?token=abc",
            "foundation://grid/company/meetings#login",
            "foundation://user@grid/company/meetings",
            "foundation://grid/company/%6deetings",
            "foundation://grid/company/elsewhere/../meetings",
            "foundation://grid/elsewhere/meetings",
            "foundation://grid/company/meetings --other",
            "--other",
        ] {
            assert_eq!(destination([bad].into_iter()), None);
            assert_eq!(destination([bad, MEETINGS].into_iter()), None);
            assert_eq!(destination([MEETINGS, bad].into_iter()), None);
        }
    }

    #[test]
    fn launch_is_delivered_once_and_later_opens_still_work() {
        let pending = TeamLink::default();
        assert_eq!(pending.take(), None);
        pending.request(Destination::Meetings);
        pending.request(Destination::Meetings);
        assert_eq!(pending.take(), Some(Destination::Meetings));
        assert_eq!(pending.take(), None);
        pending.request(Destination::Meetings);
        assert_eq!(pending.take(), Some(Destination::Meetings));
    }

    #[test]
    fn huddle_links_are_two_bounded_ids_and_no_other_input() {
        let url = "foundation://huddle/review-4/PnL_2";
        let expected = Destination::Huddle {
            board: "review-4".into(),
            portal: "PnL_2".into(),
        };
        let pending = TeamLink::default();
        pending.request(Destination::Meetings);
        pending.request(destination([url].into_iter()).unwrap());
        assert_eq!(pending.take(), Some(expected));
        assert_eq!(pending.take(), None);
        assert!(destination([format!("{HUDDLE}{0}/{0}", "a".repeat(80))].into_iter()).is_some());
        assert_eq!(destination([url, "--other"].into_iter()), None);
        assert_eq!(destination(["--other", url].into_iter()), None);
        for bad in [
            "https://huddle/a/b",
            "foundation://user@huddle/a/b",
            "foundation://huddle:80/a/b",
            "foundation://huddle/a",
            "foundation://huddle//p",
            "foundation://huddle/a/",
            "foundation://huddle/a/b/",
            "foundation://huddle/a/b/c",
            "foundation://huddle/a/b?token=x",
            "foundation://huddle/a/b#x",
            "foundation://huddle/a/%2F",
            "foundation://huddle/a/../b",
            "foundation://huddle/a/ß",
            "foundation://huddle/a/b\n",
            &format!("{HUDDLE}{}/b", "a".repeat(81)),
            &format!("{HUDDLE}a/{}", "b".repeat(81)),
        ] {
            assert_eq!(destination([bad].into_iter()), None);
        }
    }

    #[test]
    fn chat_links_are_one_channel_one_number_and_no_other_input() {
        let url = "foundation://chat/ch_9-Z/12";
        assert_eq!(
            destination([url].into_iter()),
            Some(Destination::Chat { channel: "ch_9-Z".into(), seq: 12 })
        );
        assert!(destination([format!("{CHAT}{}/999999999999999", "a".repeat(80))].into_iter()).is_some());
        assert_eq!(destination([url, "--other"].into_iter()), None);
        assert_eq!(destination(["--other", url].into_iter()), None);
        for bad in [
            "https://chat/a/1",
            "foundation://user@chat/a/1",
            "foundation://chat:80/a/1",
            "foundation://chat",
            "foundation://chat/a",
            "foundation://chat/a/",
            "foundation://chat//1",
            "foundation://chat/a/1/",
            "foundation://chat/a/1/2",
            "foundation://chat/a/t/b",
            "foundation://chat/a/0",
            "foundation://chat/a/01",
            "foundation://chat/a/+1",
            "foundation://chat/a/-1",
            "foundation://chat/a/1.5",
            "foundation://chat/a/1?token=x",
            "foundation://chat/a/1#x",
            "foundation://chat/a/1\n",
            "foundation://chat/../a/1",
            "foundation://chat/%61/1",
            "foundation://chat/\u{df}/1",
            "foundation://chat/a/\u{661}",
            "foundation://chat/a/1234567890123456",
            &format!("{CHAT}{}/1", "a".repeat(81)),
        ] {
            assert_eq!(destination([bad].into_iter()), None, "{bad}");
        }
    }
}
