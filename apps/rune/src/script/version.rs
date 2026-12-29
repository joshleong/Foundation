//! What a section or a card is drawn from, as one number: the version its `rune::memo` is kept by.
//!
//! Each record is taken apart by name with nothing left over, so a field added to the scene
//! doesn't build until it is counted here. Numbers are hashed by their bits.

use std::hash::{DefaultHasher, Hash, Hasher};

use crate::scene::{Card, Cell, Kind, Rgba, Scene, Section, Tokens, Tool};
use crate::view::Board;

fn bits(h: &mut impl Hasher, ns: &[f32]) {
    for n in ns {
        h.write_u32(n.to_bits());
    }
}

fn tools(h: &mut impl Hasher, tools: &[Tool]) {
    tools.len().hash(h);
    for Tool { id, icon, tone, gap } in tools {
        (id, icon, tone, gap).hash(h);
    }
}

/// What every item shares: the scripts, the tokens and the board's own flags.
pub fn look(scene: &Scene, generation: u32) -> u64 {
    let mut h = DefaultHasher::new();
    let Tokens { void, abyss, panel, raise, frost, mist, dim, pulse, moss, agent, bad, line, line_strong } = &scene.tokens;
    let tokens: [&Rgba; 13] = [void, abyss, panel, raise, frost, mist, dim, pulse, moss, agent, bad, line, line_strong];
    for t in tokens {
        bits(&mut h, t);
    }
    (generation, scene.read_only, scene.far).hash(&mut h);
    h.finish()
}

pub fn section(look: u64, s: &Section, b: &Board) -> u64 {
    let mut h = DefaultHasher::new();
    let Section { id, name, x, y, w, h: high, coords, count, active, tools: bar, movable, confirm, more } = s;
    (look, id, name, coords, count, active, movable, confirm, more).hash(&mut h);
    bits(&mut h, &[*x, *y, *w, *high]);
    tools(&mut h, bar);
    // the field draws its text, its caret and what's selected
    (b.renaming.as_ref() == Some(id)).then_some(&b.name_edit).hash(&mut h);
    h.finish()
}

pub fn card(look: u64, c: &Card, b: &Board) -> u64 {
    let mut h = DefaultHasher::new();
    let Card { id, kind, x, y, w, h: high, s, name, text, src, agent, active, section, chrome, tools: bar, resizable, cols, rows, cells } = c;
    let kind = match kind { Kind::Note => 0u8, Kind::Table => 1, Kind::Image => 2 };
    (look, id, kind, name, text, src, agent, active, section, chrome).hash(&mut h);
    (resizable, cols, rows, cells.len()).hash(&mut h);
    bits(&mut h, &[*x, *y, *w, *high, *s]);
    tools(&mut h, bar);
    for Cell { c, r, t, n, e } in cells {
        (c, r, t, n, e).hash(&mut h);
    }
    b.held.as_ref().filter(|held| &held.id == id).map(|held| (held.moved, held.dropped)).hash(&mut h);
    (b.editing.as_ref() == Some(id)).then_some(&b.edit).hash(&mut h);
    // which image is up; its pixels are a live handle and need no version
    b.images.get(src).map(|i| i.id()).hash(&mut h);
    h.finish()
}
