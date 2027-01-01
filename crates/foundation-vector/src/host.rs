//! What a plugin is and what it can reach (docs/plugins.md). A plugin is one Rhai script: `about()` says what it is and
//! which dials it has, `draw(p)` answers shapes, `stand(p)` answers a thing for a drawing to stand on. It has no files,
//! no network, no clock and nothing that remembers; the limits below stop one that runs away.

use std::cell::RefCell;
use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::rc::Rc;

use kurbo::{Affine, BezPath, Point, Rect};
use rhai::{Array, CallFnOptions, Dynamic, Engine, EvalAltResult, ImmutableString, Map, Module, Position, Scope, AST};
use serde::Serialize;
use serde_json::{json, Value};

use crate::chance::{self, Dice};
use crate::letters::{self, Look};
use crate::outline::{self, Join2};
use crate::shape::{Line, Shape, What};

type Fail = Box<EvalAltResult>;
type Got<T> = Result<T, Fail>;

/// About a second of a laptop's time in the browser.
const MAX_OPERATIONS: u64 = 60_000_000;
/// as many shapes as a drawing holds (protocol VECTOR_NODES_MAX)
const MAX_SHAPES: usize = 4000;

/// What went wrong in a script, and where. `line` is 0 when it has no place.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Trouble {
    pub line: usize,
    pub message: String,
}
impl From<String> for Trouble {
    fn from(message: String) -> Trouble {
        Trouble { line: 0, message }
    }
}

fn fail<T>(m: impl Into<String>) -> Got<T> {
    Err(EvalAltResult::ErrorRuntime(m.into().into(), Position::NONE).into())
}
fn or<T>(r: Result<T, String>) -> Got<T> {
    r.or_else(fail)
}

fn num(d: &Dynamic) -> Got<f64> {
    if let Ok(f) = d.as_float() {
        return if f.is_finite() { Ok(f) } else { fail("a number came out endless (a division by nothing?)") };
    }
    match d.as_int() {
        Ok(i) => Ok(i as f64),
        Err(what) => fail(format!("a number was needed here, not {}", if what == "()" { "nothing" } else { what })),
    }
}
fn whole(d: &Dynamic) -> Got<i64> {
    num(d).map(|v| v.round() as i64)
}
fn color(s: &str) -> Got<Rc<str>> {
    let ok = s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit());
    if ok {
        Ok(s.to_lowercase().into())
    } else {
        fail(format!("a colour is written \"#rrggbb\", not \"{s}\""))
    }
}
fn parts(c: &str) -> [f64; 3] {
    let at = |i: usize| f64::from(u8::from_str_radix(&c[i..i + 2], 16).unwrap_or(0));
    [at(1), at(3), at(5)]
}
fn mixed(a: &str, b: &str, t: f64) -> String {
    let (p, q) = (parts(a), parts(b));
    let m = |i: usize| (p[i] + (q[i] - p[i]) * t.clamp(0.0, 1.0)).round() as u8;
    format!("#{:02x}{:02x}{:02x}", m(0), m(1), m(2))
}

/// how words are set, from a script's map
struct Style {
    look: Look,
    font: Option<Rc<str>>,
    align: Option<&'static str>,
    line: Option<f64>,
    underline: bool,
    caps: bool,
    color: Option<Rc<str>>,
}
fn style(m: &Map) -> Got<Style> {
    let mut s = Style { look: Look { size: 12.0, weight: 400.0, italic: false, letter: 0.0 }, font: None, align: None, line: None, underline: false, caps: false, color: None };
    for (k, v) in m {
        if v.is_unit() {
            continue;
        }
        let word = || v.clone().into_immutable_string().or_else(|what| fail(format!("{k} is a word, not {what}")));
        match k.as_str() {
            "size" => s.look.size = num(v)?.max(0.01),
            "weight" => s.look.weight = num(v)?.clamp(100.0, 900.0),
            "letter" => s.look.letter = num(v)?,
            "line" => s.line = Some(num(v)?.max(0.01)),
            "italic" => s.look.italic = v.as_bool().unwrap_or(false),
            "underline" => s.underline = v.as_bool().unwrap_or(false),
            "caps" => s.caps = v.as_bool().unwrap_or(false),
            "font" => s.font = Some(word()?.as_str().into()).filter(|f: &Rc<str>| !f.is_empty()),
            "color" => s.color = Some(color(&word()?)?),
            "align" => {
                s.align = match word()?.as_str() {
                    "center" => Some("center"),
                    "right" => Some("right"),
                    _ => None,
                }
            }
            other => return fail(format!("words have no \"{other}\": size, weight, letter, line, italic, underline, caps, font, color, align")),
        }
    }
    Ok(s)
}
impl Style {
    fn said(&self, s: &str) -> String {
        if self.caps {
            s.to_uppercase()
        } else {
            s.to_owned()
        }
    }
}

/// Words whose first line's baseline is at `y`; `x` is their start, their middle or their end, as they are aligned.
fn words(s: &str, x: f64, y: f64, st: &Style) -> Shape {
    let said = st.said(s);
    let line = st.line.unwrap_or(st.look.size * 1.21);
    let w = said.split('\n').map(|l| letters::wide(l, st.look)).fold(0.0, f64::max);
    let h = line * said.split('\n').count() as f64;
    let left = match st.align {
        Some("center") => x - w / 2.0,
        Some("right") => x - w,
        _ => x,
    };
    // the editor sets a line's baseline here in its height (apps/client/src/vector/text.ts layText)
    let top = y - (line * 0.5 + st.look.size * 0.364);
    let mut out = Shape::new(What::Words { chars: said.into(), look: st.look, font: st.font.clone(), align: st.align, line: st.line, underline: st.underline }, left, top, w, h);
    out.fill = Some(json!({ "kind": "solid", "color": st.color.as_deref().unwrap_or("#201e19") }));
    out
}

fn points(list: &Array) -> Got<Vec<Point>> {
    list.iter()
        .map(|p| {
            let Some(pair) = p.read_lock::<Array>().filter(|a| a.len() >= 2) else { return fail("points are written [[x, y], [x, y]]") };
            Ok(Point::new(num(&pair[0])?, num(&pair[1])?))
        })
        .collect()
}
fn shapes(d: Dynamic, out: &mut Vec<Shape>) -> Got<()> {
    if d.is_unit() {
        return Ok(());
    }
    if let Some(s) = d.read_lock::<Shape>() {
        out.push(s.clone());
        return Ok(());
    }
    let what = d.type_name();
    match d.try_cast::<Array>() {
        Some(list) => list.into_iter().try_for_each(|x| shapes(x, out)),
        None => fail(format!("shapes were needed here, not {what}")),
    }
}
fn gathered(d: Dynamic) -> Got<Vec<Shape>> {
    let mut out = Vec::new();
    shapes(d, &mut out)?;
    Ok(out)
}
fn boxed(s: &Shape) -> Rect {
    s.bounds().unwrap_or(Rect::ZERO)
}
fn both(a: &Shape, b: &Shape, how: Join2) -> Got<Shape> {
    let (p, q) = (or(a.outline())?, or(b.outline())?);
    Ok(a.wearing(&or(outline::combine((&p.0, p.1), (&q.0, q.1), how))?, true))
}

/// `into` a box: whole ("contain") or filling it, cut at its edge ("cover").
fn placed(s: &Shape, x: f64, y: f64, w: f64, h: f64, how: &str) -> Got<Shape> {
    let b = boxed(s);
    if b.width() <= 0.0 || b.height() <= 0.0 {
        return Ok(s.clone());
    }
    let (kx, ky) = (w / b.width(), h / b.height());
    let k = match how {
        "contain" => kx.min(ky),
        "cover" => kx.max(ky),
        other => return fail(format!("a shape goes in a box by \"contain\" or \"cover\", not \"{other}\"")),
    };
    let to = Affine::translate((x + (w - b.width() * k) / 2.0, y + (h - b.height() * k) / 2.0)) * Affine::scale(k) * Affine::translate((-b.x0, -b.y0));
    let inside = s.clone().placed(to);
    if how == "contain" {
        return Ok(inside);
    }
    let mut frame = Shape::new(What::Group { kids: Rc::new(vec![inside.placed(Affine::translate((-x, -y)))]), clip: true }, x, y, w, h);
    frame.name = s.name.clone();
    Ok(frame)
}

/// Shapes laid so a repeat meets itself: what hangs over an edge is there again at the other.
fn seamed(list: Vec<Shape>, w: f64, h: f64) -> Vec<Shape> {
    let mut out = Vec::with_capacity(list.len());
    for s in list {
        let b = boxed(&s);
        let edge = s.line.as_ref().map_or(0.0, |l| l.w / 2.0);
        let over = |lo: f64, hi: f64, size: f64| -> Vec<f64> { (-3..=3).map(|k| k as f64 * size).filter(|d| hi + edge + d > 0.0 && lo - edge + d < size).collect() };
        for dy in over(b.y0, b.y1, h) {
            for dx in over(b.x0, b.x1, w) {
                out.push(s.clone().placed(Affine::translate((dx, dy))));
            }
        }
    }
    out
}

/// Shapes of one look as one path, in the first one's look: a thousand leaves are one shape to a drawing.
fn joined(list: Vec<Shape>) -> Got<Shape> {
    let Some(first) = list.first().cloned() else { return Ok(Shape::group(Vec::new())) };
    let mut all = BezPath::new();
    for s in &list {
        let (p, e) = or(s.outline())?;
        // holes stay holes when loops of different shapes lie over each other
        let p = if e { or(outline::plain(&p, true))? } else { p };
        all.extend(p.iter());
    }
    Ok(first.wearing(&all, false))
}

fn base(e: &mut Engine, notes: &Rc<RefCell<Vec<String>>>) {
    e.register_type_with_name::<Shape>("shape").register_type_with_name::<Dice>("dice");

    // ---------- making
    e.register_fn("rect", |x: Dynamic, y: Dynamic, w: Dynamic, h: Dynamic| Ok::<_, Fail>(Shape::new(What::Rect, num(&x)?, num(&y)?, num(&w)?.max(0.0), num(&h)?.max(0.0))));
    e.register_fn("ellipse", |x: Dynamic, y: Dynamic, w: Dynamic, h: Dynamic| Ok::<_, Fail>(Shape::new(What::Ellipse, num(&x)?, num(&y)?, num(&w)?.max(0.0), num(&h)?.max(0.0))));
    e.register_fn("circle", |x: Dynamic, y: Dynamic, r: Dynamic| {
        let r = num(&r)?.max(0.0);
        Ok::<_, Fail>(Shape::new(What::Ellipse, num(&x)? - r, num(&y)? - r, r * 2.0, r * 2.0))
    });
    e.register_fn("line", |a: Dynamic, b: Dynamic, c: Dynamic, d: Dynamic| {
        let mut p = BezPath::new();
        p.move_to((num(&a)?, num(&b)?));
        p.line_to((num(&c)?, num(&d)?));
        Ok::<_, Fail>(Shape::path(&p, false).with_line("#201e19", 1.0))
    });
    e.register_fn("path", |d: &str| Ok::<_, Fail>(Shape::path(&or(outline::read(d))?, false)));
    e.register_fn("poly", |list: Array, closed: bool| {
        let pts = points(&list)?;
        let mut p = BezPath::new();
        for (i, at) in pts.iter().enumerate() {
            if i == 0 {
                p.move_to(*at);
            } else {
                p.line_to(*at);
            }
        }
        if closed && pts.len() > 1 {
            p.close_path();
        }
        Ok::<_, Fail>(Shape::path(&p, false))
    });
    e.register_fn("smooth", |list: Array, closed: bool| Ok::<_, Fail>(Shape::path(&outline::through(&points(&list)?, closed), false)));
    e.register_fn("group", |list: Array| Ok::<_, Fail>(Shape::group(gathered(list.into())?)));
    e.register_fn("group", |name: ImmutableString, list: Array| {
        let mut g = Shape::group(gathered(list.into())?);
        g.name = Some(name.as_str().into());
        Ok::<_, Fail>(g)
    });
    e.register_fn("window", |x: Dynamic, y: Dynamic, w: Dynamic, h: Dynamic, list: Array| {
        // a frame: what it holds is cut at its edge
        let (x, y) = (num(&x)?, num(&y)?);
        let kids = gathered(list.into())?.into_iter().map(|k| k.placed(Affine::translate((-x, -y)))).collect();
        Ok::<_, Fail>(Shape::new(What::Group { kids: Rc::new(kids), clip: true }, x, y, num(&w)?.max(0.0), num(&h)?.max(0.0)))
    });

    // ---------- words
    e.register_fn("words", |s: &str, x: Dynamic, y: Dynamic, st: Map| Ok::<_, Fail>(words(s, num(&x)?, num(&y)?, &style(&st)?)));
    e.register_fn("wide", |s: &str, st: Map| {
        let st = style(&st)?;
        Ok::<_, Fail>(st.said(s).split('\n').map(|l| letters::wide(l, st.look)).fold(0.0, f64::max))
    });
    e.register_fn("broken", |s: &str, w: Dynamic, st: Map| {
        let st = style(&st)?;
        Ok::<_, Fail>(letters::broken(&st.said(s), num(&w)?.max(0.01), st.look).into_iter().map(Dynamic::from).collect::<Array>())
    });
    e.register_fn("capital", |st: Map| Ok::<_, Fail>(letters::capital(style(&st)?.look)));
    e.register_fn("letters", |s: &mut Shape| {
        // words as outlines, so no font is needed to print or cut them
        let mut out = Vec::new();
        or(s.flat(Affine::IDENTITY, &mut out))?;
        let mut g = if out.len() == 1 { out.remove(0) } else { Shape::group(out) };
        g.name = s.name.clone();
        g.edits = s.edits.clone();
        Ok::<_, Fail>(g)
    });

    // ---------- the look
    e.register_fn("fill", |s: &mut Shape, c: &str| s.clone().filled(json!({ "kind": "solid", "color": &*color(c)? })));
    e.register_fn("fill", |s: &mut Shape, c: &str, a: Dynamic| s.clone().filled(json!({ "kind": "solid", "color": &*color(c)?, "a": num(&a)?.clamp(0.0, 1.0) })));
    e.register_fn("fade_to", |s: &mut Shape, a: &str, b: &str, turn: Dynamic| {
        // a gradient across it, `turn` degrees from left-to-right
        let m = Affine::translate((0.5, 0.5)) * Affine::rotate(num(&turn)?.to_radians()) * Affine::translate((-0.5, -0.5));
        s.clone().filled(json!({ "kind": "linear", "stops": [{ "at": 0, "color": &*color(a)? }, { "at": 1, "color": &*color(b)? }], "m": m.as_coeffs() }))
    });
    e.register_fn("bare", |s: &mut Shape| Shape { fill: None, ..s.clone() });
    e.register_fn("line", |s: &mut Shape, c: &str, w: Dynamic| {
        let w = num(&w)?;
        let c = color(c)?;
        Ok::<_, Fail>(if w > 0.0 { s.clone().with_line(&c, w) } else { Shape { line: None, ..s.clone() } })
    });
    let lined = |s: &Shape, to: &dyn Fn(&mut Line)| {
        let mut s = s.clone();
        if let Some(l) = &mut s.line {
            to(l);
        }
        s
    };
    e.register_fn("round", move |s: &mut Shape| lined(s, &|l| l.round = true));
    e.register_fn("inside", move |s: &mut Shape| lined(s, &|l| l.inside = true));
    e.register_fn("dash", move |s: &mut Shape, d: Dynamic| {
        let d = num(&d)?.max(0.0);
        Ok::<_, Fail>(lined(s, &|l| l.dash = d))
    });
    e.register_fn("radius", |s: &mut Shape, r: Dynamic| Ok::<_, Fail>(Shape { radius: num(&r)?.max(0.0), ..s.clone() }));
    e.register_fn("fade", |s: &mut Shape, a: Dynamic| Ok::<_, Fail>(Shape { fade: num(&a)?.clamp(0.0, 1.0), ..s.clone() }));
    e.register_fn("mix", |s: &mut Shape, how: ImmutableString| Shape { mix: Some(how.as_str().into()).filter(|m: &Rc<str>| !m.is_empty() && &**m != "normal"), ..s.clone() });
    e.register_fn("named", |s: &mut Shape, n: ImmutableString| Shape { name: Some(n.as_str().into()), ..s.clone() });
    e.register_fn("edits", |s: &mut Shape, dial: ImmutableString| Shape { edits: Some(dial.as_str().into()), ..s.clone() });
    e.register_fn("mask", |s: &mut Shape| Shape { mask: true, ..s.clone() });
    e.register_fn("job", |s: &mut Shape, j: ImmutableString| match j.as_str() {
        "cut" | "score" | "engrave" | "skip" => Ok::<_, Fail>(Shape { job: Some(j.as_str().into()), ..s.clone() }),
        other => fail(format!("a laser can cut, score, engrave or skip a shape, not \"{other}\"")),
    });

    // ---------- the place
    e.register_fn("move", |s: &mut Shape, x: Dynamic, y: Dynamic| Ok::<_, Fail>(s.clone().placed(Affine::translate((num(&x)?, num(&y)?)))));
    e.register_fn("to", |s: &mut Shape, x: Dynamic, y: Dynamic| {
        let b = boxed(s);
        Ok::<_, Fail>(s.clone().placed(Affine::translate((num(&x)? - b.x0, num(&y)? - b.y0))))
    });
    e.register_fn("turn", |s: &mut Shape, deg: Dynamic| {
        let c = boxed(s).center();
        Ok::<_, Fail>(s.clone().placed(Affine::rotate_about(num(&deg)?.to_radians(), c)))
    });
    e.register_fn("turn", |s: &mut Shape, deg: Dynamic, x: Dynamic, y: Dynamic| Ok::<_, Fail>(s.clone().placed(Affine::rotate_about(num(&deg)?.to_radians(), Point::new(num(&x)?, num(&y)?)))));
    e.register_fn("scale", |s: &mut Shape, k: Dynamic| {
        let c = boxed(s).center().to_vec2();
        Ok::<_, Fail>(s.clone().placed(Affine::translate(c) * Affine::scale(num(&k)?) * Affine::translate(-c)))
    });
    e.register_fn("scale", |s: &mut Shape, kx: Dynamic, ky: Dynamic, x: Dynamic, y: Dynamic| {
        let c = kurbo::Vec2::new(num(&x)?, num(&y)?);
        Ok::<_, Fail>(s.clone().placed(Affine::translate(c) * Affine::scale_non_uniform(num(&kx)?, num(&ky)?) * Affine::translate(-c)))
    });
    e.register_fn("into", |s: &mut Shape, x: Dynamic, y: Dynamic, w: Dynamic, h: Dynamic, how: &str| placed(s, num(&x)?, num(&y)?, num(&w)?, num(&h)?, how));
    e.register_get("x", |s: &mut Shape| boxed(s).x0);
    e.register_get("y", |s: &mut Shape| boxed(s).y0);
    e.register_get("w", |s: &mut Shape| boxed(s).width());
    e.register_get("h", |s: &mut Shape| boxed(s).height());

    // how many characters its outline comes to: a drawing keeps at most 400,000 in one
    e.register_get("long", |s: &mut Shape| Ok::<_, Fail>(outline::write(&or(s.outline())?.0).len() as f64));

    // ---------- outlines
    e.register_fn("unite", |a: &mut Shape, b: Shape| both(a, &b, Join2::Unite));
    e.register_fn("cut", |a: &mut Shape, b: Shape| both(a, &b, Join2::Cut));
    e.register_fn("common", |a: &mut Shape, b: Shape| both(a, &b, Join2::Common));
    e.register_fn("apart", |a: &mut Shape, b: Shape| both(a, &b, Join2::Apart));
    e.register_fn("grow", |s: &mut Shape, by: Dynamic| {
        let (p, odd) = or(s.outline())?;
        Ok::<_, Fail>(s.wearing(&or(outline::grown(&p, odd, num(&by)?, true))?, true))
    });
    e.register_fn("soften", |s: &mut Shape, r: Dynamic| {
        let (p, odd) = or(s.outline())?;
        Ok::<_, Fail>(s.wearing(&outline::rounded(&p, num(&r)?, None), odd))
    });
    e.register_fn("simpler", |s: &mut Shape, off: Dynamic| {
        let (p, odd) = or(s.outline())?;
        Ok::<_, Fail>(s.wearing(&outline::simpler(&p, num(&off)?), odd))
    });
    e.register_fn("drawn", |s: &mut Shape| {
        // its line as an outline of its own, filled
        let Some(l) = s.line.clone() else { return Ok::<_, Fail>(s.clone()) };
        let (p, _) = or(s.outline())?;
        let (cap, join) = if l.round { (kurbo::Cap::Round, kurbo::Join::Round) } else { (kurbo::Cap::Butt, kurbo::Join::Miter) };
        let dash = if l.dash > 0.0 { vec![l.dash, l.dash] } else { vec![] };
        let mut out = s.wearing(&or(outline::stroked(&p, l.w, cap, join, &dash))?, true);
        out.line = None;
        out.fill = Some(json!({ "kind": "solid", "color": &*l.color }));
        Ok(out)
    });
    e.register_fn("holds", |s: &mut Shape, x: Dynamic, y: Dynamic| {
        let (p, odd) = or(s.outline())?;
        Ok::<_, Fail>(outline::holds(&p, odd, Point::new(num(&x)?, num(&y)?)))
    });
    e.register_fn("along", |s: &mut Shape, step: Dynamic| {
        let (p, _) = or(s.outline())?;
        Ok::<_, Fail>(outline::along(&p, num(&step)?).into_iter().map(|(at, deg)| Dynamic::from(vec![Dynamic::from(at.x), at.y.into(), deg.into()])).collect::<Array>())
    });
    e.register_fn("joined", |list: Array| joined(gathered(list.into())?));

    // ---------- repeats
    e.register_fn("seamed", |list: Array, w: Dynamic, h: Dynamic| {
        let (w, h) = (num(&w)?, num(&h)?);
        if w <= 0.0 || h <= 0.0 {
            return fail("a repeat has a width and a height");
        }
        Ok::<_, Fail>(seamed(gathered(list.into())?, w, h).into_iter().map(Dynamic::from).collect::<Array>())
    });
    e.register_fn("tiled", |list: Array, w: Dynamic, h: Dynamic, across: Dynamic, down: Dynamic| {
        // the repeat laid edge to edge: a path carries every copy itself, so the count of shapes stays the repeat's own
        let (w, h, nx, ny) = (num(&w)?, num(&h)?, whole(&across)?.clamp(1, 60), whole(&down)?.clamp(1, 60));
        let mut out: Array = Vec::new();
        for s in gathered(list.into())? {
            if let (What::Path { d, evenodd }, true) = (&s.what, s.fill.as_ref().is_none_or(|f| f["kind"] == "solid")) {
                let mut all = BezPath::new();
                for j in 0..ny {
                    for i in 0..nx {
                        all.extend(outline::moved(d, Affine::translate((i as f64 * w, j as f64 * h)) * s.m).iter());
                    }
                }
                out.push(Dynamic::from(s.wearing(&all, *evenodd)));
                continue;
            }
            for j in 0..ny {
                for i in 0..nx {
                    out.push(Dynamic::from(s.clone().placed(Affine::translate((i as f64 * w, j as f64 * h)))));
                }
            }
        }
        Ok::<_, Fail>(out)
    });
    e.register_fn("packed", |w: Dynamic, h: Dynamic, radii: Array, gap: Dynamic, even: Dynamic, seed: Dynamic| {
        let radii = radii.iter().map(num).collect::<Got<Vec<f64>>>()?;
        if radii.len() > 4000 {
            return fail("at most 4000 pieces go on one repeat");
        }
        let got = chance::packed(num(&w)?, num(&h)?, &radii, num(&gap)?, num(&even)?, &mut Dice::new(whole(&seed)?));
        Ok::<_, Fail>(got.into_iter().map(|(x, y, n)| Dynamic::from(vec![Dynamic::from(x), y.into(), Dynamic::from(n as i64)])).collect::<Array>())
    });
    e.register_fn("neighbours", |list: Array, w: Dynamic, h: Dynamic| {
        let at: Vec<(f64, f64)> = points(&list)?.into_iter().map(|p| (p.x, p.y)).collect();
        if at.len() > 600 {
            return fail("at most 600 places are joined into a net");
        }
        let got = chance::neighbours(&at, num(&w)?, num(&h)?);
        Ok::<_, Fail>(got.into_iter().map(|(i, j, dx, dy)| Dynamic::from(vec![Dynamic::from(i as i64), Dynamic::from(j as i64), dx.into(), dy.into()])).collect::<Array>())
    });

    // ---------- chance
    e.register_fn("dice", |seed: Dynamic| Ok::<_, Fail>(Dice::new(whole(&seed)?)));
    e.register_fn("roll", |d: &mut Dice| d.next());
    e.register_fn("roll", |d: &mut Dice, a: Dynamic, b: Dynamic| {
        let (a, b) = (num(&a)?, num(&b)?);
        Ok::<_, Fail>(a + (b - a) * d.next())
    });
    e.register_fn("pick", |d: &mut Dice, list: Array| {
        if list.is_empty() {
            return fail("there is nothing to pick from");
        }
        let i = (d.next() * list.len() as f64) as usize;
        Ok::<_, Fail>(list[i.min(list.len() - 1)].clone())
    });
    e.register_fn("noise", |x: Dynamic, y: Dynamic, seed: Dynamic| Ok::<_, Fail>(chance::noise(num(&x)?, num(&y)?, whole(&seed)?)));

    // ---------- colours and the rest
    e.register_fn("blend", |a: &str, b: &str, t: Dynamic| Ok::<_, Fail>(mixed(&color(a)?, &color(b)?, num(&t)?)));
    e.register_fn("ink_on", |c: &str| {
        // what reads on it: dark on light, light on dark
        let [r, g, b] = parts(&color(c)?).map(|v| v / 255.0).map(|v| if v <= 0.040_45 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) });
        Ok::<_, Fail>(if 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 { "#201e19" } else { "#ffffff" })
    });
    e.register_fn("clamp", |v: Dynamic, a: Dynamic, b: Dynamic| {
        let (a, b) = (num(&a)?, num(&b)?);
        Ok::<_, Fail>(num(&v)?.clamp(a.min(b), b.max(a)))
    });
    let kept = notes.clone();
    e.register_fn("say", move |s: &str| {
        let mut n = kept.borrow_mut();
        if n.len() < 12 && !n.iter().any(|x| x == s) {
            n.push(s.chars().take(300).collect());
        }
    });
}

impl Shape {
    fn filled(self, f: Value) -> Got<Shape> {
        if matches!(self.what, What::Given { .. } | What::Picture { .. }) {
            return fail("shapes that were handed in keep their own colours: ask for them as outlines to colour them");
        }
        // a group's fill is what each shape in it is filled with
        if let What::Group { kids, clip } = &self.what {
            let kids = kids.iter().map(|k| if matches!(k.what, What::Given { .. } | What::Picture { .. }) { Ok(k.clone()) } else { k.clone().filled(f.clone()) }).collect::<Got<Vec<_>>>()?;
            return Ok(Shape { what: What::Group { kids: Rc::new(kids), clip: *clip }, ..self });
        }
        Ok(Shape { fill: Some(f), ..self })
    }
    fn with_line(self, c: &str, w: f64) -> Shape {
        Shape { line: Some(Line { color: c.into(), w, round: false, dash: 0.0, inside: false }), ..self }
    }
}

/// One script, compiled.
struct Plugin {
    engine: Engine,
    functions: AST,
    notes: Rc<RefCell<Vec<String>>>,
}

/// Where in a script it went wrong, and what it says: the innermost place.
fn trouble(mut err: EvalAltResult) -> Trouble {
    loop {
        match err {
            EvalAltResult::ErrorInFunctionCall(_, _, inner, at) => {
                if inner.position().is_none() {
                    let mut t = trouble(*inner);
                    if t.line == 0 {
                        t.line = at.line().unwrap_or(0);
                    }
                    return t;
                }
                err = *inner;
            }
            mut last => {
                let line = last.take_position().line().unwrap_or(0);
                let message = match last {
                    EvalAltResult::ErrorRuntime(said, _) => said.to_string(),
                    EvalAltResult::ErrorTooManyOperations(_) => "it took too long and was stopped: fewer pieces, or a smaller sheet".to_owned(),
                    other => other.to_string(),
                };
                return Trouble { line, message };
            }
        }
    }
}

impl Plugin {
    fn compile(source: &str) -> Result<Plugin, Trouble> {
        let notes = Rc::default();
        let mut engine = Engine::new();
        engine.disable_symbol("eval");
        engine.on_print(|_| {}).on_debug(|_, _, _| {});
        engine.set_max_operations(MAX_OPERATIONS).set_max_call_levels(48).set_max_expr_depths(96, 96);
        engine.set_max_string_size(4 << 20).set_max_array_size(200_000).set_max_map_size(100_000).set_max_functions(1024).set_max_variables(1024);
        base(&mut engine, &notes);
        let ast = engine.compile(source).map_err(|e| Trouble { line: e.position().line().unwrap_or(0), message: e.err_type().to_string() })?;
        let functions = ast.clone_functions_only();
        // what a script sets down outside its functions is worked out once, and every function reads it
        let mut scope = Scope::new();
        engine.run_ast_with_scope(&mut scope, &ast).map_err(|e| trouble(*e))?;
        let mut constants = Module::new();
        for (name, _, value) in scope.iter() {
            constants.set_var(name, value);
        }
        engine.register_global_module(constants.into());
        Ok(Plugin { engine, functions, notes })
    }

    fn has(&self, name: &str, takes: usize) -> bool {
        self.functions.iter_functions().any(|f| f.name == name && f.params.len() == takes)
    }

    fn call(&self, name: &str, args: impl rhai::FuncArgs) -> Result<Dynamic, Trouble> {
        self.notes.borrow_mut().clear();
        self.engine.call_fn_with_options::<Dynamic>(CallFnOptions::new().eval_ast(false), &mut Scope::new(), &self.functions, name, args).map_err(|e| trouble(*e))
    }
}

thread_local! {
    /// the scripts used lately, compiled: a dial being dragged runs one many times
    static KEPT: RefCell<HashMap<u64, Rc<Plugin>>> = RefCell::default();
}
fn plugin(source: &str) -> Result<Rc<Plugin>, Trouble> {
    let mut h = DefaultHasher::new();
    source.hash(&mut h);
    let key = h.finish();
    if let Some(p) = KEPT.with(|k| k.borrow().get(&key).cloned()) {
        return Ok(p);
    }
    let p = Rc::new(Plugin::compile(source)?);
    KEPT.with(|k| {
        let mut k = k.borrow_mut();
        if k.len() >= 16 {
            k.clear();
        }
        k.insert(key, p.clone());
    });
    Ok(p)
}

/// Everything a drawing covers as one outline: `[[d, evenodd], …]`, joined. Past what is worth joining they are only laid
/// together, which is right wherever they don't lie over each other.
fn silhouette(v: &Value) -> Option<BezPath> {
    let mut all = BezPath::new();
    let list = v.as_array()?;
    for one in list {
        let p = outline::read(one[0].as_str()?).ok()?;
        let odd = one[1].as_bool().unwrap_or(false);
        if list.len() <= 80 {
            all = if all.elements().is_empty() { outline::plain(&p, odd) } else { outline::combine((&all, true), (&p, odd), Join2::Unite) }.ok()?;
        } else {
            all.extend(outline::plain(&p, odd).ok()?.iter());
        }
    }
    (!all.elements().is_empty()).then_some(all)
}

/// A dial's value as a script reads it. Numbers are never whole numbers there, so a half is a half. Shapes from the
/// drawing (`nodes`) and pictures (`src`) come as `#{ w, h, shape, outline }`.
fn given(v: &Value) -> Dynamic {
    match v {
        Value::Null => Dynamic::UNIT,
        Value::Bool(b) => (*b).into(),
        Value::Number(n) => n.as_f64().unwrap_or(0.0).into(),
        Value::String(s) => s.clone().into(),
        Value::Array(a) => a.iter().map(given).collect::<Array>().into(),
        Value::Object(o) => {
            let mut m: Map = o.iter().filter(|(k, _)| *k != "nodes" && *k != "outline").map(|(k, v)| (k.as_str().into(), given(v))).collect();
            let size = |k: &str| o.get(k).and_then(Value::as_f64).unwrap_or(0.0).max(0.0);
            let what = match (o.get("nodes"), o.get("src")) {
                (Some(Value::Array(n)), _) => Some(What::Given { nodes: Rc::new(n.clone()) }),
                (_, Some(Value::String(s))) => Some(What::Picture { src: s.as_str().into(), fit: "cover" }),
                _ => None,
            };
            if let Some(what) = what {
                m.insert("count".into(), Dynamic::from(o.get("nodes").and_then(Value::as_array).map_or(1, Vec::len) as f64));
                m.insert("shape".into(), Dynamic::from(Shape::new(what, 0.0, 0.0, size("w"), size("h"))));
                m.insert("outline".into(), o.get("outline").and_then(silhouette).map_or(Dynamic::UNIT, |p| Dynamic::from(Shape::path(&p, true))));
            }
            m.into()
        }
    }
}

fn plain(d: &Dynamic) -> Result<Value, Trouble> {
    rhai::serde::from_dynamic::<Value>(d).map_err(|e| Trouble::from(format!("that can't be read: {e}")))
}

fn text<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("")
}

/// Does one thing asked for by the page. Everything in and out is JSON.
pub fn answer(ask: &Value) -> Result<Value, Trouble> {
    let source = text(ask, "source");
    match text(ask, "op") {
        "about" => {
            let p = plugin(source)?;
            if !p.has("about", 0) || !(p.has("draw", 1) || p.has("stand", 1)) {
                return Err("a plugin has `fn about()`, and `fn draw(p)` or `fn stand(p)`".to_owned().into());
            }
            plain(&p.call("about", ())?)
        }
        "draw" => {
            let p = plugin(source)?;
            let got = p.call("draw", (given(&ask["with"]),))?;
            // shapes alone, or `#{ shapes, w, h }` where it sets the sheet's size too
            let (list, size) = match got.read_lock::<Map>() {
                Some(m) => {
                    let side = |k: &str| m.get(k).and_then(|v| num(v).ok()).filter(|v| *v > 0.0);
                    (m.get("shapes").cloned().unwrap_or_default(), side("w").zip(side("h")))
                }
                None => (got.clone(), None),
            };
            let shapes = gathered(list).map_err(|e| trouble(*e))?;
            let root = text(ask, "root");
            let (mut out, mut next) = (Vec::new(), 0);
            for (i, s) in shapes.iter().enumerate() {
                s.nodes(root, root, i, &mut next, &mut out);
                if out.len() > MAX_SHAPES {
                    return Err(format!("it drew more than {MAX_SHAPES} shapes, the most a drawing holds: fewer pieces, or join them").into());
                }
            }
            let mut said = json!({ "nodes": out, "notes": *p.notes.borrow() });
            if let Some((w, h)) = size {
                said["w"] = json!(w);
                said["h"] = json!(h);
            }
            Ok(said)
        }
        "stand" => plain(&plugin(source)?.call("stand", (given(&ask["with"]),))?),
        "outline" => by_hand(ask),
        "letters" => {
            let look = Look { size: ask["size"].as_f64().unwrap_or(12.0), weight: ask["weight"].as_f64().unwrap_or(400.0), italic: ask["italic"].as_bool().unwrap_or(false), letter: ask["letter"].as_f64().unwrap_or(0.0) };
            let (p, missing) = letters::outlined(text(ask, "chars"), look);
            Ok(json!({ "d": outline::write(&p), "missing": missing, "w": letters::wide(text(ask, "chars"), look) }))
        }
        other => Err(format!("the engine has no \"{other}\"").into()),
    }
}

/// The outline work a person asks for in the editor.
fn by_hand(ask: &Value) -> Result<Value, Trouble> {
    let own = |k: &str| -> Result<(BezPath, bool), String> { Ok((outline::read(text(ask, k))?, ask[format!("{k}_evenodd")].as_bool().unwrap_or(false))) };
    let by = ask["by"].as_f64().unwrap_or(0.0);
    let (a, odd) = own("a")?;
    let said = |p: BezPath, evenodd: bool| json!({ "d": outline::write(&p), "evenodd": evenodd });
    Ok(match text(ask, "do") {
        how @ ("unite" | "cut" | "common" | "apart") => {
            let (b, o) = own("b")?;
            let how = match how {
                "unite" => Join2::Unite,
                "cut" => Join2::Cut,
                "common" => Join2::Common,
                _ => Join2::Apart,
            };
            said(outline::combine((&a, odd), (&b, o), how)?, true)
        }
        "grow" => said(outline::grown(&a, odd, by, ask["round"].as_bool().unwrap_or(false))?, true),
        "drawn" => {
            let round = |k: &str| text(ask, k) == "round";
            let cap = if round("cap") { kurbo::Cap::Round } else if text(ask, "cap") == "square" { kurbo::Cap::Square } else { kurbo::Cap::Butt };
            let join = if round("join") { kurbo::Join::Round } else if text(ask, "join") == "bevel" { kurbo::Join::Bevel } else { kurbo::Join::Miter };
            let dash: Vec<f64> = ask["dash"].as_array().map(|d| d.iter().filter_map(Value::as_f64).collect()).unwrap_or_default();
            said(outline::stroked(&a, by, cap, join, &dash)?, true)
        }
        "simpler" => said(outline::simpler(&a, by), odd),
        "round" => {
            let only: Option<Vec<(usize, usize)>> = ask["only"].as_array().map(|l| l.iter().filter_map(|p| Some((p[0].as_u64()? as usize, p[1].as_u64()? as usize))).collect());
            said(outline::rounded(&a, by, only.as_deref()), odd)
        }
        "plain" => said(outline::plain(&a, odd)?, true),
        other => return Err(format!("an outline can't be \"{other}\"").into()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEAD: &str = "fn about() { #{ name: \"T\", kind: \"make\", dials: [] } }\n";
    fn draw(body: &str, with: Value) -> Result<Value, Trouble> {
        letters::app_faces();
        answer(&json!({ "op": "draw", "source": format!("{HEAD}{body}"), "root": "g", "with": with }))
    }
    fn said(body: &str) -> String {
        draw(body, json!({})).unwrap_err().message
    }

    #[test]
    fn shapes_come_out_as_a_drawings_nodes() {
        let got = draw("fn draw(p) { [group(\"A\", [rect(10, 20, 30, 40).fill(p.ink), circle(100, 50, 5).fill(\"#ffffff\").named(\"dot\")])] }", json!({ "ink": "#325BB4" })).unwrap();
        let n = &got["nodes"];
        assert_eq!((n[0]["id"].as_str(), n[0]["in"].as_str(), n[0]["type"].as_str()), (Some("g.0"), Some("g"), Some("group")));
        assert_eq!((n[0]["x"].as_f64(), n[0]["w"].as_f64()), (Some(10.0), Some(95.0)));
        assert_eq!((n[1]["in"].as_str(), n[1]["x"].as_f64(), n[1]["fills"][0]["color"].as_str()), (Some("g.0"), Some(0.0), Some("#325bb4")));
        assert_eq!(n[2]["name"], "dot");
    }

    #[test]
    fn a_shape_changed_leaves_the_first_as_it_was() {
        let got = draw("fn draw(p) { let a = rect(0,0,10,10).fill(\"#000000\"); let b = a.fill(\"#ffffff\").move(5, 5); [a, b] }", json!({})).unwrap();
        assert_eq!(got["nodes"][0]["fills"][0]["color"], "#000000");
        assert_eq!(got["nodes"][1]["x"], 5.0);
    }

    #[test]
    fn a_hole_stays_a_hole_when_shapes_are_joined() {
        let got = draw("fn draw(p) { let ring = circle(0,0,10).fill(\"#000000\").cut(circle(0,0,5)); let two = joined([ring, ring.move(30, 0)]); if two.holds(0, 0) || !two.holds(7.5, 0) || !two.holds(37.5, 0) { throw \"filled\" } [two] }", json!({})).unwrap();
        assert_eq!(got["nodes"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn what_is_handed_in_is_placed_under_names_of_its_own() {
        let art = json!({ "w": 10, "h": 10, "nodes": [{ "id": "a", "type": "group" }, { "id": "b", "in": "a", "type": "rect" }], "outline": [["M0 0L10 0L10 10L0 10Z", false], ["M5 5L15 5L15 15L5 15Z", false]] });
        let got = draw("fn draw(p) { if p.art.outline.w != 15.0 { throw \"outline\" } [p.art.shape.into(0, 0, 50, 100, \"contain\"), p.art.shape] }", json!({ "art": art })).unwrap();
        let n = got["nodes"].as_array().unwrap();
        assert_eq!(n.len(), 6);
        assert_eq!((n[0]["m"][0].as_f64(), n[0]["y"].as_f64()), (Some(5.0), Some(25.0)));
        assert_eq!(n[2]["in"], n[1]["id"]);
        let names: std::collections::HashSet<_> = n.iter().map(|n| n["id"].as_str().unwrap()).collect();
        assert_eq!(names.len(), 6);
    }

    #[test]
    fn a_seam_has_what_crosses_it_on_both_sides() {
        let got = draw("fn draw(p) { seamed([circle(2, 50, 5).fill(\"#000000\"), circle(50, 50, 5).fill(\"#000000\")], 100, 100) }", json!({})).unwrap();
        let mut at: Vec<f64> = got["nodes"].as_array().unwrap().iter().map(|n| n["x"].as_f64().unwrap()).collect();
        at.sort_by(f64::total_cmp);
        assert_eq!(at, [-3.0, 45.0, 97.0]);
    }

    #[test]
    fn a_script_that_goes_wrong_says_where_and_one_that_runs_away_is_stopped() {
        let t = draw("fn draw(p) {\n  let x = 1;\n  x.nothing()\n}", json!({})).unwrap_err();
        assert_eq!(t.line, 4, "{t:?}");
        assert!(said("fn draw(p) { loop { } }").contains("too long"));
        assert!(said("fn draw(p) { f() } fn f() { f() }").to_lowercase().contains("stack") );
        assert!(said("fn draw(p) { [rect(0,0,1,1).fill(\"red\")] }").contains("#rrggbb"));
        assert!(said("fn draw(p) { let o = []; for i in 0..5000 { o.push(rect(i,0,1,1)); } o }").contains("4000"));
        assert!(said("fn draw(p) { import \"x\" as y; [] }").len() > 0);
    }

    #[test]
    fn the_same_dials_draw_the_same_shapes() {
        let body = "fn draw(p) { let d = dice(p.seed); let o = []; for q in packed(100, 100, [5, 5, 5, 8, 8], 1, 0.5, p.seed) { o.push(circle(q[0], q[1], d.roll(1, 3))); } o }";
        assert_eq!(draw(body, json!({ "seed": 4 })), draw(body, json!({ "seed": 4 })));
        assert_ne!(draw(body, json!({ "seed": 4 })), draw(body, json!({ "seed": 5 })));
    }
}
