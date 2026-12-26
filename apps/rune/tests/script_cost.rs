//! What the scripts cost: one full view of the 300-note board of `tests/frames.rs`, native and
//! scripted, and one after a single note changed. `cargo test --release --test script_cost -- --nocapture`
//! prints numbers worth reading; a debug build's are many times higher.

mod board;

use std::cell::Cell;
use std::time::{Duration, Instant};

use board::{built_in, notes, runtime_of};
use foundation_rune::view::{Board, view};
use rune::{Cx, El, Runtime};

thread_local! {
    static VIEW: Cell<Duration> = const { Cell::new(Duration::ZERO) };
}

fn timed(b: &Board, cx: &mut Cx<Board>) -> El {
    let from = Instant::now();
    let el = view(b, cx);
    VIEW.set(from.elapsed());
    el
}

/// The middle of `n` timings after `change`: the view alone, and the whole commit (Rune's own layout and paint after it).
fn median(rt: &mut Runtime<Board>, n: usize, mut change: impl FnMut(&mut Board, usize)) -> [Duration; 2] {
    let took: Vec<[Duration; 2]> = (0..n).map(|i| {
        rt.update(|b, tx| { change(b, i); tx.instant(); });
        let from = Instant::now();
        rt.frame(1.0 / 60.0);
        [VIEW.get(), from.elapsed()]
    }).collect();
    [0, 1].map(|which| {
        let mut each: Vec<Duration> = took.iter().map(|t| t[which]).collect();
        each.sort();
        each[n / 2]
    })
}

#[test]
fn a_full_view_of_300_notes() {
    let mut native = runtime_of(timed, notes(), true, 0.1, |_| {});
    let mut script = runtime_of(timed, notes(), false, 0.1, |_| {});
    let recolour = |b: &mut Board, i: usize| {
        // every item's version holds the tokens, so this builds all of them
        let mut scene = (*b.scene).clone();
        scene.tokens.dim[0] = 0.4 + i as f32 * 0.001;
        b.set_scene(scene);
    };
    let one = |b: &mut Board, i: usize| {
        let mut scene = (*b.scene).clone();
        scene.cards[7].name = format!("renamed {i}");
        b.set_scene(scene);
    };
    let nothing = |_: &mut Board, _: usize| {};
    let n = 9;
    let full = (median(&mut native, n, recolour), median(&mut script, n, recolour));
    let single = (median(&mut native, n, one), median(&mut script, n, one));
    let idle = (median(&mut native, n, nothing), median(&mut script, n, nothing));
    let files = built_in();
    let from = Instant::now();
    script.state.ui.set_scripts(&files).unwrap();
    let swap = from.elapsed();
    assert_eq!(script.state.ui.status().error, None);
    for (what, [native, script]) in [("all 300 rebuilt", [full.0, full.1]), ("one note changed", [single.0, single.1]), ("nothing changed", [idle.0, idle.1])] {
        eprintln!("{what}: the view: native {:?}, scripted {:?}; the whole commit: native {:?}, scripted {:?}", native[0], script[0], native[1], script[1]);
    }
    eprintln!("compiling the scripts for a swap: {swap:?}");
    assert!(full.1[0] < full.0[0] * 100 + Duration::from_secs(2), "a scripted view is out of all proportion: {full:?}");
}
