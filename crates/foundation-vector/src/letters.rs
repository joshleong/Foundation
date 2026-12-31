//! Words: how wide they are, where they break, and their outlines. The faces are the app's own, handed over by the page
//! (or the tests) as TrueType files; words in a face that isn't here are measured in the app's, and said to be.

use std::cell::RefCell;

use kurbo::{Affine, BezPath, Point};
use ttf_parser::{gpos::PairAdjustment, gpos::PositioningSubtable, Face, GlyphId, OutlineBuilder, Tag};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Look {
    pub size: f64,
    pub weight: f64,
    pub italic: bool,
    /// between letters, in the drawing's units
    pub letter: f64,
}

struct Held {
    bytes: &'static [u8],
    italic: bool,
}

thread_local! {
    static FACES: RefCell<Vec<Held>> = const { RefCell::new(Vec::new()) };
}

/// A face to set words in. It is kept for as long as the engine is.
pub fn bring(bytes: Vec<u8>, italic: bool) -> Result<(), String> {
    let bytes: &'static [u8] = Box::leak(bytes.into_boxed_slice());
    Face::parse(bytes, 0).map_err(|e| format!("that font can't be read: {e}"))?;
    FACES.with(|f| f.borrow_mut().push(Held { bytes, italic }));
    Ok(())
}

struct Set {
    faces: Vec<Face<'static>>,
    look: Look,
}

impl Set {
    fn new(look: Look) -> Set {
        let faces = FACES.with(|f| {
            let held = f.borrow();
            let same: Vec<&Held> = held.iter().filter(|h| h.italic == look.italic).collect();
            let use_ = if same.is_empty() { held.iter().collect() } else { same };
            use_.into_iter()
                .filter_map(|h| {
                    let mut face = Face::parse(h.bytes, 0).ok()?;
                    face.set_variation(Tag::from_bytes(b"wght"), look.weight as f32);
                    Some(face)
                })
                .collect()
        });
        Set { faces, look }
    }

    /// the face that has a letter, and the letter in it
    fn glyph(&self, c: char) -> Option<(usize, GlyphId)> {
        self.faces.iter().enumerate().find_map(|(i, f)| f.glyph_index(c).map(|g| (i, g)))
    }

    /// Goes through the words letter by letter, saying where each stands; answers how far they went.
    fn walk(&self, s: &str, mut each: impl FnMut(&Face<'static>, GlyphId, f64, f64)) -> f64 {
        let mut x = 0.0;
        let mut last: Option<(usize, GlyphId)> = None;
        for c in s.chars() {
            let Some((i, g)) = self.glyph(c) else {
                // not in any face we have: about as wide as most letters
                x += self.look.size * 0.55 + self.look.letter;
                last = None;
                continue;
            };
            let face = &self.faces[i];
            let k = self.look.size / f64::from(face.units_per_em());
            if let Some((j, before)) = last.filter(|(j, _)| *j == i) {
                x += f64::from(kern(&self.faces[j], before, g)) * k;
            }
            each(face, g, x, k);
            x += f64::from(face.glyph_hor_advance(g).unwrap_or(0)) * k + self.look.letter;
            last = Some((i, g));
        }
        x
    }
}

/// How much closer two letters stand than their own widths say.
fn kern(face: &Face<'static>, a: GlyphId, b: GlyphId) -> i16 {
    let Some(gpos) = face.tables().gpos else { return 0 };
    for lookup in gpos.lookups {
        for sub in lookup.subtables.into_iter::<PositioningSubtable>() {
            let PositioningSubtable::Pair(pair) = sub else { continue };
            let Some(at) = pair.coverage().get(a) else { continue };
            let found = match pair {
                PairAdjustment::Format1 { sets, .. } => sets.get(at).and_then(|s| s.get(b)),
                PairAdjustment::Format2 { classes, matrix, .. } => matrix.get((classes.0.get(a), classes.1.get(b))),
            };
            if let Some((first, _)) = found {
                if first.x_advance != 0 {
                    return first.x_advance;
                }
            }
        }
    }
    0
}

pub fn wide(s: &str, look: Look) -> f64 {
    // the browser puts the space after every letter, the last too; where words end is before it
    let w = Set::new(look).walk(s, |_, _, _, _| {});
    if s.is_empty() {
        0.0
    } else {
        (w - look.letter).max(0.0)
    }
}

/// Words broken into lines no wider than `room`; a word wider than that is broken where it must be.
pub fn broken(s: &str, room: f64, look: Look) -> Vec<String> {
    let set = Set::new(look);
    let wide = |s: &str| set.walk(s, |_, _, _, _| {}) - look.letter;
    let mut out = Vec::new();
    for para in s.split('\n') {
        let mut line = String::new();
        for word in para.split_whitespace() {
            let next = if line.is_empty() { word.to_owned() } else { format!("{line} {word}") };
            if wide(&next) <= room {
                line = next;
                continue;
            }
            if !line.is_empty() {
                out.push(std::mem::take(&mut line));
            }
            let mut rest = word;
            while wide(rest) > room && rest.chars().count() > 1 {
                let mut cut = rest.char_indices().nth(1).map_or(rest.len(), |(i, _)| i);
                for (i, _) in rest.char_indices().skip(2) {
                    if wide(&rest[..i]) > room {
                        break;
                    }
                    cut = i;
                }
                out.push(rest[..cut].to_owned());
                rest = &rest[cut..];
            }
            line = rest.to_owned();
        }
        out.push(line);
    }
    out
}

/// How tall a capital is at this size.
pub fn capital(look: Look) -> f64 {
    let set = Set::new(look);
    set.faces.first().and_then(|f| f.capital_height().map(|h| f64::from(h) / f64::from(f.units_per_em()))).unwrap_or(0.7) * look.size
}

struct Pen(BezPath);
impl OutlineBuilder for Pen {
    fn move_to(&mut self, x: f32, y: f32) {
        self.0.move_to(Point::new(x.into(), y.into()));
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.0.line_to(Point::new(x.into(), y.into()));
    }
    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        self.0.quad_to(Point::new(x1.into(), y1.into()), Point::new(x.into(), y.into()));
    }
    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        self.0.curve_to(Point::new(x1.into(), y1.into()), Point::new(x2.into(), y2.into()), Point::new(x.into(), y.into()));
    }
    fn close(&mut self) {
        self.0.close_path();
    }
}

/// One line of words as outlines, its baseline starting at 0,0; and how many letters no face here has.
pub fn outlined(s: &str, look: Look) -> (BezPath, usize) {
    let set = Set::new(look);
    let missing = s.chars().filter(|c| !c.is_whitespace() && set.glyph(*c).is_none()).count();
    let mut out = BezPath::new();
    set.walk(s, |face, g, x, k| {
        let mut pen = Pen(BezPath::new());
        face.outline_glyph(g, &mut pen);
        out.extend((Affine::translate((x, 0.0)) * Affine::scale_non_uniform(k, -k) * pen.0).iter());
    });
    (out, missing)
}

#[cfg(test)]
pub fn app_faces() {
    FACES.with(|f| {
        if f.borrow().is_empty() {
            for (name, italic) in [("Latin", false), ("LatinExt", false), ("Latin-Italic", true), ("LatinExt-Italic", true)] {
                f.borrow_mut().push(Held { bytes: Box::leak(std::fs::read(format!("../../apps/rune/fonts/HankenGrotesk-{name}.ttf")).unwrap().into_boxed_slice()), italic });
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    const PLAIN: Look = Look { size: 100.0, weight: 400.0, italic: false, letter: 0.0 };

    #[test]
    fn heavier_wider_and_kerned() {
        app_faces();
        assert!(wide("Northvane", Look { weight: 800.0, ..PLAIN }) > wide("Northvane", PLAIN));
        assert!(wide("AV", PLAIN) < wide("A", PLAIN) + wide("V", PLAIN), "A and V stand closer");
        assert!((wide("ab", Look { letter: 10.0, ..PLAIN }) - wide("ab", PLAIN) - 10.0).abs() < 1e-6, "one space between two letters");
        assert!(wide("Ł", PLAIN) > 0.0);
    }

    #[test]
    fn lines_break_at_words_and_in_them_when_they_must() {
        app_faces();
        let lines = broken("one two three\nfour", 260.0, PLAIN);
        assert!(lines.iter().all(|l| wide(l, PLAIN) <= 260.0), "{lines:?}");
        assert_eq!(lines.join(" "), "one two three four");
        assert!(broken("incomprehensibility", 200.0, PLAIN).len() > 2);
    }

    #[test]
    fn letters_have_outlines() {
        app_faces();
        let (p, missing) = outlined("Ao 米", PLAIN);
        assert_eq!(missing, 1);
        let b = crate::outline::bounds(&p).unwrap();
        assert!(b.y0 < -60.0 && b.y1 < 5.0 && b.width() > 80.0, "{b:?}");
    }
}
