//! The look, in script: `ui/*.rhai` decide what the board's parts look like, and `view.rs` draws
//! whatever they don't, or fail to (docs/rune-script.md).
//!
//! A script decides what is drawn, never what happened: it reads the scene through handles
//! (`handles`), builds Rune's own elements (`el`), and names what each one does (`behave`). It has
//! no files, no network, no clock and no way to change anything, and the limits below stop it if it
//! runs away. Scripts can be swapped while the board is up (`Ui::set_scripts`): the ones that
//! compiled last keep drawing until the new ones do.

mod behave;
mod el;
mod handles;
mod version;

use std::cell::{Cell, OnceCell, RefCell};
use std::collections::{BTreeMap, HashMap};
use std::fmt;
use std::rc::Rc;

use rhai::{AST, CallFnOptions, Dynamic, Engine, EvalAltResult, Module, Position, Scope};
use rune::{El, memo::memo};
use serde::Serialize;

use crate::scene::{Kind, Scene};
use crate::view::{self, Board};
use el::Node;
use handles::{At, CardNow, Context, SectionNow};

/// The scripts every build carries, in the order they are merged (their names').
pub const BUILT_IN: [(&str, &str); 4] = [
    ("board.rhai", include_str!("../../ui/board.rhai")),
    ("card.rhai", include_str!("../../ui/card.rhai")),
    ("kit.rhai", include_str!("../../ui/kit.rhai")),
    ("section.rhai", include_str!("../../ui/section.rhai")),
];

/// The parts of the board a script may draw, by the name of the function that draws each.
pub const COMPONENTS: [&str; 5] = ["card", "drop_target", "empty_cell", "grid_chrome", "section"];

/// Operations one component may take, and all of them together in one view: a note's card takes a
/// few hundred, a full table some tens of thousands.
const MAX_OPERATIONS: u64 = 1_000_000;
const MAX_VIEW_OPERATIONS: u64 = 2_000_000;
/// how often a running script adds to the view's count
const TALLY: u64 = 1024;

type Fail = Box<EvalAltResult>;

fn fail(message: impl Into<String>) -> Fail {
    EvalAltResult::ErrorRuntime(message.into().into(), Position::NONE).into()
}

/// What went wrong in a script, and where. `line` is 0 when it has no place.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ScriptError {
    pub file: String,
    pub line: usize,
    pub message: String,
}

impl fmt::Display for ScriptError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}:{}: {}", self.file, self.line, self.message)
    }
}

/// How the scripts are doing: which generation draws, what it defines, and the first thing that went wrong since the last good swap.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Status {
    pub generation: u32,
    pub components: Vec<&'static str>,
    pub error: Option<ScriptError>,
}

/// The item being drawn: what a gesture, a field or an image a script places belongs to.
#[derive(Default)]
struct Drawing {
    scene: Rc<Scene>,
    at: usize,
    field: Option<(&'static str, El)>,
    picture: Option<El>,
}

type Stage = Rc<RefCell<Drawing>>;

/// One good set of scripts, compiled.
struct Set {
    engine: Engine,
    functions: AST,
    /// which file each function is in, for its errors
    files: HashMap<String, String>,
    components: Vec<&'static str>,
    /// components the limits stopped: drawn by `view.rs` until the next swap, or every frame would run them to the limit again
    stopped: RefCell<Vec<&'static str>>,
    stage: Stage,
    /// operations this view has taken so far
    spent: Rc<Cell<u64>>,
}

fn engine(stage: &Stage, spent: &Rc<Cell<u64>>) -> Engine {
    let mut e = Engine::new();
    e.disable_symbol("eval");
    e.set_max_operations(MAX_OPERATIONS).set_max_call_levels(16).set_max_expr_depths(64, 64);
    e.set_max_string_size(1 << 20).set_max_array_size(10_000).set_max_map_size(256).set_max_functions(512).set_max_variables(256);
    let spent = spent.clone();
    e.on_progress(move |ops| {
        if ops % TALLY != 0 {
            return None;
        }
        spent.set(spent.get() + TALLY);
        (spent.get() > MAX_VIEW_OPERATIONS).then_some(Dynamic::UNIT)
    });
    el::register(&mut e, stage);
    handles::register(&mut e);
    behave::register(&mut e, stage);
    e
}

/// The error at the bottom of a chain of calls: the function it happened in, where, and what it says.
fn innermost(mut err: EvalAltResult) -> (Option<String>, usize, String) {
    let mut within = None;
    loop {
        match err {
            EvalAltResult::ErrorInFunctionCall(name, _, inner, _) => {
                within = Some(name);
                err = *inner;
            }
            mut last => {
                let line = last.take_position().line().unwrap_or(0);
                let message = match last {
                    EvalAltResult::ErrorRuntime(said, _) => said.to_string(),
                    EvalAltResult::ErrorTerminated(..) => format!("the scripts took more than {MAX_VIEW_OPERATIONS} operations in one view"),
                    other => other.to_string(),
                };
                return (within, line, message);
            }
        }
    }
}

impl Set {
    fn compile(files: &BTreeMap<String, String>) -> Result<Set, ScriptError> {
        let (stage, spent) = (Stage::default(), Rc::default());
        let mut engine = engine(&stage, &spent);
        let mut asts = Vec::new();
        let mut functions = AST::empty();
        let mut homes = HashMap::new();
        for (file, source) in files {
            let ast = engine.compile(source).map_err(|e| ScriptError { file: file.clone(), line: e.position().line().unwrap_or(0), message: e.err_type().to_string() })?;
            for f in ast.iter_functions() {
                if COMPONENTS.contains(&f.name) && f.params.len() != 2 {
                    return Err(ScriptError { file: file.clone(), line: 0, message: format!("{} takes the item and `ui`, not {} things", f.name, f.params.len()) });
                }
                homes.insert(f.name.to_owned(), file.clone());
            }
            functions = functions.merge(&ast.clone_functions_only());
            asts.push((file, ast));
        }
        // what a file sets down outside its functions (its faces, its radii) is worked out once, here,
        // and every function can read it: Rhai's functions otherwise see nothing outside themselves
        let mut scope = Scope::new();
        for (file, ast) in asts {
            spent.set(0);
            engine.run_ast_with_scope(&mut scope, &functions.merge(&ast.clone_statements_only())).map_err(|e| {
                let (within, line, message) = innermost(*e);
                ScriptError { file: within.and_then(|f| homes.get(&f).cloned()).unwrap_or_else(|| file.clone()), line, message }
            })?;
        }
        let mut constants = Module::new();
        for (name, _, value) in scope.iter() {
            constants.set_var(name, value);
        }
        engine.register_global_module(constants.into());
        let components = COMPONENTS.into_iter().filter(|c| homes.contains_key(*c)).collect();
        Ok(Set { engine, functions, files: homes, components, stopped: RefCell::default(), stage, spent })
    }

    fn draws(&self, component: &str) -> bool {
        self.components.contains(&component) && !self.stopped.borrow().contains(&component)
    }

    /// Runs one component on one item.
    fn draw(&self, b: &Board, item: Item) -> Result<El, ScriptError> {
        let component = item.component();
        let scene = &b.scene;
        let mut now = Drawing { scene: scene.clone(), ..Drawing::default() };
        let handle = match item {
            Item::Grid => Dynamic::from(At::new(scene, 0, |s, _, _| &s.grid)),
            Item::Empty(i) => Dynamic::from(At::new(scene, i, |s, i, _| &s.empties[i])),
            Item::Drop => Dynamic::from(At::new(scene, 0, |s, _, _| s.drop.as_ref().expect("drawn only while there is one"))),
            Item::Section(i) => {
                let renaming = b.renaming.as_ref() == Some(&scene.sections[i].id);
                now.at = i;
                now.field = renaming.then(|| ("rename_field", view::rename_input(b)));
                Dynamic::from(SectionNow { section: At::new(scene, i, |s, i, _| &s.sections[i]), renaming })
            }
            Item::Card(i) => {
                let c = &scene.cards[i];
                let editing = b.editing.as_ref() == Some(&c.id);
                now.at = i;
                now.field = editing.then(|| ("note_field", view::note_input(b)));
                now.picture = b.images.get(&c.src).filter(|_| c.kind == Kind::Image).map(|image| rune::el().pixels(image.pixels()));
                let carried = b.held.as_ref().is_some_and(|h| h.id == c.id && h.moved && !h.dropped);
                Dynamic::from(CardNow { card: At::new(scene, i, |s, i, _| &s.cards[i]), carried, editing, picture: now.picture.is_some() })
            }
        };
        *self.stage.borrow_mut() = now;
        let options = CallFnOptions::new().eval_ast(false);
        let drawn = self.engine.call_fn_with_options::<Dynamic>(options, &mut Scope::new(), &self.functions, component, (handle, Context(scene.clone())));
        *self.stage.borrow_mut() = Drawing::default();
        let drawn = drawn.and_then(|d| {
            let what = d.type_name();
            d.try_cast::<Node>().ok_or_else(|| fail(format!("{component} must return an element, not {what}")))
        });
        drawn.map(Node::build).map_err(|err| {
            if matches!(err.unwrap_inner(), EvalAltResult::ErrorTooManyOperations(..) | EvalAltResult::ErrorTerminated(..)) {
                self.stopped.borrow_mut().push(component);
                // what it took isn't held against the others
                self.spent.set(0);
            }
            let (within, line, message) = innermost(*err);
            let file = self.files.get(within.as_deref().unwrap_or(component)).cloned().unwrap_or_default();
            ScriptError { file, line, message }
        })
    }
}

/// The scripts that draw the board: the last set that compiled, and what has gone wrong since.
#[derive(Default)]
pub struct Ui {
    /// the scripts the build carries, compiled when first asked for
    built_in: OnceCell<()>,
    set: RefCell<Option<Rc<Set>>>,
    generation: Cell<u32>,
    error: RefCell<Option<ScriptError>>,
}

impl Ui {
    /// Takes a whole new set of scripts, by file name. If any fails, the last good ones keep drawing
    /// and the error is kept. The caller asks for the next view.
    pub fn set_scripts(&self, files: &BTreeMap<String, String>) -> Result<(), ScriptError> {
        self.current();
        self.install(files)?;
        self.generation.set(self.generation.get() + 1);
        Ok(())
    }

    fn install(&self, files: &BTreeMap<String, String>) -> Result<(), ScriptError> {
        match Set::compile(files) {
            Ok(set) => {
                *self.set.borrow_mut() = Some(Rc::new(set));
                *self.error.borrow_mut() = None;
                Ok(())
            }
            Err(e) => {
                *self.error.borrow_mut() = Some(e.clone());
                Err(e)
            }
        }
    }

    fn current(&self) -> Option<Rc<Set>> {
        self.built_in.get_or_init(|| {
            // an error in them is kept like any other, and `view.rs` draws the board
            let _ = self.install(&BUILT_IN.iter().map(|(name, source)| (name.to_string(), source.to_string())).collect());
        });
        self.set.borrow().clone()
    }

    pub fn status(&self) -> Status {
        let components = self.current().map(|s| s.components.clone()).unwrap_or_default();
        Status { generation: self.generation.get(), components, error: self.error.borrow().clone() }
    }
}

/// A part of the board to draw: which one, by its place in the scene.
#[derive(Clone, Copy)]
pub enum Item {
    Grid,
    Empty(usize),
    Drop,
    Section(usize),
    Card(usize),
}

impl Item {
    fn component(self) -> &'static str {
        match self {
            Item::Grid => "grid_chrome",
            Item::Empty(_) => "empty_cell",
            Item::Drop => "drop_target",
            Item::Section(_) => "section",
            Item::Card(_) => "card",
        }
    }
}

/// One run of the view: draws each part by its script, or by `view.rs`.
pub struct Pass<'a> {
    b: &'a Board,
    set: Option<Rc<Set>>,
    look: u64,
}

impl<'a> Pass<'a> {
    pub fn new(b: &'a Board) -> Pass<'a> {
        let set = if b.native_only { None } else { b.ui.current() };
        if let Some(set) = &set {
            set.spent.set(0);
        }
        Pass { b, set, look: version::look(&b.scene, b.ui.generation.get()) }
    }

    pub fn item(&self, item: Item) -> El {
        let Some(set) = self.set.as_ref().filter(|s| s.draws(item.component())) else { return self.native(item) };
        let b = self.b;
        let build = || {
            set.draw(b, item).unwrap_or_else(|e| {
                b.ui.error.borrow_mut().get_or_insert(e);
                self.native(item)
            })
        };
        // A section or a card is built again only when something it is drawn from changed. Where it
        // is stays the store's and the hand's to say: it is put there after, outside what is kept, so
        // a section carried by its header doesn't build every card in it each time the pointer moves.
        match item {
            Item::Section(i) => {
                let s = &b.scene.sections[i];
                let (dx, dy) = view::travel(b, &s.id);
                memo(format!("sec-{}", s.id), version::section(self.look, s, b), build).absolute(s.x + dx, s.y + dy)
            }
            Item::Card(i) => {
                let c = &b.scene.cards[i];
                let (dx, dy) = view::travel(b, &c.section);
                let el = memo(format!("card-{}", c.id), version::card(self.look, c, b), build).absolute(c.x + dx, c.y + dy);
                // the card in hand follows the pointer by a live value (`Board::hand`)
                if b.held.as_ref().is_some_and(|h| h.id == c.id) { el.live_offset(&b.hand) } else { el }
            }
            _ => build(),
        }
    }

    fn native(&self, item: Item) -> El {
        let (b, sc) = (self.b, &self.b.scene);
        match item {
            Item::Grid => view::grid_chrome(sc),
            Item::Empty(i) => view::empty_cell(&sc.empties[i], &sc.tokens, sc.read_only),
            Item::Drop => sc.drop.as_ref().map_or_else(rune::el, |d| view::drop_target(d, &sc.tokens)),
            Item::Section(i) => view::section(&sc.sections[i], b),
            Item::Card(i) => view::card(&sc.cards[i], b),
        }
    }
}
