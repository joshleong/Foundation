//! The scripted board and the native one are the same board (docs/rune-script.md, *The oracle*).
//!
//! Each state is drawn twice, by `ui/*.rhai` and by `view.rs` alone, and compared four ways, all
//! exactly: `Runtime::elements()` with every field it has, each element's shadows, the
//! accessibility tree, and the instances the renderer is handed (what is actually drawn: fills,
//! borders, clips, glyphs, icons, in paint order). What an element does isn't in any of those, so
//! the last test presses, right-clicks and drags every one and compares what the client hears.

mod board;

use std::sync::Arc;

use board::{board, heard, runtime, scene};
use foundation_rune::script::COMPONENTS;
use foundation_rune::view::{Board, Held, SectionHeld};
use rune::{ImageCache, Runtime};
use serde_json::{Value, json};

/// How far apart two drawings are: the first difference, or nothing.
fn compare(what: &str, native: &Runtime<Board>, script: &Runtime<Board>) {
    let (a, b) = (native.elements(), script.elements());
    for (a, b) in a.iter().zip(&b) {
        assert_eq!(format!("{a:?}"), format!("{b:?}"), "{what}: an element differs");
        assert_eq!(native.presented_pose(&a.path), script.presented_pose(&b.path), "{what}: {}'s shadows or scale differ", a.path);
    }
    assert_eq!(a.len(), b.len(), "{what}: more elements in one than the other");
    assert_eq!(native.accessibility_json(), script.accessibility_json(), "{what}: the accessibility tree differs");
    assert_eq!(native.instances.len(), script.instances.len(), "{what}: more is drawn in one than the other");
    for (i, (a, b)) in native.instances.iter().zip(&script.instances).enumerate() {
        assert_eq!(format!("{a:?}"), format!("{b:?}"), "{what}: instance {i} differs");
    }
}

/// Nothing fell back: the script side was the scripts'.
fn scripted(what: &str, rt: &Runtime<Board>) {
    let status = rt.state.ui.status();
    assert_eq!(status.error, None, "{what}");
    assert_eq!(status.components, COMPONENTS, "{what}");
}

/// Its image is there. Once: a board has one cache, which hands back the same image for as long as it's drawn.
fn landed(b: &mut Board) {
    b.images.entry("/files/landed.png".into()).or_insert_with(|| ImageCache::new(Arc::new(|| {})).rgba(2, 2, [200u8, 120, 40, 255].repeat(4)));
}

type State = (&'static str, fn(&mut Value), fn(&mut Board));

/// Every state the board can put a part in, one at a time.
const STATES: [State; 13] = [
    ("at rest", |_| {}, |_| {}),
    ("a viewer", |v| { v["readOnly"] = json!(true); }, |_| {}),
    ("far out", |v| { v["far"] = json!(true); }, |_| {}),
    ("an image landed", |_| {}, landed),
    ("a card pressed", |_| {}, |b| b.held = Some(Held { id: "n1".into(), dx: 0.0, dy: 0.0, moved: false, dropped: false })),
    ("a card carried", |_| {}, |b| { b.held = Some(Held { id: "n1".into(), dx: 40.0, dy: 25.0, moved: true, dropped: false }); b.hand.set([40.0, 25.0]); }),
    ("a card let go", |_| {}, |b| { b.held = Some(Held { id: "i1".into(), dx: 40.0, dy: 25.0, moved: true, dropped: true }); b.hand.set([40.0, 25.0]); }),
    ("a note being written", |_| {}, |b| b.begin_edit("n1")),
    ("a section renamed", |_| {}, |b| b.begin_rename("a")),
    ("a section carried", |_| {}, |b| b.section_held = Some(SectionHeld { id: "a".into(), dx: 33.0, dy: 21.0, moved: true, dropped: false })),
    ("a section over a cell", |v| { v["drop"] = json!({ "x": 0, "y": 400, "w": 640, "h": 380, "label": "Move here" }); }, |_| {}),
    ("a section over an edge", |v| { v["drop"] = json!({ "x": -40, "y": 0, "w": 30, "h": 780 }); }, |_| {}),
    ("paper", |v| { v["paper"] = json!(true); }, |_| {}),
];

fn both(name: &str, change: fn(&mut Value), ready: fn(&mut Board), zoom: f32) -> (Runtime<Board>, Runtime<Board>) {
    let mut v = board();
    change(&mut v);
    let (native, script) = (runtime(scene(v.clone()), true, zoom, ready), runtime(scene(v), false, zoom, ready));
    scripted(name, &script);
    (native, script)
}

#[test]
fn every_state_draws_the_same() {
    for (name, change, ready) in STATES {
        let (native, script) = both(name, change, ready, 1.0);
        compare(name, &native, &script);
    }
}

#[test]
fn what_the_pointer_calls_up_is_the_same() {
    let (mut native, mut script) = both("hover", |_| {}, landed, 1.0);
    let spots: Vec<(f32, f32)> = native.elements().iter().filter(|e| e.visible[2] > 0.0 && e.visible[3] > 0.0)
        .map(|e| (e.visible[0] + e.visible[2] / 2.0, e.visible[1] + e.visible[3] / 2.0)).collect();
    assert!(spots.len() > 100, "the fixture fills the window ({} spots)", spots.len());
    for (x, y) in spots {
        for rt in [&mut native, &mut script] {
            rt.pointer_move(x, y);
            rt.frame(1.0 / 60.0);
            rt.frame(1.0);
        }
        assert_eq!(native.cursor(), script.cursor(), "the cursor at {x}, {y}");
        compare(&format!("the pointer at {x}, {y}"), &native, &script);
    }
}

/// The same scene handed over again, or another, after the scripts' memos are warm.
#[test]
fn a_change_draws_the_same_through_the_memos() {
    let (mut native, mut script) = both("changes", |_| {}, landed, 1.0);
    for (name, change, ready) in STATES {
        for (path, value) in [("/cards/0/w", json!(300)), ("/cards/0/tools/0/tone", json!("danger")), ("/cards/3/cells/0/t", json!("Nuts")), ("/sections/0/more", json!(9)), ("/tokens/raise", json!([0.9, 0.9, 0.88, 1]))] {
            let mut v = board();
            change(&mut v);
            *v.pointer_mut(path).expect("in the fixture") = value;
            for rt in [&mut native, &mut script] {
                rt.update(|b, tx| {
                    b.end_edit();
                    (b.held, b.section_held) = (None, None);
                    b.hand.set([0.0, 0.0]);
                    b.set_scene(scene(v.clone()));
                    ready(b);
                    tx.instant();
                });
                rt.frame(1.0 / 60.0);
                rt.frame(1.0);
            }
            compare(&format!("{name}, {path} changed"), &native, &script);
        }
    }
    scripted("changes", &script);
}

/// Press, right-click and drag the middle of every element, each on a board at rest.
fn handle_everything(rt: &mut Runtime<Board>, v: &Value) -> Vec<String> {
    let spots: Vec<(f32, f32)> = rt.elements().iter().filter(|e| e.visible[2] > 0.0 && e.visible[3] > 0.0)
        .map(|e| (e.visible[0] + e.visible[2] / 2.0, e.visible[1] + e.visible[3] / 2.0)).collect();
    heard(|| {
        for (x, y) in spots {
            for how in 0..3 {
                rt.update(|b, tx| {
                    b.end_edit();
                    (b.held, b.section_held, b.resizing) = (None, None, None);
                    b.hand.set([0.0, 0.0]);
                    b.set_scene(scene(v.clone()));
                    tx.instant();
                });
                rt.pointer_move(x, y);
                rt.frame(1.0);
                if how == 0 {
                    rt.secondary_down(x, y);
                    rt.secondary_up(x, y);
                } else {
                    rt.pointer_down(x, y);
                    rt.frame(1.0 / 60.0);
                    let far = if how == 1 { 0.0 } else { 15.0 };
                    for step in 1..=2 {
                        rt.pointer_move(x + far * step as f32, y + far * step as f32);
                        rt.frame(1.0 / 60.0);
                    }
                    rt.pointer_up(x + far * 2.0, y + far * 2.0);
                }
                rt.frame(1.0 / 60.0);
            }
        }
    })
}

#[test]
fn everything_answers_a_hand_the_same() {
    for read_only in [false, true] {
        let mut v = board();
        v["readOnly"] = json!(read_only);
        let mut native = runtime(scene(v.clone()), true, 1.0, |_| {});
        let mut script = runtime(scene(v.clone()), false, 1.0, |_| {});
        let (a, b) = (handle_everything(&mut native, &v), handle_everything(&mut script, &v));
        scripted("handled", &script);
        assert_eq!(a, b);
        if !read_only {
            // and it did reach every kind of thing a script names
            for tag in ["section", "object", "move", "edit", "create-section", "section-tool", "card-tool", "confirm", "rename", "section-drag", "resize", "menu"] {
                assert!(a.iter().any(|e| e.starts_with(&format!("{{\"t\":\"{tag}\""))), "nothing sent `{tag}`");
            }
        }
    }
}
