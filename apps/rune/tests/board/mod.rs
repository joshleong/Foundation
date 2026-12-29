//! What the script tests share: a board to draw, a runtime to draw it in, and what it told the client.
#![allow(dead_code)]

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::rc::Rc;

use foundation_rune::bridge;
use foundation_rune::scene::Scene;
use foundation_rune::script::BUILT_IN;
use foundation_rune::view::{Board, view};
use rune::{Cx, El, Env, Live, Runtime};
use serde_json::{Value, json};

pub const WINDOW: (f32, f32) = (1440.0, 900.0);

/// The scripts the build carries, to change one of and hand back.
pub fn built_in() -> BTreeMap<String, String> {
    BUILT_IN.iter().map(|(name, source)| (name.to_string(), source.to_string())).collect()
}

/// `scene` in a runtime, drawn once. `ready` puts the board in a state first.
pub fn runtime(scene: Scene, native_only: bool, zoom: f32, ready: impl FnOnce(&mut Board)) -> Runtime<Board> {
    runtime_of(view, scene, native_only, zoom, ready)
}

/// `runtime`, with the view wrapped in something else.
pub fn runtime_of(view: fn(&Board, &mut Cx<Board>) -> El, scene: Scene, native_only: bool, zoom: f32, ready: impl FnOnce(&mut Board)) -> Runtime<Board> {
    let mut b = Board::new(Live::new([60.0, 60.0]), Live::new(zoom), Live::new([0.0, 0.0]));
    b.native_only = native_only;
    b.set_scene(scene);
    ready(&mut b);
    let mut rt = Runtime::new(b, view, WINDOW, Env::new(true, 1.0));
    rt.frame(0.0);
    rt.frame(1.0);
    rt
}

/// Everything the bridge hears while `f` runs.
pub fn heard(f: impl FnOnce()) -> Vec<String> {
    let log = Rc::new(RefCell::new(Vec::new()));
    let sink = log.clone();
    bridge::set_sink(Some(Box::new(move |json| sink.borrow_mut().push(json.to_owned()))));
    f();
    bridge::set_sink(None);
    log.take()
}

fn tokens() -> Value {
    json!({
        "void": [0.059, 0.059, 0.063, 1], "abyss": [0.075, 0.075, 0.08, 1], "panel": [0.12, 0.12, 0.13, 1], "raise": [0.1, 0.1, 0.11, 1],
        "frost": [0.93, 0.92, 0.9, 1], "mist": [0.7, 0.69, 0.67, 1], "dim": [0.5, 0.49, 0.48, 1], "pulse": [0.9, 0.45, 0.2, 1], "moss": [0.45, 0.7, 0.5, 1],
        "agent": [0.6, 0.5, 0.95, 1], "bad": [0.9, 0.3, 0.3, 1], "line": [1, 1, 1, 0.1], "lineStrong": [1, 1, 1, 0.2],
    })
}

/// Every icon the client may name, and one it doesn't.
const ICONS: [&str; 17] = ["app", "table", "map", "note", "upload", "split-h", "split-v", "open", "frame", "up", "ask", "remove", "unhost", "fill", "dock", "float", "none-such"];

const NOTE: &str = "# Plan\n\nA line with **strong** words, `code` and [a link](https://evil.example/x), long enough to wrap onto a second line of the card, and then some more of it.\n\n## Next\n\n- one thing\n- another thing\n\n> quoted\n\n```\ncode\n```\n\n---\n\nThe end\n";

/// A board with every part a script draws, in every form it takes that the scene decides.
pub fn board() -> Value {
    let tools: Vec<Value> = ICONS.iter().enumerate()
        .map(|(i, icon)| json!({ "id": format!("t{i}"), "icon": icon, "tone": (["", "agent", "danger"][i % 3]), "gap": i % 4 == 0 })).collect();
    let few = json!([{ "id": "ask", "icon": "ask", "tone": "agent" }, { "id": "frame", "icon": "frame" }, { "id": "remove", "icon": "remove", "tone": "danger" }]);
    json!({
        "version": 6, "view": { "left": 20, "top": 48, "right": 30 }, "tokens": tokens(),
        "grid": {
            "w": 1300, "h": 780,
            "cols": [{ "at": 0, "len": 640, "label": "A" }, { "at": 660, "len": 640, "label": "B" }],
            "rows": [{ "at": 0, "len": 380, "label": "1" }, { "at": 400, "len": 380, "label": "2" }],
            "lines": [{ "x": 650, "y": 0, "len": 780, "vertical": true }, { "x": 0, "y": 390, "len": 1300, "vertical": false }],
        },
        "sections": [
            { "id": "a", "name": "Workshop", "x": 0, "y": 0, "w": 640, "h": 380, "coords": "A1", "count": "3", "active": true, "movable": true, "tools": tools, "more": 4 },
            { "id": "b", "name": "A name long enough that it has to be cut short somewhere", "x": 660, "y": 0, "w": 640, "h": 380, "coords": "B1", "movable": false, "confirm": "Remove this section?" },
        ],
        "empties": [{ "c": 0, "r": 1, "x": 0, "y": 400, "w": 640, "h": 380, "label": "A2" }, { "c": 1, "r": 1, "x": 660, "y": 400, "w": 640, "h": 380, "label": "B2" }],
        "cards": [
            { "id": "n1", "kind": "note", "x": 20, "y": 60, "w": 280, "h": 260, "s": 1, "section": "a", "name": "Plan", "text": NOTE, "chrome": "bar", "tools": few, "resizable": true },
            { "id": "n2", "kind": "note", "x": 320, "y": 60, "w": 300, "h": 260, "s": 0.9, "section": "a", "name": "By an agent", "text": "Short", "agent": "Sage", "active": true, "chrome": "bar", "tools": few, "resizable": true },
            { "id": "n3", "kind": "note", "x": 600, "y": 340, "w": 100, "h": 40, "s": 0.5, "section": "a", "name": "", "text": "" },
            { "id": "t1", "kind": "table", "x": 680, "y": 60, "w": 500, "h": 240, "s": 0.6, "section": "b", "name": "Costs", "cols": 28, "rows": 4,
              "cells": [{ "c": 0, "r": 0, "t": "Bolts" }, { "c": 1, "r": 0, "t": "12.50", "n": true }, { "c": 2, "r": 1, "t": "#REF!", "e": true }, { "c": 27, "r": 3, "t": "far" }] },
            { "id": "i1", "kind": "image", "x": 1000, "y": 60, "w": 120, "h": 90, "s": 1, "section": "b", "name": "Pending", "src": "/files/pending.png", "chrome": "icons", "tools": few, "resizable": true },
            { "id": "i2", "kind": "image", "x": 1140, "y": 60, "w": 120, "h": 150, "s": 1, "section": "b", "name": "Landed", "src": "/files/landed.png", "agent": "Rho", "chrome": "icons", "tools": few },
        ],
    })
}

pub fn scene(v: Value) -> Scene {
    serde_json::from_value(v).expect("scene")
}

/// The 300 notes of `tests/frames.rs`.
pub fn notes() -> Scene {
    let text = "## Note\n\nA line with **strong** words, *emphasis* and `code`, long enough to wrap onto a second line of the card.\n\n- one thing\n- another thing\n- a third\n";
    let cards: Vec<Value> = (0..300).map(|i| json!({
        "id": format!("o{i}"), "kind": "note", "x": 120 + (i % 25) * 610, "y": 120 + (i / 25) * 420, "w": 540, "h": 360, "s": 1.0,
        "section": "plane", "name": format!("note {i}"), "text": text, "chrome": "bar", "resizable": true,
        "tools": [{ "id": "ask", "icon": "ask", "tone": "agent" }, { "id": "frame", "icon": "frame" }, { "id": "remove", "icon": "remove", "tone": "danger" }],
    })).collect();
    scene(json!({
        "version": 6, "view": { "left": 0, "top": 48, "right": 0 }, "tokens": tokens(), "grid": { "w": 15500, "h": 5200 },
        "sections": [{ "id": "plane", "name": "Plane", "x": 0, "y": 0, "w": 15500, "h": 5200, "coords": "A1", "movable": true,
            "tools": [{ "id": "note", "icon": "note" }, { "id": "table", "icon": "table" }] }],
        "cards": cards,
    }))
}
