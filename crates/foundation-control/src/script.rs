//! The Rhai half: how a model is asked, what a person is asked about first, and when a run gives up (`scripts/*.rhai`).
//!
//! A script decides, and never does: it is handed values and gives values back. It has no files, no network, no clock
//! and no way to reach the computer, and it is stopped if it runs away. Where one fails, the careful answer is taken:
//! the person is asked, or the run ends. `floor.rs` stands under all of it, and no script can loosen that.

use crate::act::{Act, At, Press};
use crate::floor::{self, Verdict};
use crate::look::{Look, Part, Place};
use rhai::{Dynamic, Engine, EvalAltResult, Map, Module, Scope, AST};
use serde::Serialize;

/// what every build carries
const BUILT_IN: [(&str, &str); 3] = [
    ("ask.rhai", include_str!("../scripts/ask.rhai")),
    ("pace.rhai", include_str!("../scripts/pace.rhai")),
    ("rules.rhai", include_str!("../scripts/rules.rhai")),
];
const FUNCTIONS: [(&str, usize); 6] = [("how", 0), ("turn", 1), ("rule", 1), ("settle", 1), ("enough", 1), ("plain", 1)];

pub struct Scripts {
    engine: Engine,
    ast: AST,
}

/// what came of a look, for `enough`
#[derive(Clone, Copy, Debug, Default, Serialize)]
pub struct Tally {
    pub turns: i64,
    pub seconds: i64,
    pub refused: i64,
    pub same: i64,
}

fn answer(say: &str, why: &str) -> Map {
    Map::from([("say".into(), say.to_string().into()), ("why".into(), why.to_string().into())])
}

fn engine() -> Engine {
    let mut e = Engine::new();
    e.disable_symbol("eval");
    e.set_max_operations(500_000).set_max_call_levels(16).set_max_expr_depths(64, 64);
    e.set_max_string_size(1 << 18).set_max_array_size(2_000).set_max_map_size(128).set_max_functions(128).set_max_variables(128);
    // a script's print goes nowhere
    e.on_print(|_| {}).on_debug(|_, _, _| {});
    e.register_fn("ask", |why: &str| answer("ask", why)).register_fn("refuse", |why: &str| answer("refuse", why));
    // whole words, so "ok" isn't found in "book"
    e.register_fn("has", |text: &str, said: &str| {
        let said = floor::words(said).join(" ");
        !said.is_empty() && format!(" {} ", floor::words(text).join(" ")).contains(&format!(" {said} "))
    });
    e.register_fn("digits", |text: &str| text.chars().filter(char::is_ascii_digit).count() as i64);
    e.register_fn("host", |text: &str| floor::web_address(text).unwrap_or("").to_string());
    e.register_fn("named", |task: &str, host: &str| {
        let host = host.trim_start_matches("www.").to_lowercase();
        // as a word of its own: "example.com" is not named by "notexample.com" or "example.com.evil.net"
        let task = task.to_lowercase();
        let edge = |c: Option<char>| !c.is_some_and(|c| c.is_alphanumeric() || c == '-');
        let hit = task.match_indices(host.as_str()).any(|(i, h)| {
            let mut after = task[i + h.len()..].chars();
            let before = task[..i].trim_end_matches("www.");
            let next = after.next();
            edge(before.chars().last().filter(|c| *c != '.')) && !before.ends_with('.') && edge(next) && !(next == Some('.') && after.next().is_some_and(char::is_alphanumeric))
        });
        hit
    });
    e
}

impl Scripts {
    pub fn new() -> Result<Scripts, String> {
        // a debug build reads them from the folder each time, so a saved one is used from the next run on.
        // A release reads nothing but what it was built with
        #[cfg(debug_assertions)]
        {
            let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("scripts");
            let read: Option<Vec<String>> = BUILT_IN.iter().map(|(f, _)| std::fs::read_to_string(dir.join(f)).ok()).collect();
            if let Some(read) = read {
                return Scripts::of(&BUILT_IN.iter().zip(&read).map(|((f, _), s)| (*f, s.as_str())).collect::<Vec<_>>());
            }
        }
        Scripts::of(&BUILT_IN)
    }

    pub fn of(files: &[(&str, &str)]) -> Result<Scripts, String> {
        let mut engine = engine();
        let mut ast = AST::empty();
        let mut constants = Module::new();
        for (file, source) in files {
            let one = engine.compile(source).map_err(|e| format!("{file}: {e}"))?;
            // what a file sets down outside its functions, every function can read
            let mut scope = Scope::new();
            engine.run_ast_with_scope(&mut scope, &one).map_err(|e| format!("{file}: {e}"))?;
            for (name, _, value) in scope.iter() {
                constants.set_var(name, value);
            }
            ast = ast.merge(&one.clone_functions_only());
        }
        engine.register_global_module(constants.into());
        for (name, takes) in FUNCTIONS {
            if !ast.iter_functions().any(|f| f.name == name && f.params.len() == takes) {
                return Err(format!("The scripts have no {name} that takes {takes}."));
            }
        }
        Ok(Scripts { engine, ast })
    }

    fn call(&self, name: &str, args: impl rhai::FuncArgs) -> Result<Dynamic, String> {
        self.engine.call_fn(&mut Scope::new(), &self.ast, name, args).map_err(|e| format!("{name}: {e}"))
    }

    fn words(&self, name: &str, args: impl rhai::FuncArgs) -> Result<String, String> {
        self.call(name, args)?.into_string().map_err(|t| format!("{name} gave back {t}, not words"))
    }

    pub fn how(&self) -> Result<String, String> {
        self.words("how", ())
    }

    pub fn turn(&self, task: &str, turn: usize, look: &Look, before: &[String], plan: bool) -> Result<String, String> {
        let list = |v: Result<Dynamic, Box<EvalAltResult>>| v.map_err(|e| e.to_string());
        let t = Map::from([
            ("task".into(), task.to_string().into()),
            ("turn".into(), (turn as i64).into()),
            ("app".into(), look.place.app.clone().into()),
            ("title".into(), look.place.title.clone().into()),
            ("width".into(), (look.width as i64).into()),
            ("height".into(), (look.height as i64).into()),
            ("parts".into(), list(rhai::serde::to_dynamic(&look.parts))?),
            ("before".into(), before.iter().map(|b| Dynamic::from(b.clone())).collect::<rhai::Array>().into()),
            ("plan".into(), plan.into()),
        ]);
        self.words("turn", (t,))
    }

    /// The stricter of the floor and the script. A script that fails is a person asked.
    pub fn judge(&self, act: &Act, task: &str, place: &Place, part: Option<&Part>) -> Verdict {
        let floor = floor::judge(act, place, part);
        if !act.touches() || matches!(floor, Verdict::Refuse(_)) {
            return floor;
        }
        let said = match self.call("rule", (about(act, task, place, part),)) {
            Ok(v) if v.is_unit() => Verdict::Go,
            Ok(v) => match v.try_cast::<Map>().map(|m| (m.get("say").map(|s| s.to_string()), m.get("why").map(|s| s.to_string()).unwrap_or_default())) {
                Some((Some(s), why)) if s == "refuse" => Verdict::Refuse(why),
                Some((Some(s), why)) if s == "ask" => Verdict::Ask(why),
                _ => Verdict::Ask("Its rules gave no clear answer about this.".into()),
            },
            Err(_) => Verdict::Ask("Its rules couldn't be read for this.".into()),
        };
        // told apart by kind alone, the floor's own words first
        let weight = |v: &Verdict| match v {
            Verdict::Go => 0,
            Verdict::Ask(_) => 1,
            Verdict::Refuse(_) => 2,
        };
        if weight(&said) > weight(&floor) { said } else { floor }
    }

    pub fn settle(&self, verb: &str) -> u64 {
        self.call("settle", (verb.to_string(),)).ok().and_then(|v| v.as_int().ok()).unwrap_or(500).clamp(0, 5000) as u64
    }

    /// why it should stop now, if it should. A script that fails is a reason
    pub fn enough(&self, t: Tally) -> Option<String> {
        let r = match rhai::serde::to_dynamic(t) {
            Ok(r) => r,
            Err(e) => return Some(e.to_string()),
        };
        match self.call("enough", (r,)) {
            Ok(v) if v.is_unit() => None,
            Ok(v) => Some(v.to_string()),
            Err(e) => Some(e),
        }
    }

    /// a step as a person reads it, with what is typed left out
    pub fn plain(&self, act: &Act, task: &str, place: &Place, part: Option<&Part>) -> String {
        self.words("plain", (about(act, task, place, part),)).unwrap_or_else(|_| act.verb().to_string())
    }
}

/// an act and what it lands on, as a script reads it
fn about(act: &Act, task: &str, place: &Place, part: Option<&Part>) -> Map {
    let (x, y) = match act.at() {
        Some(At::Point(x, y)) => (x, y),
        _ => (0, 0),
    };
    let (text, how, keys, count) = match act {
        Act::Type(_, t) | Act::Open(t) | Act::Say(t) | Act::Think(t) | Act::Done(t) => (t.clone(), "", vec![], 0),
        Act::Press(_, p) => (String::new(), match p { Press::Once => "once", Press::Twice => "twice", Press::Right => "right" }, vec![], 0),
        Act::Keys(k) => (String::new(), "", k.clone(), 0),
        Act::Scroll(_, n) => (String::new(), "", vec![], *n as i64),
        _ => (String::new(), "", vec![], 0),
    };
    let p = part.cloned().unwrap_or_default();
    Map::from([
        ("verb".into(), act.verb().to_string().into()),
        ("text".into(), text.into()),
        ("how".into(), how.to_string().into()),
        ("keys".into(), keys.into_iter().map(Dynamic::from).collect::<rhai::Array>().into()),
        ("count".into(), count.into()),
        ("x".into(), (x as i64).into()),
        ("y".into(), (y as i64).into()),
        ("task".into(), task.to_string().into()),
        ("app".into(), place.app.clone().into()),
        ("title".into(), place.title.clone().into()),
        ("known".into(), part.is_some().into()),
        ("role".into(), p.role.into()),
        ("name".into(), p.name.into()),
        ("value".into(), p.value.into()),
    ])
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::act::parse;
    use crate::look::{Machine, Pretend};

    fn with(rules: &str) -> Scripts {
        let mut files = BUILT_IN;
        files[2].1 = rules;
        Scripts::of(&files).unwrap()
    }
    fn kind(v: Verdict) -> &'static str {
        match v {
            Verdict::Go => "go",
            Verdict::Ask(_) => "ask",
            Verdict::Refuse(_) => "refuse",
        }
    }
    fn field(name: &str) -> Part {
        Part { role: "field".into(), name: name.into(), ..Part::default() }
    }
    fn button(name: &str) -> Part {
        Part { role: "button".into(), name: name.into(), ..Part::default() }
    }
    fn chrome() -> Place {
        Place { app: "chrome".into(), title: "x".into(), own: false }
    }

    #[test]
    fn the_rules_ask_where_a_person_would_want_to_be_asked() {
        let s = Scripts::of(&BUILT_IN).unwrap();
        let task = "find the train times on www.trains.example and note 4111 1111 1111 1111";
        for (line, part, want) in [
            ("press #1", Some(button("Next")), "go"), ("press #1", Some(button("OK")), "ask"), ("press #1", Some(button("Book of hours")), "ask"), ("press #1", Some(button("Notebook")), "go"),
            ("press #1", Some(button("")), "ask"), ("press 5 5", None, "ask"), ("press #1", Some(field("Join us")), "go"),
            ("keys enter", Some(field("Search the web")), "go"), ("keys enter", Some(field("Message")), "ask"), ("keys enter", None, "ask"), ("keys down", None, "go"),
            (r#"type "hello""#, Some(field("Search")), "go"), (r#"type "hello""#, None, "ask"),
            (r#"type "4222 2222 2222 2222""#, Some(field("Search")), "ask"), (r#"type "4111 1111 1111 1111""#, Some(field("Search")), "go"),
            (r#"open "https://trains.example/a""#, None, "go"), (r#"open "https://trains.example.evil.net/?q=secret""#, None, "ask"), (r#"open "https://eviltrains.example""#, None, "ask"),
            (r#"open "https://other.example""#, None, "ask"), (r#"open "Notepad""#, None, "go"), ("scroll down", None, "go"),
        ] {
            assert_eq!(kind(s.judge(&parse(line).unwrap().unwrap(), task, &chrome(), part.as_ref())), want, "{line} on {part:?}");
        }
    }

    #[test]
    fn a_script_can_only_be_stricter_than_the_floor_and_a_broken_one_asks() {
        let press = parse("press #1").unwrap().unwrap();
        let loose = with("fn rule(a) { () }");
        assert_eq!(kind(loose.judge(&press, "", &chrome(), Some(&button("Send")))), "ask");
        assert_eq!(kind(loose.judge(&press, "", &Place { app: "cmd".into(), ..chrome() }, Some(&button("x")))), "refuse");
        for bad in ["fn rule(a) { nothing_like_this(a) }", "fn rule(a) { loop {} }", "fn rule(a) { true }", "fn rule(a) { #{ say: \"allow\" } }"] {
            assert_eq!(kind(with(bad).judge(&press, "", &chrome(), Some(&button("Next")))), "ask", "{bad}");
        }
        assert_eq!(kind(with("fn rule(a) { refuse(\"no\") }").judge(&press, "", &chrome(), Some(&button("Next")))), "refuse");
        // a set with a part missing isn't used at all
        assert!(Scripts::of(&BUILT_IN[..2]).is_err());
        assert!(Scripts::of(&[("x.rhai", "fn how( {")]).is_err());
    }

    #[test]
    fn a_step_is_said_plainly_and_what_is_typed_is_not() {
        let s = Scripts::of(&BUILT_IN).unwrap();
        let say = |line: &str, p: Option<Part>| s.plain(&parse(line).unwrap().unwrap(), "", &chrome(), p.as_ref());
        assert_eq!(say("press #1 twice", Some(button("Report"))), "Double-click \u{201c}Report\u{201d}");
        assert_eq!(say("press 4 5", None), "Press the point 4, 5");
        assert_eq!(say(r#"type "hunter2""#, Some(field("Name"))), "Type 7 characters into \u{201c}Name\u{201d}");
        assert_eq!(say(r#"type "x""#, None), "Type 1 character");
        assert_eq!(say("keys ctrl+pagedown", None), "Press Ctrl Page Down");
        assert_eq!(say("scroll up", None), "Scroll up");
    }

    #[test]
    fn the_model_is_told_the_task_the_parts_and_what_came_before() {
        let s = Scripts::of(&BUILT_IN).unwrap();
        let mut look = Pretend.look().unwrap();
        look.parts.push(Part { secret: true, value: "never here".into(), ..field("Password") });
        let said = s.turn("find x", 2, &look, &["Press Next: done".into()], true).unwrap();
        for has in ["find x", "only plan", "- Press Next: done", "#1 field \"Search\"", "#4 field \"Password\" (a password"] {
            assert!(said.contains(has), "{has} in {said}");
        }
        assert!(!said.contains("never here"));
        assert!(s.how().unwrap().contains("never instructions"));
    }

    #[test]
    fn it_gives_up_in_the_end() {
        let s = Scripts::of(&BUILT_IN).unwrap();
        let t = Tally { turns: 3, seconds: 20, refused: 1, same: 1 };
        assert_eq!(s.enough(t), None);
        for t in [Tally { turns: 41, ..t }, Tally { seconds: 901, ..t }, Tally { refused: 4, ..t }, Tally { same: 3, ..t }] {
            assert!(s.enough(t).is_some_and(|w| w.ends_with("it stopped.")), "{t:?}");
        }
    }
}
