//! Scripts that are wrong, and scripts that are swapped: the board is always drawn, and what went
//! wrong is kept with its place.

mod board;

use std::fs;

use board::{board, built_in, heard, runtime, scene};
use foundation_rune::script::{BUILT_IN, ScriptError};
use foundation_rune::view::Board;
use rune::Runtime;

fn drawn() -> Runtime<Board> {
    runtime(scene(board()), false, 1.0, |_| {})
}

/// The built-in scripts with one component replaced, taken by a board that is up.
fn swap(rt: &mut Runtime<Board>, file: &str, source: &str) -> Result<(), ScriptError> {
    let mut files = built_in();
    // a later file's function takes the place of an earlier one's
    files.insert(file.into(), source.into());
    let swapped = rt.state.ui.set_scripts(&files);
    rt.update(|_, tx| tx.instant());
    rt.frame(1.0 / 60.0);
    rt.frame(1.0);
    swapped
}

fn error(rt: &Runtime<Board>) -> ScriptError {
    rt.state.ui.status().error.expect("an error was kept")
}

/// The board as `view.rs` draws it, element for element.
fn same_as_native(rt: &Runtime<Board>) {
    let native = runtime(scene(board()), true, 1.0, |_| {});
    let (a, b) = (native.elements(), rt.elements());
    assert_eq!(a.len(), b.len());
    for (a, b) in a.iter().zip(&b) {
        assert_eq!(format!("{a:?}"), format!("{b:?}"));
    }
}

#[test]
fn the_build_carries_every_script_there_is() {
    let mut there: Vec<String> = fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/ui")).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
    there.sort();
    assert_eq!(there, BUILT_IN.map(|(name, _)| name));
}

#[test]
fn a_swap_draws_without_a_rebuild() {
    let mut rt = drawn();
    assert_eq!(rt.state.ui.status().generation, 0);
    let radius = |rt: &Runtime<Board>| rt.elements().iter().find(|e| e.key.as_deref() == Some("card-n1")).unwrap().radius;
    assert_eq!(radius(&rt), 5.0);
    let mut files = built_in();
    let kit = files["kit.rhai"].replace("const R_CARD = 5.0", "const R_CARD = 9");
    files.insert("kit.rhai".into(), kit);
    rt.state.ui.set_scripts(&files).unwrap();
    rt.update(|_, tx| tx.instant());
    rt.frame(1.0 / 60.0);
    assert_eq!(radius(&rt), 9.0, "the cards kept by the memos are built again");
    assert_eq!(rt.state.ui.status().generation, 1);
    assert_eq!(rt.state.ui.status().error, None);
}

#[test]
fn a_script_that_does_not_compile_leaves_the_last_good_one() {
    let mut rt = drawn();
    swap(&mut rt, "z.rhai", "fn drop_target(d, ui) { el().key(\"mine\") }").unwrap();
    let e = swap(&mut rt, "z.rhai", "fn helper() { 1 }\n\nfn card(c, ui) {\n    let = el();\n}\n").unwrap_err();
    assert_eq!((e.file.as_str(), e.line), ("z.rhai", 4), "{e}");
    let status = rt.state.ui.status();
    assert_eq!((status.generation, status.error), (1, Some(e)));
    same_as_native(&rt);
    // and a good one clears it
    swap(&mut rt, "z.rhai", "").unwrap();
    assert_eq!((rt.state.ui.status().generation, rt.state.ui.status().error), (2, None));
}

#[test]
fn what_a_file_sets_down_outside_its_functions_is_checked_as_it_is_taken() {
    let mut rt = drawn();
    let e = swap(&mut rt, "z.rhai", "const A = 1.0;\nconst B = face(1.0);\n").unwrap_err();
    assert_eq!((e.file.as_str(), e.line), ("z.rhai", 2), "{e}");
    let e = swap(&mut rt, "z.rhai", "loop { }").unwrap_err();
    assert_eq!(e.file, "z.rhai", "{e}");
    let e = swap(&mut rt, "z.rhai", "fn card(c) { el() }").unwrap_err();
    assert!(e.message.contains("card takes the item and `ui`"), "{e}");
}

#[test]
fn a_component_that_fails_is_drawn_by_the_native_view() {
    let mut rt = drawn();
    // it fails for one card, two functions down
    swap(&mut rt, "z.rhai", "fn badge(c) {\n    if c.id == \"n2\" { c.nothing } else { c.id }\n}\nfn card(c, ui) {\n    el().key(\"card-\" + badge(c)).size(c.w, c.h).label(\"mine\")\n}\n").unwrap();
    let e = error(&rt);
    assert_eq!((e.file.as_str(), e.line), ("z.rhai", 2), "{e}");
    assert!(e.message.contains("nothing"), "{e}");
    let label = |key: &str| rt.elements().iter().find(|e| e.key.as_deref() == Some(key)).unwrap().label.clone();
    assert_eq!(label("card-n1").as_deref(), Some("mine"));
    assert_eq!(label("card-n2"), None, "the active card, as `view.rs` draws it");
    assert!(rt.elements().iter().any(|e| e.path.contains("card-n2/bar")));
}

#[test]
fn a_component_that_returns_something_else_is_an_error() {
    let mut rt = drawn();
    for source in ["42", "()", "\"card\"", "[el()]", "ui.t.frost"] {
        swap(&mut rt, "z.rhai", &format!("fn card(c, ui) {{ {source} }} fn section(s, ui) {{ {source} }}")).unwrap();
        assert!(error(&rt).message.contains("must return an element"), "{source}: {}", error(&rt));
        same_as_native(&rt);
    }
}

#[test]
fn a_script_that_runs_away_is_stopped_and_the_board_drawn() {
    let mut rt = drawn();
    for (source, says) in [
        ("fn card(c, ui) { loop { } }", "operations"),
        ("fn card(c, ui) { card(c, ui) }", "overflow"),
        ("fn card(c, ui) { let s = \"xxxxxxxx\"; loop { s += s; } }", "too large"),
        ("fn card(c, ui) { let a = [1]; loop { a += a; } }", "too large"),
        ("fn card(c, ui) { let e = el(); loop { e = el().child(e); } }", "deep"),
        ("fn card(c, ui) { let e = el(); for i in 0..60 { e = el().child(e).child(e); } e }", "elements in one component"),
        ("fn card(c, ui) { let e = el(); loop { e = e.child(el()); } }", "elements in one component"),
    ] {
        swap(&mut rt, "z.rhai", source).unwrap();
        assert!(error(&rt).message.to_lowercase().contains(says), "{source}: {}", error(&rt));
        same_as_native(&rt);
    }
}

/// Each card is within the limit for one; together they aren't, and the view still ends.
#[test]
fn many_slow_components_share_one_limit() {
    let mut rt = runtime(board::notes(), false, 0.1, |_| {});
    swap(&mut rt, "z.rhai", "fn card(c, ui) { let x = 0; for i in 0..100_000 { x = i; } el() }").unwrap();
    assert!(error(&rt).message.contains("in one view"), "{}", error(&rt));
    assert!(rt.elements().iter().any(|e| e.path.contains("card-o299/bar")), "the rest are drawn by `view.rs`");
}

#[test]
fn only_what_the_bridge_defines_can_be_said() {
    let mut rt = drawn();
    for (act, says) in [
        ("emit(\"launch\", #{ id: c.id })", "launch"),
        ("emit(\"object\", #{ })", "id"),
        ("emit(\"object\", #{ id: c.id, more: 1 })", "more"),
        ("emit(\"object\", #{ id: 7 })", "string"),
        ("emit(\"object\", #{ id: c.id, t: \"link\" })", "`t`"),
        ("emit(\"create-section\", #{ c: -1, r: 0 })", "-1"),
        ("emit(\"resize\", #{ id: c.id, w: 0.0 / 0.0, h: 1.0 })", "`w`"),
        ("emit(\"menu\", #{ id: c.id })", "right-click"),
        ("|| 1", ""),
    ] {
        swap(&mut rt, "z.rhai", &format!("fn card(c, ui) {{\n    el().on_press({act})\n}}")).unwrap();
        let e = error(&rt);
        assert_eq!((e.file.as_str(), e.line), ("z.rhai", 2), "{act}: {e}");
        assert!(e.message.contains(says), "{act}: {e}");
        same_as_native(&rt);
    }
}

#[test]
fn a_script_has_no_colour_but_a_token_and_no_way_out() {
    let mut rt = drawn();
    for source in ["el().fill(\"#ff0000\")", "el().fill(0xff0000)", "el().fill(color(1.0))", "el().fill(ui.t.frost)", "eval(\"el()\")", "el().w(0.0 / 0.0)", "el().gesture(\"card\", \"nobody\")", "el().gesture(\"fling\", c.id)", "note_field()", "timestamp()"] {
        if swap(&mut rt, "z.rhai", &format!("fn card(c, ui) {{ {source} }}")).is_ok() {
            error(&rt);
        }
        same_as_native(&rt);
    }
}

#[test]
fn a_scripted_button_tells_the_client_what_the_native_one_does() {
    let press = |native: bool, key: &str| {
        let mut v = board();
        // one card, so none covers a section's own buttons
        v["cards"].as_array_mut().unwrap().truncate(1);
        let mut rt = runtime(scene(v), native, 1.0, |_| {});
        let (x, y) = rt.find(key).unwrap_or_else(|| panic!("no {key}"));
        heard(|| {
            rt.pointer_move(x, y);
            // the tools come up under the pointer, and can be pressed once they have
            rt.frame(1.0 / 60.0);
            rt.frame(1.0);
            rt.pointer_down(x, y);
            rt.frame(1.0 / 60.0);
            rt.pointer_up(x, y);
            rt.frame(1.0 / 60.0);
        })
    };
    for (key, says) in [
        ("sec-a/header/tools/tool-t3", r#"{"t":"section-tool","id":"a","tool":"t3"}"#),
        ("card-n1/bar/tool-remove", r#"{"t":"card-tool","id":"n1","tool":"remove"}"#),
        ("empty-1-1/add", r#"{"t":"create-section","c":1,"r":1}"#),
        ("sec-b/confirm/no", r#"{"t":"confirm","id":"b","yes":false}"#),
    ] {
        assert_eq!(press(false, key), [says], "{key}");
        assert_eq!(press(true, key), [says], "{key}, native");
    }
}
