//! What a script reads: handles onto the scene's own records.
//!
//! A handle is a counted reference to the scene and where in it to look, so handing one over
//! copies nothing but the field a script asks for. Everything here only reads.

use std::ops::Deref;
use std::rc::Rc;

use rhai::{Engine, FLOAT, INT, ImmutableString};

use crate::scene::{Card, Cell, DropTarget, Empty, Grid, Kind, Line, Rgba, Scene, Section, Tokens, Tool, Track};
use crate::view;

use super::fail;

/// One record of the scene: `get` finds it from the place it was handed out at.
pub struct At<T: 'static> {
    pub scene: Rc<Scene>,
    pub owner: usize,
    pub at: usize,
    get: fn(&Scene, usize, usize) -> &T,
}

impl<T> Clone for At<T> {
    fn clone(&self) -> Self {
        At { scene: self.scene.clone(), ..*self }
    }
}

impl<T> Deref for At<T> {
    type Target = T;
    fn deref(&self) -> &T {
        (self.get)(&self.scene, self.owner, self.at)
    }
}

impl<T> At<T> {
    pub fn new(scene: &Rc<Scene>, owner: usize, get: fn(&Scene, usize, usize) -> &T) -> Self {
        At { scene: scene.clone(), owner, at: 0, get }
    }
}

/// A list in the scene, walked by `for`: each turn hands out the next handle.
pub struct Each<T: 'static> {
    first: At<T>,
    len: usize,
}

impl<T> Clone for Each<T> {
    fn clone(&self) -> Self {
        Each { first: self.first.clone(), len: self.len }
    }
}

impl<T> Each<T> {
    fn new(scene: &Rc<Scene>, owner: usize, len: usize, get: fn(&Scene, usize, usize) -> &T) -> Self {
        Each { first: At::new(scene, owner, get), len }
    }
}

impl<T: 'static> IntoIterator for Each<T> {
    type Item = At<T>;
    type IntoIter = Box<dyn Iterator<Item = At<T>>>;
    fn into_iter(self) -> Self::IntoIter {
        Box::new((0..self.len).map(move |at| At { at, ..self.first.clone() }))
    }
}

/// The context every component is given: the tokens, and what holds for the whole board.
#[derive(Clone)]
pub struct Context(pub Rc<Scene>);

/// A card, and what the board knows about it right now.
#[derive(Clone)]
pub struct CardNow {
    pub card: At<Card>,
    pub carried: bool,
    pub editing: bool,
    /// its image has an address the page is loading or has loaded
    pub picture: bool,
}

/// A section, and whether its name is being written.
#[derive(Clone)]
pub struct SectionNow {
    pub section: At<Section>,
    pub renaming: bool,
}

/// A design token, as the client resolved it: a script can pass one on, and has no way to make one.
#[derive(Clone, Copy)]
pub struct Token(pub Rgba);

/// A top-level block of a note, as `note_far` needs it.
#[derive(Clone, Copy)]
struct Block {
    heading: bool,
    chars: INT,
}

fn int(n: usize) -> INT {
    INT::try_from(n).unwrap_or(INT::MAX)
}

/// `name => field` getters on a handle, each a closure from the record to what a script gets.
macro_rules! get {
    ($e:ident, $t:ty, $($name:literal => $f:expr),+ $(,)?) => { $($e.register_get($name, |it: &mut $t| $f(it));)+ };
}

macro_rules! list {
    ($e:ident, $t:ty, $name:literal) => {
        $e.register_type_with_name::<Each<$t>>($name).register_iterator::<Each<$t>>();
        $e.register_get("len", |l: &mut Each<$t>| int(l.len));
    };
}

pub fn register(e: &mut Engine) {
    e.register_type_with_name::<Context>("Ui").register_type_with_name::<At<Tokens>>("Tokens").register_type_with_name::<Token>("Token")
        .register_type_with_name::<At<Grid>>("Grid").register_type_with_name::<At<Track>>("Track").register_type_with_name::<At<Line>>("Line")
        .register_type_with_name::<At<Empty>>("Empty").register_type_with_name::<At<DropTarget>>("Drop").register_type_with_name::<SectionNow>("Section")
        .register_type_with_name::<CardNow>("Card").register_type_with_name::<At<Tool>>("Tool").register_type_with_name::<At<Cell>>("Cell").register_type_with_name::<Block>("Block");
    list!(e, Tool, "Tools");
    list!(e, Cell, "Cells");
    list!(e, Track, "Tracks");
    list!(e, Line, "Lines");

    get!(e, Context,
        "t" => |u: &mut Context| At::new(&u.0, 0, |s, _, _| &s.tokens),
        "read_only" => |u: &mut Context| u.0.read_only,
        "far" => |u: &mut Context| u.0.far,
    );
    // `t.frost`, or `t["frost"]`: `void` is a word Rhai keeps for itself, so it can only be asked for the second way
    macro_rules! token { ($($name:ident)+) => {
        $(e.register_get(stringify!($name), |t: &mut At<Tokens>| Token(t.$name));)+
        e.register_indexer_get(|t: &mut At<Tokens>, name: &str| match name {
            $(stringify!($name) => Ok(Token(t.$name)),)+
            _ => Err(fail(format!("there is no token `{name}`"))),
        });
    } }
    token!(void abyss panel raise frost mist dim pulse moss agent bad line line_strong);

    macro_rules! float { ($t:ty: $($name:ident)+) => { $(e.register_get(stringify!($name), |it: &mut $t| -> FLOAT { it.$name });)+ } }
    macro_rules! string { ($t:ty: $($name:ident)+) => { $(e.register_get(stringify!($name), |it: &mut $t| -> ImmutableString { it.$name.as_str().into() });)+ } }
    float!(At<Grid>: w h);
    get!(e, At<Grid>,
        "cols" => |g: &mut At<Grid>| Each::new(&g.scene, 0, g.cols.len(), |s, _, i| &s.grid.cols[i]),
        "rows" => |g: &mut At<Grid>| Each::new(&g.scene, 0, g.rows.len(), |s, _, i| &s.grid.rows[i]),
        "lines" => |g: &mut At<Grid>| Each::new(&g.scene, 0, g.lines.len(), |s, _, i| &s.grid.lines[i]),
    );
    get!(e, At<Track>, "at" => |t: &mut At<Track>| (**t).at);
    float!(At<Track>: len);
    string!(At<Track>: label);
    float!(At<Line>: x y len);
    get!(e, At<Line>, "vertical" => |l: &mut At<Line>| l.vertical);
    float!(At<Empty>: x y w h);
    string!(At<Empty>: label);
    get!(e, At<Empty>, "c" => |m: &mut At<Empty>| int(m.c as usize), "r" => |m: &mut At<Empty>| int(m.r as usize));
    float!(At<DropTarget>: x y w h);
    string!(At<DropTarget>: label);
    string!(At<Tool>: id icon tone);
    get!(e, At<Tool>, "gap" => |t: &mut At<Tool>| t.gap);

    macro_rules! section { ($ret:ty, $of:expr; $($name:ident)+) => { $(e.register_get(stringify!($name), |s: &mut SectionNow| -> $ret { $of(&s.section.$name) });)+ } }
    section!(FLOAT, |v: &f32| *v; x y w h);
    section!(ImmutableString, |v: &String| v.as_str().into(); id name coords count confirm);
    section!(bool, |v: &bool| *v; active movable);
    get!(e, SectionNow,
        "more" => |s: &mut SectionNow| int(s.section.more as usize),
        "renaming" => |s: &mut SectionNow| s.renaming,
        "tools" => |s: &mut SectionNow| Each::new(&s.section.scene, s.section.owner, s.section.tools.len(), |sc, s, i| &sc.sections[s].tools[i]),
    );

    macro_rules! card { ($ret:ty, $of:expr; $($name:ident)+) => { $(e.register_get(stringify!($name), |c: &mut CardNow| -> $ret { $of(&c.card.$name) });)+ } }
    card!(FLOAT, |v: &f32| *v; x y w h s);
    card!(ImmutableString, |v: &String| v.as_str().into(); id name text agent section chrome);
    card!(bool, |v: &bool| *v; active resizable);
    card!(INT, |v: &u32| int(*v as usize); cols rows);
    get!(e, CardNow,
        "kind" => |c: &mut CardNow| match c.card.kind { Kind::Note => "note", Kind::Table => "table", Kind::Image => "image" },
        "carried" => |c: &mut CardNow| c.carried,
        "editing" => |c: &mut CardNow| c.editing,
        "picture" => |c: &mut CardNow| c.picture,
        "tools" => |c: &mut CardNow| Each::new(&c.card.scene, c.card.owner, c.card.tools.len(), |sc, c, i| &sc.cards[c].tools[i]),
        "cells" => |c: &mut CardNow| Each::new(&c.card.scene, c.card.owner, c.card.cells.len(), |sc, c, i| &sc.cards[c].cells[i]),
        "blocks" => |c: &mut CardNow| -> rhai::Array {
            // a note has a handful, and only the first few are drawn from far out: held to what an array may hold
            view::note_blocks(&c.card.text).iter().take(64).map(|(md, _, _)| {
                let (heading, chars) = view::block_shape(md);
                rhai::Dynamic::from(Block { heading, chars: int(chars) })
            }).collect()
        },
    );
    get!(e, Block, "heading" => |b: &mut Block| b.heading, "chars" => |b: &mut Block| b.chars);
    get!(e, At<Cell>,
        "c" => |c: &mut At<Cell>| int(c.c as usize), "r" => |c: &mut At<Cell>| int(c.r as usize),
        "text" => |c: &mut At<Cell>| -> ImmutableString { c.t.as_str().into() },
        "number" => |c: &mut At<Cell>| c.n, "error" => |c: &mut At<Cell>| c.e,
    );
}
