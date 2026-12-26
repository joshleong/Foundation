//! The vocabulary: Rune's builder, by Rune's names (`rune::El`), for a script.
//!
//! Colours come from tokens only: an `Ink` is made by `color`, `tint` or `mix` from a `Token`, and
//! nothing here takes one as a number (DESIGN.md: tokens only).

use std::cell::RefCell;
use std::collections::HashSet;
use std::rc::Rc;

use rhai::{Array, Dynamic, Engine, FLOAT, INT};
use rune::{Color, Cursor, El, Family, Shape, TextStyle, canvas, col, el, row, text};

use super::handles::{CardNow, Token};
use super::{Fail, Stage, fail};
use crate::scene;
use crate::view;

/// How deep elements may nest, and how many one component may hold: building them recurses, and a
/// script can double a tree each time round a loop.
const MAX_DEPTH: u32 = 64;
const MAX_ELEMENTS: u32 = 50_000;

/// An element being built. A script's values are copies (`let b = a.px(4.0)` leaves `a` alone), and
/// an `El` owns its children, so a copy of one would copy all under it. Here the element and the
/// chain of its children are both shared, and adding a child to a shared element copies nothing.
#[derive(Clone)]
pub struct Node {
    el: Rc<El>,
    kids: Option<Rc<Kid>>,
    depth: u32,
    count: u32,
}

/// A child, and the ones before it.
struct Kid {
    node: Option<Node>,
    before: Option<Rc<Kid>>,
}

impl Drop for Kid {
    /// One at a time: a table's thousands of cells, let go recursively, would run out of stack.
    fn drop(&mut self) {
        let mut next = self.before.take();
        while let Some(kid) = next {
            next = Rc::try_unwrap(kid).ok().and_then(|mut k| k.before.take());
        }
    }
}

impl Node {
    pub fn new(el: El) -> Node {
        Node { el: Rc::new(el), kids: None, depth: 1, count: 1 }
    }

    pub fn edit(mut self, f: impl FnOnce(El) -> El) -> Node {
        let slot = Rc::make_mut(&mut self.el);
        *slot = f(std::mem::replace(slot, el()));
        self
    }

    fn child(mut self, child: Node) -> Result<Node, Fail> {
        self.depth = self.depth.max(child.depth + 1);
        self.count = self.count.saturating_add(child.count);
        if self.depth > MAX_DEPTH || self.count > MAX_ELEMENTS {
            return Err(fail(format!("child: more than {MAX_DEPTH} deep or {MAX_ELEMENTS} elements in one component")));
        }
        self.kids = Some(Rc::new(Kid { node: Some(child), before: self.kids.take() }));
        Ok(self)
    }

    /// The element itself, with everything in it.
    pub fn build(self) -> El {
        let mut kids = Vec::new();
        let mut next = self.kids;
        while let Some(kid) = next {
            let (node, before) = match Rc::try_unwrap(kid) {
                Ok(mut k) => (k.node.take(), k.before.take()),
                Err(k) => (k.node.clone(), k.before.clone()),
            };
            kids.extend(node);
            next = before;
        }
        let el = Rc::unwrap_or_clone(self.el);
        if kids.is_empty() { el } else { el.children(kids.into_iter().rev().map(Node::build)) }
    }
}

/// A colour ready to paint with, made from a token.
#[derive(Clone, Copy)]
struct Ink(Color);

/// A number Rune can lay out: a script's `0.0 / 0.0` is its own error, not the layout's.
fn num(n: FLOAT) -> Result<f32, Fail> {
    if n.abs() <= 1.0e7 { Ok(n) } else { Err(fail(format!("{n} isn't a size or a place"))) }
}

/// A number a script may leave out (`()`), as `pin` takes them.
fn side(v: &Dynamic) -> Result<Option<f32>, Fail> {
    if v.is_unit() { Ok(None) } else { number(v).map(Some) }
}

fn number(v: &Dynamic) -> Result<f32, Fail> {
    match (v.as_float(), v.as_int()) {
        (Ok(n), _) => num(n),
        (_, Ok(n)) => num(n as FLOAT),
        _ => Err(fail(format!("expected a number, not {}", v.type_name()))),
    }
}

fn points(list: &Array) -> Result<Vec<[f32; 2]>, Fail> {
    list.iter().map(|p| {
        let p = p.as_array_ref().map_err(|_| fail("a shape's points are [[x, y], ...]"))?;
        match p.as_slice() {
            [x, y] => Ok([number(x)?, number(y)?]),
            _ => Err(fail("a shape's points are [[x, y], ...]")),
        }
    }).collect()
}

thread_local! {
    static WORDS: RefCell<HashSet<&'static str>> = RefCell::new(HashSet::new());
}

/// Rune keeps a role and a face's features for the life of the program. Each different one a script
/// names is kept once, and a script that makes them up as it goes is stopped.
fn word(s: &str) -> Result<&'static str, Fail> {
    WORDS.with_borrow_mut(|words| {
        if let Some(known) = words.get(s) {
            return Ok(*known);
        }
        if words.len() >= 256 || s.len() > 128 {
            return Err(fail("too many different roles or font features"));
        }
        let kept: &'static str = Box::leak(s.to_owned().into_boxed_str());
        words.insert(kept);
        Ok(kept)
    })
}

pub fn register(e: &mut Engine, stage: &Stage) {
    e.register_type_with_name::<Node>("Element").register_type_with_name::<Ink>("Ink").register_type_with_name::<TextStyle>("Face").register_type_with_name::<Shape>("Shape");

    e.register_fn("el", || Node::new(el())).register_fn("row", || Node::new(row())).register_fn("col", || Node::new(col()));
    e.register_fn("text", |s: &str| Node::new(text(s))).register_fn("canvas", |s: Shape| Node::new(canvas(s)));

    // ink
    e.register_fn("color", |t: Token| Ink(scene::color(t.0)));
    e.register_fn("tint", |t: Token, pct: FLOAT| -> Result<Ink, Fail> { Ok(Ink(scene::tint(t.0, share(pct, 100.0)?))) });
    e.register_fn("mix", |a: Token, b: Token, part: FLOAT| -> Result<Ink, Fail> { Ok(Ink(scene::mix(a.0, b.0, share(part, 1.0)?))) });

    // type
    e.register_fn("face", |size: FLOAT, weight: FLOAT| -> Result<TextStyle, Fail> { Ok(view::face(num(size)?, num(weight)?)) });
    e.register_fn("mono", |size: FLOAT, weight: FLOAT| -> Result<TextStyle, Fail> { Ok(TextStyle::new(num(size)?, num(weight)?).family(Family::Mono)) });
    e.register_fn("tracking", |f: TextStyle, pt: FLOAT| -> Result<TextStyle, Fail> { Ok(f.tracking(num(pt)?)) });
    e.register_fn("lh", |f: TextStyle, pt: FLOAT| -> Result<TextStyle, Fail> { Ok(f.lh(num(pt)?)) });
    e.register_fn("features", |f: TextStyle, css: &str| -> Result<TextStyle, Fail> { Ok(f.features(word(css)?)) });

    // shapes
    e.register_fn("shape", Shape::new);
    e.register_fn("stroke", |s: Shape, at: Array, width: FLOAT, ink: Ink| -> Result<Shape, Fail> { Ok(s.stroke(points(&at)?, num(width)?, ink.0)) });
    e.register_fn("fill", |s: Shape, at: Array, ink: Ink| -> Result<Shape, Fail> { Ok(s.fill(points(&at)?, ink.0)) });
    e.register_fn("view_box", |s: Shape, w: FLOAT, h: FLOAT| -> Result<Shape, Fail> { Ok(s.view_box(num(w)?, num(h)?)) });

    // the builder: a method that takes nothing, one number, two, or an ink
    macro_rules! plain { ($($name:ident)+) => { $(e.register_fn(stringify!($name), |n: Node| n.edit(El::$name));)+ } }
    plain!(w_full h_full shrink center center_y justify_between justify_center justify_end items_start items_center items_end self_start self_center self_end flex_wrap
        hover_group truncate wrap inert a11y_hidden);
    // whole numbers are numbers too: `px(16)` is `px(16.0)`
    macro_rules! one { ($($name:ident)+) => { $(
        e.register_fn(stringify!($name), |n: Node, a: FLOAT| -> Result<Node, Fail> { let a = num(a)?; Ok(n.edit(|el| el.$name(a))) });
        e.register_fn(stringify!($name), |n: Node, a: INT| -> Result<Node, Fail> { let a = num(a as FLOAT)?; Ok(n.edit(|el| el.$name(a))) });
    )+ } }
    one!(w h min_w max_w min_h max_h w_frac grow padding px py pt pb pl pr mx my mt mb ml mr gap radius clip_rounded opacity scale press_scale rotate);
    macro_rules! two { ($($name:ident)+) => { $(
        e.register_fn(stringify!($name), |n: Node, a: FLOAT, b: FLOAT| -> Result<Node, Fail> { let (a, b) = (num(a)?, num(b)?); Ok(n.edit(|el| el.$name(a, b))) });
        e.register_fn(stringify!($name), |n: Node, a: INT, b: INT| -> Result<Node, Fail> { let (a, b) = (num(a as FLOAT)?, num(b as FLOAT)?); Ok(n.edit(|el| el.$name(a, b))) });
    )+ } }
    two!(size absolute origin border_dash group_opacity);
    macro_rules! inked { ($($name:ident)+) => { $(e.register_fn(stringify!($name), |n: Node, ink: Ink| n.edit(|el| el.$name(ink.0)));)+ } }
    inked!(fill hover color);
    e.register_fn("border", |n: Node, w: FLOAT, ink: Ink| -> Result<Node, Fail> { let w = num(w)?; Ok(n.edit(|el| el.border(w, ink.0))) });
    e.register_fn("shadow", |n: Node, y: FLOAT, blur: FLOAT, ink: Ink| -> Result<Node, Fail> { let (y, blur) = (num(y)?, num(blur)?); Ok(n.edit(|el| el.shadow(y, blur, ink.0))) });
    e.register_fn("gradient", |n: Node, top: Ink, bottom: Ink| n.edit(|el| el.gradient(top.0, bottom.0)));
    e.register_fn("pin", |n: Node, left: Dynamic, top: Dynamic, right: Dynamic, bottom: Dynamic| -> Result<Node, Fail> {
        let (l, t, r, b) = (side(&left)?, side(&top)?, side(&right)?, side(&bottom)?);
        Ok(n.edit(|el| el.pin(l, t, r, b)))
    });
    e.register_fn("font", |n: Node, f: TextStyle| n.edit(|el| el.font(f)));
    e.register_fn("key", |n: Node, key: &str| n.edit(|el| el.key(key)));
    e.register_fn("label", |n: Node, s: &str| n.edit(|el| el.label(s)));
    e.register_fn("description", |n: Node, s: &str| n.edit(|el| el.description(s)));
    e.register_fn("role", |n: Node, role: &str| -> Result<Node, Fail> { let role = word(role)?; Ok(n.edit(|el| el.role(role))) });
    e.register_fn("cursor", |n: Node, name: &str| -> Result<Node, Fail> {
        let cursor = match name {
            "default" => Cursor::Default,
            "pointer" => Cursor::Pointer,
            "grab" => Cursor::Grab,
            "text" => Cursor::Text,
            _ => return Err(fail(format!("cursor: there is no `{name}` (default, pointer, grab, text)"))),
        };
        Ok(n.edit(|el| el.cursor(cursor)))
    });
    e.register_fn("child", Node::child);
    e.register_fn("children", |n: Node, kids: Array| -> Result<Node, Fail> {
        kids.into_iter().try_fold(n, |n, kid| {
            let what = kid.type_name();
            n.child(kid.try_cast::<Node>().ok_or_else(|| fail(format!("children: expected elements, not {what}")))?)
        })
    });
    e.register_fn("col_name", |i: INT| view::col_name(u32::try_from(i).unwrap_or(0)));

    // what Rust owns and a script places
    e.register_fn("markdown", |c: CardNow| Node::new(view::note_body(&c.card, &c.card.scene.tokens)));
    let on = stage.clone();
    e.register_fn("image", move |_: CardNow| Node::new(on.borrow().picture.clone().unwrap_or_else(el)));
    for name in ["note_field", "rename_field"] {
        let on = stage.clone();
        e.register_fn(name, move || -> Result<Node, Fail> {
            on.borrow().field.as_ref().filter(|(which, _)| *which == name).map(|(_, field)| Node::new(field.clone())).ok_or_else(|| fail(format!("{name}: this item isn't being written")))
        });
    }
}

/// How much of a colour, from none to all of it.
fn share(n: FLOAT, all: f32) -> Result<f32, Fail> {
    if (0.0..=all).contains(&n) { Ok(n) } else { Err(fail(format!("{n} isn't between 0 and {all}"))) }
}
