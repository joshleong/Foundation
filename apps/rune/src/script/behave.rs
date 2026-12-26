//! What a script may say an element does. A script can't run code on a press: it names one of the
//! things below, and Rust does it. An event is checked against `bridge::Event` as the element is
//! built, so a tag or a field the bridge doesn't have is a script's error, never a new event.

use rhai::serde::from_dynamic;
use rhai::{Dynamic, Engine, Map};
use rune::{PointerPress, Tx};
use serde::Deserialize;

use super::el::Node;
use super::{Fail, Stage, fail};
use crate::bridge::{self, Event};
use crate::view::{self, Board};

/// `bridge::Event`, owned, as a script writes it: the same tags and fields, kept in step by
/// `send`. A menu has no place here: where it was pressed is the host's to say.
#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "t", rename_all = "kebab-case", deny_unknown_fields)]
enum Said {
    Section { id: String },
    Object { id: String },
    Move { id: String, x: f32, y: f32 },
    Text { id: String, text: String },
    Edit { id: Option<String> },
    CreateSection { c: u32, r: u32 },
    SectionTool { id: String, tool: String },
    CardTool { id: String, tool: String },
    Confirm { id: String, yes: bool },
    Rename { id: String, name: String },
    SectionDrag { id: String, x: f32, y: f32, dx: f32, dy: f32, phase: String },
    Resize { id: String, w: f32, h: f32 },
    Link { url: String },
    Menu { id: Option<String> },
}

impl Said {
    fn send(&self, at: [f32; 2]) {
        bridge::emit(match self {
            Said::Section { id } => Event::Section { id },
            Said::Object { id } => Event::Object { id },
            Said::Move { id, x, y } => Event::Move { id, x: *x, y: *y },
            Said::Text { id, text } => Event::Text { id, text },
            Said::Edit { id } => Event::Edit { id: id.as_deref() },
            Said::CreateSection { c, r } => Event::CreateSection { c: *c, r: *r },
            Said::SectionTool { id, tool } => Event::SectionTool { id, tool },
            Said::CardTool { id, tool } => Event::CardTool { id, tool },
            Said::Confirm { id, yes } => Event::Confirm { id, yes: *yes },
            Said::Rename { id, name } => Event::Rename { id, name },
            Said::SectionDrag { id, x, y, dx, dy, phase } => Event::SectionDrag { id, x: *x, y: *y, dx: *dx, dy: *dy, phase },
            Said::Resize { id, w, h } => Event::Resize { id, w: *w, h: *h },
            Said::Link { url } => Event::Link { url },
            Said::Menu { id } => Event::Menu { id: id.as_deref(), x: at[0], y: at[1] },
        });
    }
}

/// An event to report, and whether an open field closes first (keeping what was typed).
#[derive(Clone, Debug)]
pub struct Act {
    says: Said,
    settles: bool,
}

impl Act {
    fn run(&self, b: &mut Board, at: [f32; 2]) {
        if self.settles {
            b.end_edit();
        }
        self.says.send(at);
    }
}

fn emit(tag: &str, mut fields: Map) -> Result<Act, Fail> {
    // JSON has no NaN: it would reach the client as null
    if let Some((name, _)) = fields.iter().find(|(_, v)| v.as_float().is_ok_and(|n| !n.is_finite())) {
        return Err(fail(format!("emit(\"{tag}\"): `{name}` isn't a number")));
    }
    if fields.insert("t".into(), tag.into()).is_some() {
        return Err(fail(format!("emit(\"{tag}\"): unknown field `t`")));
    }
    let says = from_dynamic(&Dynamic::from_map(fields)).map_err(|mut err| {
        let _ = err.take_position();
        fail(format!("emit(\"{tag}\"): {err}"))
    })?;
    Ok(Act { says, settles: false })
}

pub fn register(e: &mut Engine, stage: &Stage) {
    e.register_type_with_name::<Act>("Action");
    e.register_fn("emit", emit);
    e.register_fn("settle", |act: Act| Act { settles: true, ..act });
    e.register_fn("on_press", |n: Node, act: Act| -> Result<Node, Fail> {
        if matches!(act.says, Said::Menu { .. }) {
            return Err(fail("on_press: a menu opens where a right-click was: use on_secondary_press"));
        }
        Ok(n.edit(|el| el.on_press_tx(move |b: &mut Board, _: &mut Tx| act.run(b, [0.0, 0.0]))))
    });
    e.register_fn("on_secondary_press", |n: Node, act: Act| n.edit(|el| el.on_secondary_press(move |b: &mut Board, p: PointerPress, _: &mut Tx| act.run(b, [p.x, p.y]))));
    let stage = stage.clone();
    e.register_fn("gesture", move |n: Node, name: &str, id: &str| -> Result<Node, Fail> {
        let stage = stage.borrow();
        let scene = &stage.scene;
        let none = || fail(format!("gesture(\"{name}\"): the board has no `{id}`"));
        // it is nearly always the item being drawn, so that is looked at before the whole board
        let card = || scene.cards.get(stage.at).filter(|c| c.id == id).or_else(|| scene.cards.iter().find(|c| c.id == id)).ok_or_else(none);
        let section = || scene.sections.get(stage.at).filter(|s| s.id == id).or_else(|| scene.sections.iter().find(|s| s.id == id)).ok_or_else(none);
        Ok(match name {
            "card" => { let drag = view::card_drag(card()?, scene.read_only); n.edit(|el| el.on_drag(drag)) }
            "resize" => { let drag = view::resize_drag(card()?); n.edit(|el| el.on_drag(drag)) }
            "section-header" | "section-name" => { let drag = view::header_drag(id.to_owned(), name == "section-name", section()?.movable); n.edit(|el| el.on_drag(drag)) }
            _ => return Err(fail(format!("gesture: there is no `{name}` (card, section-header, section-name, resize)"))),
        })
    });
}
