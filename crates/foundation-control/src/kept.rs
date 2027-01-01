//! The one run going on, what it asks, and what was done before: a folder for each, with its head and its steps.
//! Neither a picture nor what was typed is ever written down.

use crate::look::{Machine, Pretend};
use crate::mind::{find_claude, Claude, Mind, Practice, Who};
use crate::run::{run, End, Hands, Host, Kind, Step};
use crate::script::Scripts;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// as many runs as the history shows
const KEPT: usize = 50;
const LONGEST: usize = 2000;
/// a question nobody answers is a no
const PATIENCE: Duration = Duration::from_secs(180);

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Running,
    Done,
    Stopped,
    Failed,
}

/// What a person pressed Start on.
#[derive(Clone, Debug, Deserialize)]
pub struct Ask {
    pub task: String,
    pub who: Who,
    pub hands: Hands,
    /// they were told pictures of the window go to the model's maker, and pressed anyway
    #[serde(default)]
    pub share: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Question {
    pub n: u32,
    pub what: String,
    pub why: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Head {
    pub id: String,
    /// milliseconds since 1970
    pub at: u64,
    pub task: String,
    pub who: Who,
    pub hands: Hands,
    pub state: State,
    /// why it failed, or what stopped it
    pub why: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Run {
    #[serde(flatten)]
    pub head: Head,
    pub steps: Vec<Step>,
    /// waiting for the person's yes or no; never written down
    pub asks: Option<Question>,
}

/// What a run and the presses that steer it share.
#[derive(Default)]
struct Reins {
    stop: AtomicBool,
    why: Mutex<Option<String>>,
    /// the question being asked, and its answer once there is one
    asked: Mutex<(u32, Option<bool>, bool)>,
    answered: Condvar,
}

impl Reins {
    fn stop(&self, why: Option<&str>) {
        if !self.stop.swap(true, Ordering::SeqCst) {
            *held(&self.why) = why.map(str::to_string);
        }
        // under the lock, so a wait that has just looked can't miss it
        let _asked = held(&self.asked);
        self.answered.notify_all();
    }
}

struct Going {
    run: Arc<Mutex<Run>>,
    reins: Arc<Reins>,
}

type Tell = dyn Fn(&Run) + Send + Sync;

pub struct Keeper {
    dir: PathBuf,
    going: Mutex<Option<Going>>,
    tell: Box<Tell>,
}

fn held<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn short(s: &str) -> String {
    s.trim().chars().take(LONGEST).collect()
}

fn write_head(dir: &Path, head: &Head) -> Result<(), String> {
    fs::write(dir.join("run.json"), serde_json::to_vec(head).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn read_run(dir: &Path) -> Option<Run> {
    let mut head: Head = serde_json::from_slice(&fs::read(dir.join("run.json")).ok()?).ok()?;
    // read from its folder, it isn't the one going on: the app was closed while it ran
    if head.state == State::Running {
        head.state = State::Stopped;
    }
    let steps = fs::read(dir.join("steps.jsonl")).unwrap_or_default();
    let steps = String::from_utf8_lossy(&steps).lines().filter_map(|l| serde_json::from_str(l).ok()).collect();
    Some(Run { head, steps, asks: None })
}

/// the run's own end of it
struct Working<'a> {
    keeper: &'a Keeper,
    run: Arc<Mutex<Run>>,
    reins: Arc<Reins>,
    log: Option<Mutex<fs::File>>,
    begun: Instant,
}

impl Working<'_> {
    fn change(&self, f: impl FnOnce(&mut Run)) {
        let now = {
            let mut run = held(&self.run);
            f(&mut run);
            run.clone()
        };
        (self.keeper.tell)(&now);
    }
}

impl Host for Working<'_> {
    fn step(&self, kind: Kind, text: &str) {
        let step = Step { t: self.begun.elapsed().as_secs_f64(), kind, text: short(text) };
        if let (Some(log), Ok(line)) = (&self.log, serde_json::to_string(&step)) {
            let _ = writeln!(held(log), "{line}");
        }
        self.change(|r| r.steps.push(step));
    }

    fn ask(&self, what: &str, why: &str) -> bool {
        let n = {
            let mut asked = held(&self.reins.asked);
            *asked = (asked.0 + 1, None, true);
            asked.0
        };
        self.change(|r| r.asks = Some(Question { n, what: what.into(), why: why.into() }));
        let until = Instant::now() + PATIENCE;
        let yes = {
            let mut asked = held(&self.reins.asked);
            while asked.1.is_none() && !self.stopped() && Instant::now() < until {
                asked = self.reins.answered.wait_timeout(asked, Duration::from_millis(500)).unwrap_or_else(|e| e.into_inner()).0;
            }
            asked.1.unwrap_or(false)
        };
        self.change(|r| r.asks = None);
        // the press that answered is the person's own: a moment for it to end before hands are watched again
        std::thread::sleep(Duration::from_millis(250));
        held(&self.reins.asked).2 = false;
        yes
    }

    fn stopped(&self) -> bool {
        self.reins.stop.load(Ordering::SeqCst)
    }
}

impl Keeper {
    /// `tell` hears the whole run again each time it changes.
    pub fn new(dir: PathBuf, tell: impl Fn(&Run) + Send + Sync + 'static) -> Arc<Keeper> {
        Arc::new(Keeper { dir, going: Mutex::new(None), tell: Box::new(tell) })
    }

    /// who can plan here
    pub fn minds() -> Vec<Who> {
        let mut all = vec![Who::Practice];
        if crate::SUPPORTED && find_claude().is_some() {
            all.push(Who::Claude);
        }
        all
    }

    /// A person's press, and nothing else, may call this: the caller sees to that.
    pub fn start(self: &Arc<Self>, ask: Ask) -> Result<Run, String> {
        let task = short(&ask.task);
        if task.is_empty() {
            return Err("Say what it should do.".into());
        }
        let hands = if ask.who == Who::Practice { Hands::Plan } else { ask.hands };
        if ask.who == Who::Claude && !ask.share {
            return Err("Pictures of the window in front would go to Anthropic. Say yes to that first.".into());
        }
        let claude = match ask.who {
            Who::Practice => None,
            Who::Claude if !crate::SUPPORTED => return Err("Control works on Windows for now.".into()),
            Who::Claude => Some(find_claude().ok_or("Claude Code isn't installed on this computer.")?),
        };
        // held until it is running, so two presses are one run
        let mut going = held(&self.going);
        if going.is_some() {
            return Err("Control is already at work. Stop it first.".into());
        }
        let scripts = Scripts::new()?;
        let at = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
        let head = Head { id: at.to_string(), at, task: task.clone(), who: ask.who, hands, state: State::Running, why: None };
        let dir = self.dir.join(&head.id);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        write_head(&dir, &head)?;
        let log = fs::File::create(dir.join("steps.jsonl")).ok().map(Mutex::new);
        let first = Run { head, steps: Vec::new(), asks: None };
        let (run_, reins) = (Arc::new(Mutex::new(first.clone())), Arc::new(Reins::default()));
        *going = Some(Going { run: run_.clone(), reins: reins.clone() });
        drop(going);
        let keeper = self.clone();
        std::thread::spawn(move || {
            let host = Working { keeper: &keeper, run: run_, reins, log, begun: Instant::now() };
            // a fault in it ends the run, not the app, and never leaves one that can't be started again
            let end = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| work(&task, hands, claude.as_deref(), &dir, &scripts, &host)))
                .unwrap_or_else(|_| End::Failed("Control met a fault of its own.".into()));
            let (state, why) = match end {
                End::Done => (State::Done, None),
                End::Stopped => (State::Stopped, held(&host.reins.why).clone()),
                End::Failed(why) => (State::Failed, Some(short(&why))),
            };
            *held(&keeper.going) = None;
            host.change(|r| {
                (r.head.state, r.head.why, r.asks) = (state, why, None);
                let _ = write_head(&dir, &r.head);
            });
        });
        Ok(first)
    }

    pub fn stop(&self) {
        if let Some(g) = held(&self.going).as_ref() {
            g.reins.stop(None);
        }
    }

    /// The person's yes or no to question `n` of run `id`. One that isn't being asked changes nothing.
    pub fn answer(&self, id: &str, n: u32, yes: bool) -> bool {
        let going = held(&self.going);
        let Some(g) = going.as_ref().filter(|g| held(&g.run).head.id == id) else { return false };
        let mut asked = held(&g.reins.asked);
        if asked.0 != n || asked.1.is_some() || !asked.2 {
            return false;
        }
        asked.1 = Some(yes);
        g.reins.answered.notify_all();
        true
    }

    /// what it has done here, newest first
    pub fn runs(&self) -> Vec<Run> {
        let now = held(&self.going).as_ref().map(|g| held(&g.run).clone());
        let mut dirs: Vec<PathBuf> = fs::read_dir(&self.dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
        // named by when they began
        dirs.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
        let id = now.as_ref().map(|r| r.head.id.clone());
        let before = dirs.iter().filter(|d| d.file_name().map(|n| n.to_string_lossy().into_owned()) != id).filter_map(|d| read_run(d));
        now.into_iter().chain(before).take(KEPT).collect()
    }

    /// The history goes, but for the run that is going on.
    pub fn clear(&self) -> Result<(), String> {
        let id = held(&self.going).as_ref().map(|g| held(&g.run).head.id.clone());
        for d in fs::read_dir(&self.dir).into_iter().flatten().flatten().filter(|d| Some(d.file_name().to_string_lossy().into_owned()) != id) {
            if d.path().join("run.json").is_file() {
                fs::remove_dir_all(d.path()).map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }
}

fn work(task: &str, hands: Hands, claude: Option<&Path>, dir: &Path, scripts: &Scripts, host: &Working) -> End {
    let Some(exe) = claude else {
        return run(task, hands, scripts, &mut Pretend, &mut Practice, host);
    };
    let mut mind: Box<dyn Mind> = match scripts.how().and_then(|how| Claude::start(exe, dir, &how)) {
        Ok(c) => Box::new(c),
        Err(why) => return End::Failed(why),
    };
    let (mut machine, _watch) = match native(hands, host) {
        Ok(m) => m,
        Err(why) => return End::Failed(why),
    };
    run(task, hands, scripts, machine.as_mut(), mind.as_mut(), host)
}

/// This computer, and while it may be worked, a watch on the person's own hands: theirs always come first.
#[cfg(windows)]
#[allow(clippy::type_complexity)]
fn native(hands: Hands, host: &Working) -> Result<(Box<dyn Machine>, Option<crate::windows::Watch>), String> {
    let machine = crate::windows::Native::new()?;
    let watch = (hands != Hands::Plan).then(|| {
        let (asking, stopping) = (host.reins.clone(), host.reins.clone());
        crate::windows::Watch::new(
            Box::new(move || held(&asking.asked).2),
            Box::new(move |why| stopping.stop(Some(why))),
        )
    });
    Ok((Box::new(machine), watch.transpose()?))
}

#[cfg(not(windows))]
fn native(_: Hands, _: &Working) -> Result<(Box<dyn Machine>, Option<()>), String> {
    Err("Control works on Windows for now.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn here(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fdn-control-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }
    fn ask(task: &str, who: Who, share: bool) -> Ask {
        Ask { task: task.into(), who, hands: Hands::Free, share }
    }
    fn ended(k: &Keeper) -> Run {
        for _ in 0..200 {
            std::thread::sleep(Duration::from_millis(25));
            if held(&k.going).is_none() {
                std::thread::sleep(Duration::from_millis(50));
                return k.runs().remove(0);
            }
        }
        panic!("it went on");
    }

    #[test]
    fn practice_is_followed_kept_and_cleared_and_never_has_hands() {
        let dir = here("practice");
        let told = Arc::new(Mutex::new(0));
        let count = told.clone();
        let k = Keeper::new(dir.clone(), move |_| *held(&count) += 1);
        assert!(k.start(ask("  ", Who::Practice, false)).is_err());
        let first = k.start(ask("find trains", Who::Practice, false)).unwrap();
        assert_eq!((first.head.state, first.head.hands), (State::Running, Hands::Plan));
        assert!(k.start(ask("again", Who::Practice, false)).unwrap_err().contains("already"));
        k.clear().unwrap();
        let run = ended(&k);
        assert_eq!((run.head.state, run.head.id), (State::Done, first.head.id));
        let kinds: Vec<_> = run.steps.iter().map(|s| s.kind).collect();
        assert_eq!(kinds, [Kind::Look, Kind::Think, Kind::Say, Kind::Act, Kind::Act, Kind::Act, Kind::Act]);
        assert!(!run.steps.iter().any(|s| s.text.contains("train times")), "what is typed is not kept");
        assert!(*held(&told) >= 8);
        k.clear().unwrap();
        assert!(k.runs().is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_stop_ends_it_and_one_left_by_a_closed_app_was_stopped() {
        let dir = here("stop");
        let k = Keeper::new(dir.clone(), |_| {});
        k.start(ask("x", Who::Practice, false)).unwrap();
        k.stop();
        assert_eq!(ended(&k).head.state, State::Stopped);
        let left = dir.join("7");
        fs::create_dir_all(&left).unwrap();
        write_head(&left, &Head { id: "7".into(), at: 7, task: "x".into(), who: Who::Practice, hands: Hands::Plan, state: State::Running, why: None }).unwrap();
        fs::write(left.join("steps.jsonl"), "{\"t\":0.1,\"kind\":\"say\",\"text\":\"hi\"}\n{\"t\":0.2,\"ki").unwrap();
        let last = k.runs().pop().unwrap();
        assert_eq!((last.head.state, last.steps.len()), (State::Stopped, 1));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn nothing_is_shared_without_a_yes() {
        let k = Keeper::new(here("share"), |_| {});
        assert!(k.start(ask("x", Who::Claude, false)).unwrap_err().contains("Anthropic"));
        assert!(k.runs().is_empty());
    }

    #[test]
    fn only_the_question_being_asked_can_be_answered_and_once() {
        let dir = here("ask");
        let k = Keeper::new(dir.clone(), |_| {});
        let head = Head { id: "9".into(), at: 9, task: "x".into(), who: Who::Claude, hands: Hands::Each, state: State::Running, why: None };
        let (run, reins) = (Arc::new(Mutex::new(Run { head, steps: vec![], asks: None })), Arc::new(Reins::default()));
        *held(&k.going) = Some(Going { run: run.clone(), reins: reins.clone() });
        assert!(!k.answer("9", 0, true), "nothing is being asked");
        let asker = k.clone();
        let (r, g) = (run.clone(), reins.clone());
        let t = std::thread::spawn(move || {
            let host = Working { keeper: &asker, run: r, reins: g, log: None, begun: Instant::now() };
            (host.ask("Press Send", ""), host.ask("Press Pay", ""))
        });
        let until = |n: u32| {
            while held(&run).asks.as_ref().map(|q| q.n) != Some(n) {
                std::thread::sleep(Duration::from_millis(5));
            }
        };
        until(1);
        assert!(!k.answer("8", 1, true) && !k.answer("9", 2, true));
        assert!(k.answer("9", 1, true) && !k.answer("9", 1, false));
        until(2);
        // stopped while it asks: that is a no
        k.stop();
        assert_eq!(t.join().unwrap(), (true, false));
    }
}
