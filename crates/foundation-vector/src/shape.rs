//! What a script draws with: a shape, as a drawing keeps it (packages/protocol/src/vectors.ts VectorNode). Every change
//! answers a new shape, so one drawn once can be used in several places.

use std::rc::Rc;

use kurbo::{Affine, BezPath, Rect};
use serde_json::{json, Map, Value};

use crate::letters::{self, Look};
use crate::outline;

#[derive(Clone, Debug, PartialEq)]
pub enum What {
    Rect,
    Ellipse,
    Path { d: Rc<BezPath>, evenodd: bool },
    Words { chars: Rc<str>, look: Look, font: Option<Rc<str>>, align: Option<&'static str>, line: Option<f64>, underline: bool },
    Picture { src: Rc<str>, fit: &'static str },
    Group { kids: Rc<Vec<Shape>>, clip: bool },
    /// shapes that came from the drawing: passed through whole, never looked into
    Given { nodes: Rc<Vec<Value>> },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub color: Rc<str>,
    pub w: f64,
    pub round: bool,
    pub dash: f64,
    pub inside: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Shape {
    pub what: What,
    /// its own box, before `m`
    pub w: f64,
    pub h: f64,
    /// from its own space to what holds it
    pub m: Affine,
    pub fill: Option<Value>,
    pub line: Option<Line>,
    pub radius: f64,
    pub fade: f64,
    pub mix: Option<Rc<str>>,
    pub name: Option<Rc<str>>,
    /// what is done with it on a laser: cut, score, engrave or skip
    pub job: Option<Rc<str>>,
    /// the dial a double press on it opens
    pub edits: Option<Rc<str>>,
    pub mask: bool,
}

impl Shape {
    pub fn new(what: What, x: f64, y: f64, w: f64, h: f64) -> Shape {
        Shape { what, w, h, m: Affine::translate((x, y)), fill: None, line: None, radius: 0.0, fade: 1.0, mix: None, name: None, job: None, edits: None, mask: false }
    }

    /// A path keeps its outline in its own space, from 0,0 to its size.
    pub fn path(p: &BezPath, evenodd: bool) -> Shape {
        let b = outline::bounds(p).unwrap_or(Rect::ZERO);
        let d = outline::moved(p, Affine::translate((-b.x0, -b.y0)));
        Shape::new(What::Path { d: Rc::new(d), evenodd }, b.x0, b.y0, b.width(), b.height())
    }

    pub fn group(kids: Vec<Shape>) -> Shape {
        let b = kids.iter().filter_map(Shape::bounds).reduce(|a, b| a.union(b)).unwrap_or(Rect::ZERO);
        let back = Affine::translate((-b.x0, -b.y0));
        let kids = kids.into_iter().map(|k| k.placed(back)).collect();
        Shape::new(What::Group { kids: Rc::new(kids), clip: false }, b.x0, b.y0, b.width(), b.height())
    }

    pub fn placed(mut self, by: Affine) -> Shape {
        self.m = by * self.m;
        self
    }

    /// what it covers, in the space of what holds it
    pub fn bounds(&self) -> Option<Rect> {
        if let What::Group { kids, clip: false } = &self.what {
            return kids.iter().filter_map(|k| k.clone().placed(self.m).bounds()).reduce(|a, b| a.union(b));
        }
        let box_ = self.m.transform_rect_bbox(Rect::new(0.0, 0.0, self.w, self.h));
        // a turned path covers less than its turned box
        match &self.what {
            What::Path { d, .. } if self.m.as_coeffs()[1] != 0.0 || self.m.as_coeffs()[2] != 0.0 => outline::bounds(&outline::moved(d, self.m)),
            _ => Some(box_),
        }
    }

    /// Its outline in the space of what holds it, and how it is filled. A group's is all of what it holds, joined.
    pub fn outline(&self) -> Result<(BezPath, bool), String> {
        let own = Rect::new(0.0, 0.0, self.w, self.h);
        let (p, evenodd) = match &self.what {
            What::Rect | What::Picture { .. } => (if self.radius > 0.0 { kurbo::Shape::to_path(&own.to_rounded_rect(self.radius), 0.01) } else { kurbo::Shape::to_path(&own, 0.1) }, false),
            What::Ellipse => (kurbo::Shape::to_path(&kurbo::Ellipse::from_rect(own), self.w.max(self.h) / 5000.0 + 1e-4), false),
            What::Path { d, evenodd } => ((**d).clone(), *evenodd),
            What::Words { chars, look, align, line, .. } => (words(chars, *look, *align, line.unwrap_or(look.size * 1.21), self.w), false),
            What::Group { kids, .. } => {
                let mut all = (BezPath::new(), true);
                for k in kids.iter() {
                    let (p, e) = k.outline()?;
                    all.0 = if all.0.elements().is_empty() { outline::plain(&p, e)? } else { outline::combine((&all.0, true), (&p, e), outline::Join2::Unite)? };
                }
                all
            }
            What::Given { .. } => return Err("shapes that were handed in can be placed, not cut: ask for them as outlines".into()),
        };
        Ok((outline::moved(&p, self.m), evenodd))
    }

    /// The same look on another outline.
    pub fn wearing(&self, p: &BezPath, evenodd: bool) -> Shape {
        let own = Shape::path(p, evenodd);
        Shape { what: own.what, w: own.w, h: own.h, m: own.m, radius: 0.0, ..self.clone() }
    }

    /// Every outline in it, each in its look: words as letters, groups come apart.
    pub fn flat(&self, by: Affine, out: &mut Vec<Shape>) -> Result<(), String> {
        let here = self.clone().placed(by);
        match &self.what {
            What::Group { kids, .. } => {
                for k in kids.iter() {
                    k.flat(here.m, out)?;
                }
            }
            What::Given { .. } | What::Picture { .. } => out.push(here),
            _ => {
                let (p, e) = here.outline()?;
                out.push(here.wearing(&p, e));
            }
        }
        Ok(())
    }

    /// The shape and what it holds as a drawing's nodes, each named after `root` and its place in the walk.
    pub fn nodes(&self, root: &str, holder: &str, at: usize, next: &mut usize, out: &mut Vec<Value>) {
        let id = format!("{root}.{next}");
        *next += 1;
        let r = |v: f64| (v * 1000.0).round() / 1000.0;
        let r6 = |v: f64| (v * 1e6).round() / 1e6;
        let [a, b, c, d, e, f] = self.m.as_coeffs();
        let mut n = Map::new();
        let mut set = |k: &str, v: Value| {
            n.insert(k.into(), v);
        };
        set("id", json!(id));
        set("in", json!(holder));
        set("at", json!(at));
        set("x", json!(r(e)));
        set("y", json!(r(f)));
        set("w", json!(r(self.w)));
        set("h", json!(r(self.h)));
        if (a - 1.0).abs() > 1e-6 || b.abs() > 1e-6 || c.abs() > 1e-6 || (d - 1.0).abs() > 1e-6 {
            set("m", json!([r6(a), r6(b), r6(c), r6(d)]));
        }
        if let Some(name) = &self.name {
            set("name", json!(&**name));
        }
        if self.fade < 1.0 {
            set("opacity", json!(r(self.fade.max(0.0))));
        }
        for (k, v) in [("blend", &self.mix), ("job", &self.job), ("edits", &self.edits)] {
            if let Some(v) = v {
                set(k, json!(&**v));
            }
        }
        if self.mask {
            set("mask", json!(true));
        }
        if let Some(f) = &self.fill {
            set("fills", json!([f]));
        }
        if let Some(l) = &self.line {
            let mut s = json!({ "paints": [{ "kind": "solid", "color": &*l.color }], "w": r(l.w) });
            if l.round {
                s["cap"] = json!("round");
                s["join"] = json!("round");
            }
            if l.dash > 0.0 {
                s["dash"] = json!([r(l.dash), r(l.dash)]);
            }
            if l.inside {
                s["align"] = json!("inside");
            }
            set("stroke", s);
        }
        if self.radius > 0.0 {
            set("radius", json!(r(self.radius)));
        }
        match &self.what {
            What::Rect => set("type", json!("rect")),
            What::Ellipse => set("type", json!("ellipse")),
            What::Path { d, evenodd } => {
                set("type", json!("path"));
                set("d", json!(outline::write(d)));
                if *evenodd {
                    set("evenodd", json!(true));
                }
            }
            What::Words { chars, look, font, align, line, underline } => {
                set("type", json!("text"));
                let mut t = json!({ "chars": &**chars, "size": r(look.size), "weight": look.weight.round() });
                if look.italic {
                    t["italic"] = json!(true);
                }
                if *underline {
                    t["underline"] = json!(true);
                }
                if look.letter != 0.0 {
                    t["letter"] = json!(r(look.letter));
                }
                if let Some(f) = font {
                    t["font"] = json!(&**f);
                }
                if let Some(a) = align {
                    t["align"] = json!(a);
                }
                if let Some(l) = line {
                    t["line"] = json!(r(*l));
                }
                set("text", t);
            }
            What::Picture { src, fit } => {
                set("type", json!("image"));
                set("fills", json!([{ "kind": "image", "src": &**src, "fit": fit }]));
            }
            What::Group { kids, clip } => {
                set("type", json!(if *clip { "frame" } else { "group" }));
                if *clip {
                    set("clip", json!(true));
                }
                out.push(Value::Object(n));
                for (i, k) in kids.iter().enumerate() {
                    k.nodes(root, &id, i, next, out);
                }
                return;
            }
            What::Given { nodes } => {
                set("type", json!("group"));
                out.push(Value::Object(n));
                given(nodes, root, &id, next, out);
                return;
            }
        }
        out.push(Value::Object(n));
    }
}

/// Shapes handed in, with names of their own here: two copies of one logo are two sets of shapes.
fn given(nodes: &[Value], root: &str, holder: &str, next: &mut usize, out: &mut Vec<Value>) {
    let old: std::collections::HashMap<&str, String> = nodes
        .iter()
        .filter_map(|n| n["id"].as_str())
        .map(|id| {
            let new = format!("{root}.{next}");
            *next += 1;
            (id, new)
        })
        .collect();
    for n in nodes {
        let mut n = n.clone();
        let (Some(id), up) = (n["id"].as_str().and_then(|i| old.get(i)), n["in"].as_str().and_then(|i| old.get(i))) else { continue };
        let up = up.map_or(holder, String::as_str).to_owned();
        n["id"] = json!(id);
        n["in"] = json!(up);
        out.push(n);
    }
}

/// Lines of words as outlines, set as the editor sets them (apps/client/src/vector/text.ts layText).
pub fn words(chars: &str, look: Look, align: Option<&str>, line: f64, w: f64) -> BezPath {
    let mut out = BezPath::new();
    for (i, s) in chars.split('\n').enumerate() {
        let y = line * (i as f64 + 0.5) + look.size * 0.364;
        let over = w - letters::wide(s, look);
        let x = match align {
            Some("center") => over / 2.0,
            Some("right") => over,
            _ => 0.0,
        };
        out.extend((Affine::translate((x, y)) * letters::outlined(s, look).0).iter());
    }
    out
}
