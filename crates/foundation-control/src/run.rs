//! One run: look, ask for the next few steps, judge each, do it or don't, and look again.

use crate::act::{parse, Act, At};
use crate::floor::Verdict;
use crate::look::{Look, Machine, Part, Place};
use crate::mind::Mind;
use crate::script::{Scripts, Tally};
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

/// What it may do with the mouse and the keyboard, as the person said when they started it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Hands {
    /// nothing: one look, one plan
    Plan,
    /// each step once they have said yes to it
    Each,
    /// on its own, asking where the rules say to
    Free,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Look,
    Think,
    Say,
    Act,
    /// held back: refused by a rule or by the person, or it didn't work
    Refused,
    Done,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Step {
    /// seconds since it began
    pub t: f64,
    pub kind: Kind,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq)]
pub enum End {
    Done,
    Stopped,
    Failed(String),
}

/// What a run needs of whoever started it.
pub trait Host {
    fn step(&self, kind: Kind, text: &str);
    /// waits for the person. `what` has the words that would be typed; it is shown and never kept
    fn ask(&self, what: &str, why: &str) -> bool;
    fn stopped(&self) -> bool;
}

const MOST: usize = 8;
const TOLD: usize = 24;

fn wait(ms: u64, host: &dyn Host) {
    let until = Instant::now() + Duration::from_millis(ms);
    while Instant::now() < until && !host.stopped() {
        std::thread::sleep(Duration::from_millis(20).min(until.saturating_duration_since(Instant::now())));
    }
}

/// what it would land on: the part it names in the last look, or whatever has the keyboard this moment
fn target(act: &Act, look: &Look, machine: &mut dyn Machine) -> Result<(Place, Option<Part>), String> {
    match act.at() {
        Some(At::Part(n)) if look.part(At::Part(n)).is_none() => Err(format!("there is no #{n} in the list")),
        Some(At::Point(x, y)) if !look.holds(x, y) => Err(format!("{x}, {y} is outside the picture")),
        Some(at) => Ok((look.place.clone(), look.part(at).cloned())),
        None if matches!(act, Act::Type(..) | Act::Keys(_)) => machine.focus(),
        None => Ok((look.place.clone(), None)),
    }
}

pub fn run(task: &str, hands: Hands, scripts: &Scripts, machine: &mut dyn Machine, mind: &mut dyn Mind, host: &dyn Host) -> End {
    match working(task, hands, scripts, machine, mind, host) {
        _ if host.stopped() => End::Stopped,
        Ok(()) => End::Done,
        Err(why) => End::Failed(why),
    }
}

fn working(task: &str, hands: Hands, scripts: &Scripts, machine: &mut dyn Machine, mind: &mut dyn Mind, host: &dyn Host) -> Result<(), String> {
    let begun = Instant::now();
    let mut before: Vec<String> = Vec::new();
    let mut tally = Tally::default();
    let mut last = String::new();
    loop {
        tally.turns += 1;
        tally.seconds = begun.elapsed().as_secs() as i64;
        if let Some(why) = scripts.enough(tally) {
            return Err(why);
        }
        let look = machine.look()?;
        host.step(Kind::Look, &look.place.title);
        let says = scripts.turn(task, tally.turns as usize, &look, &before[before.len().saturating_sub(TOLD)..], hands == Hands::Plan)?;
        let reply = mind.reply(&says, &look.jpeg, &|| host.stopped())?;
        if host.stopped() {
            return Ok(());
        }
        tally.same = if reply == last { tally.same + 1 } else { 1 };
        last.clone_from(&reply);

        // something was done since the look: #N and X Y no longer hold
        let mut moved = false;
        let (mut did, mut held, mut spoke) = (0, false, false);
        for line in reply.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with("```")) {
            if host.stopped() {
                return Ok(());
            }
            let act = match parse(line) {
                None => {
                    host.step(Kind::Think, line);
                    continue;
                }
                Some(Err(why)) => {
                    before.push(format!("\u{201c}{line}\u{201d} was not understood: {why}"));
                    held = true;
                    break;
                }
                Some(Ok(act)) => act,
            };
            match &act {
                Act::Think(w) => {
                    host.step(Kind::Think, w);
                    before.push(format!("You thought: {w}"));
                    continue;
                }
                Act::Say(w) => {
                    host.step(Kind::Say, w);
                    before.push(format!("You told the person: {w}"));
                    spoke = true;
                    continue;
                }
                Act::Done(w) if did == 0 && !held => {
                    host.step(Kind::Done, w);
                    return Ok(());
                }
                Act::Done(_) => {
                    before.push("You said it was done in the same reply as steps. Look at this picture, and say done if it shows the result.".into());
                    break;
                }
                Act::Wait(ms) => {
                    wait(*ms, host);
                    did += 1;
                    continue;
                }
                _ => {}
            }
            if did >= MOST {
                before.push(format!("Only {MOST} steps are taken from one reply. The rest were not done."));
                break;
            }
            if moved && act.at().is_some() && hands != Hands::Plan {
                before.push(format!("\u{201c}{line}\u{201d} was not done: the window had changed since the list was made."));
                break;
            }
            let (place, part) = match target(&act, &look, machine) {
                Ok(t) => t,
                Err(why) => {
                    before.push(format!("\u{201c}{line}\u{201d} was not done: {why}."));
                    held = true;
                    break;
                }
            };
            let plain = scripts.plain(&act, task, &place, part.as_ref());
            let verdict = scripts.judge(&act, task, &place, part.as_ref());
            if let Verdict::Refuse(why) = &verdict {
                host.step(Kind::Refused, &format!("{plain}. {why}"));
                before.push(format!("{plain}: refused. {why}"));
                held = true;
                break;
            }
            if hands == Hands::Plan {
                did += 1;
                host.step(Kind::Act, &if matches!(verdict, Verdict::Ask(_)) { format!("{plain} (it would ask you first)") } else { plain });
                continue;
            }
            let why = match verdict {
                Verdict::Ask(why) => Some(why),
                _ if hands == Hands::Each => Some(String::new()),
                _ => None,
            };
            if let Some(why) = why {
                let what = match &act {
                    Act::Type(_, text) => format!("{plain}: \u{201c}{text}\u{201d}"),
                    _ => plain.clone(),
                };
                let yes = host.ask(&what, &why);
                if host.stopped() {
                    return Ok(());
                }
                if !yes {
                    host.step(Kind::Refused, &format!("{plain}. You said no."));
                    before.push(format!("{plain}: the person said no. Don't do it another way. Say what you would need, or go on without it."));
                    held = true;
                    break;
                }
                // it may be somewhere else by the time they answer
                match target(&act, &look, machine) {
                    Ok(now) if (&now.0, now.1.as_ref().map(same)) == (&place, part.as_ref().map(same)) => {}
                    _ => {
                        before.push(format!("{plain}: not done, since the window changed while the person was asked."));
                        break;
                    }
                }
            }
            match machine.act(&act, &look, &|| host.stopped()) {
                Ok(()) => {
                    did += 1;
                    moved |= !matches!(act, Act::Scroll(None, _));
                    host.step(Kind::Act, &plain);
                    before.push(format!("{plain}: done"));
                    wait(scripts.settle(act.verb()), host);
                }
                Err(_) if host.stopped() => return Ok(()),
                Err(why) => {
                    host.step(Kind::Refused, &format!("{plain}. {why}"));
                    before.push(format!("{plain}: it didn't work. {why}"));
                    held = true;
                    break;
                }
            }
        }
        if hands == Hands::Plan {
            return if did > 0 || spoke || held { Ok(()) } else { Err("It gave no steps.".into()) };
        }
        if did == 0 && !held {
            // only words: it is waiting for the person
            return if spoke { Ok(()) } else { Err("It gave no steps.".into()) };
        }
        tally.refused = if held && did == 0 { tally.refused + 1 } else { 0 };
    }
}

/// a part as the person was told of it: where it is or what it holds may have changed by a letter
fn same(p: &Part) -> (&str, &str, bool) {
    (&p.role, &p.name, p.secret)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::look::Pretend;
    use std::cell::{Cell, RefCell};

    struct Says(Vec<&'static str>, usize, Vec<String>);
    impl Mind for Says {
        fn reply(&mut self, says: &str, _: &[u8], _: &dyn Fn() -> bool) -> Result<String, String> {
            self.2.push(says.into());
            self.1 += 1;
            Ok(self.0[(self.1 - 1).min(self.0.len() - 1)].into())
        }
    }
    /// a window that keeps what was done to it
    #[derive(Default)]
    struct Desk {
        did: Vec<Act>,
        focus: Option<Part>,
        app: &'static str,
        elsewhere_after: Option<usize>,
        asked: usize,
    }
    impl Machine for Desk {
        fn look(&mut self) -> Result<Look, String> {
            let mut l = Pretend.look()?;
            l.place.app = self.app.into();
            Ok(l)
        }
        fn focus(&mut self) -> Result<(Place, Option<Part>), String> {
            self.asked += 1;
            let mut place = self.look()?.place;
            if self.elsewhere_after.is_some_and(|n| self.asked > n) {
                place.app = "other".into();
            }
            Ok((place, self.focus.clone()))
        }
        fn act(&mut self, act: &Act, _: &Look, _: &dyn Fn() -> bool) -> Result<(), String> {
            self.did.push(act.clone());
            Ok(())
        }
    }
    #[derive(Default)]
    struct Told {
        steps: RefCell<Vec<(Kind, String)>>,
        asks: RefCell<Vec<String>>,
        yes: bool,
        stop_on_ask: bool,
        stop: Cell<bool>,
    }
    impl Host for Told {
        fn step(&self, kind: Kind, text: &str) {
            self.steps.borrow_mut().push((kind, text.into()));
        }
        fn ask(&self, what: &str, why: &str) -> bool {
            self.asks.borrow_mut().push(format!("{what} | {why}"));
            self.stop.set(self.stop_on_ask);
            self.yes
        }
        fn stopped(&self) -> bool {
            self.stop.get()
        }
    }
    fn go(hands: Hands, desk: &mut Desk, host: &Told, replies: &[&'static str]) -> (End, Vec<String>) {
        let mut mind = Says(replies.to_vec(), 0, vec![]);
        // no waiting for a window that isn't there
        let quick = Scripts::of(&[("a", include_str!("../scripts/ask.rhai")), ("p", &include_str!("../scripts/pace.rhai").replace("1500", "0").replace("500,", "0,").replace("200", "0")), ("r", include_str!("../scripts/rules.rhai"))]).unwrap();
        (run("find trains", hands, &quick, desk, &mut mind, host), mind.2)
    }

    #[test]
    fn a_plan_touches_nothing_and_ends_after_one_look() {
        let (mut desk, told) = (Desk::default(), Told::default());
        let (end, asked) = go(Hands::Plan, &mut desk, &told, &["think \"hm\"\npress #1\npress #3\nkeys win+r\npress #2"]);
        assert_eq!((end, asked.len(), desk.did.len(), told.asks.borrow().len()), (End::Done, 1, 0, 0));
        let steps: Vec<_> = told.steps.borrow().iter().map(|s| s.0).collect();
        assert_eq!(steps, [Kind::Look, Kind::Think, Kind::Act, Kind::Act, Kind::Refused]);
        assert!(told.steps.borrow()[3].1.ends_with("(it would ask you first)"));
    }

    #[test]
    fn it_works_look_by_look_and_is_done_only_once_it_has_seen_so() {
        let (mut desk, told) = (Desk { focus: Some(Part { role: "field".into(), name: "Search".into(), ..Part::default() }), ..Desk::default() }, Told::default());
        let (end, asked) = go(Hands::Free, &mut desk, &told, &["press #1\ntype \"trains\"\nkeys enter\npress #2\ndone \"x\"", "done \"Found\""]);
        assert_eq!(end, End::Done);
        // what named a part after the window had changed waits for the next look, and so does "done"
        assert_eq!(desk.did.iter().map(Act::verb).collect::<Vec<_>>(), ["press", "type", "keys"]);
        assert!(asked[1].contains("had changed since the list was made"));
        assert!(told.asks.borrow().is_empty());
        assert_eq!(told.steps.borrow().last().unwrap(), &(Kind::Done, "Found".to_string()));
    }

    #[test]
    fn a_no_is_a_no_and_a_yes_holds_only_for_what_was_shown() {
        let (mut desk, told) = (Desk::default(), Told::default());
        let (_, asked) = go(Hands::Free, &mut desk, &told, &["press #3", "say \"I would need you to send it.\""]);
        assert!(desk.did.is_empty() && asked[1].contains("the person said no"));

        let (mut desk, told) = (Desk::default(), Told { yes: true, ..Told::default() });
        go(Hands::Free, &mut desk, &told, &["press #3", "done \"sent\""]);
        assert_eq!(desk.did.len(), 1);

        // the keyboard is somewhere else by the time they say yes
        let (mut desk, told) = (Desk { elsewhere_after: Some(1), ..Desk::default() }, Told { yes: true, ..Told::default() });
        go(Hands::Free, &mut desk, &told, &["type \"hello\"", "done \"x\""]);
        assert!(desk.did.is_empty());
    }

    #[test]
    fn each_step_is_asked_where_a_person_wanted_that_with_the_words_that_would_be_typed() {
        let (mut desk, told) = (Desk::default(), Told { yes: true, ..Told::default() });
        go(Hands::Each, &mut desk, &told, &["type #1 \"trains\"", "done \"x\""]);
        assert_eq!(told.asks.borrow().len(), 1);
        assert!(told.asks.borrow()[0].contains("trains"));
        // shown, and not kept
        assert!(!told.steps.borrow().iter().any(|s| s.1.contains("trains")));
    }

    #[test]
    fn it_stops_where_it_is_and_gives_up_rather_than_go_round() {
        let (mut desk, told) = (Desk::default(), Told { yes: true, stop_on_ask: true, ..Told::default() });
        assert_eq!(go(Hands::Each, &mut desk, &told, &["press #1"]).0, End::Stopped);
        assert!(desk.did.is_empty());

        let (mut desk, told) = (Desk { app: "cmd", ..Desk::default() }, Told::default());
        let (end, asked) = go(Hands::Free, &mut desk, &told, &["press #1", "press #2"]);
        assert!(matches!(end, End::Failed(_)) && desk.did.is_empty() && asked.len() <= 5);

        for nothing in ["", "```\n```", "I am not sure what you mean."] {
            let (mut desk, told) = (Desk::default(), Told::default());
            assert!(matches!(go(Hands::Free, &mut desk, &told, &[nothing]).0, End::Failed(_)), "{nothing:?}");
        }
    }
}
