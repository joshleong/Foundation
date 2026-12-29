# Rune's look, in script (hot reload without a Rust build)

Status: first slice, 2026-12-26. Josh: "a certain level of the UI layer should be re-written in
Rhai script and Rune, to be able to hot reload changes without triggering a full rust rebuild."

## The problem

The Rune renderer (`apps/rune`, Rust built to wasm) takes about twenty seconds to rebuild after an
edit, and the page then reloads: the board, the camera and whatever was in hand are lost. Most
edits to it are to how something looks (a radius, a gap, an ink, which child comes first), not to
what the engine does.

## The decision

The look moves to [Rhai](https://rhai.rs) scripts that build Rune's own elements. Everything else
stays Rust.

```
apps/rune/ui/*.rhai      the look: one function per component, returning an element      (hot)
apps/rune/src/script/    the host: engine and limits, the element vocabulary, scene handles,
                         behaviours, swap and last-good                                   (Rust)
apps/rune/src/view.rs    the native components: the fallback, the oracle, and the widgets
                         and gestures a script places                                     (Rust)
apps/client/src/rune/scripts.ts   dev only: a saved .rhai file reaches the running wasm   (TS)
```

Saved file → Vite's HMR → `setScripts` → compiled → the view runs again → Rune eases or lands the
difference. No Rust build, no page reload, and Rune's own state (hover, focus, springs, the card
in hand) carries on, because the elements keep their keys.

### Why Rhai, and why not the others

- **Rhai** is pure Rust. `cargo build --target wasm32-unknown-unknown` goes on working with no new
  toolchain, so `npm run rune:build` and the release a push to main makes are as they were. It is
  sandboxed by construction (no files, no network, nothing but what the host registers) and has
  operation and size limits.
- **Luau (`rune-luau`, Rune's own crate)** does this already and its VM is several times faster,
  with direct element builders, memo and a watchdog. On `wasm32-unknown-unknown` its C++ needs WASI
  SDK 33 and a pinned `mlua` revision, in every build that makes a release. It is the path to move
  to if Rhai's speed becomes the limit: the seam below (components as functions, behaviours as
  data) is the same in either language.
- **Hot-patching Rust (`rune/hot`, subsecond)** is native only: not wasm, which is all we ship.
- **"Rune" the scripting language (rune-rs)** is a different thing from Rune the renderer; one
  script engine is enough.

Rune's own research (`research/07-hot-reload.md` in its repository) lands on the same boundary:
the native host owns layout, text, rasterising, springs, gestures and state; the interpreter
computes view descriptions when something changed; a failed generation leaves the last one active.

## The seam

**A script decides what is drawn. It never decides what happened.**

| | Script (`ui/*.rhai`) | Rust |
|---|---|---|
| Structure, sizes, gaps, radii, inks, type, icons' strokes | yes | fallback |
| Which element answers a press, and with which behaviour | yes (names it) | performs it |
| Drag state machines, live values, `Tx` (lands/eases) | no | yes |
| Text fields, markdown, images, the paper's shader | places them | owns them |
| The scene, the camera, the bridge, the store | reads the scene | yes |

### Components

A script may define any of these; one it doesn't define is drawn by `view.rs`.

```rhai
fn grid_chrome(g, ui)     // the frame, the track lines, the labels
fn empty_cell(e, ui)
fn drop_target(d, ui)
fn section(s, ui)
fn card(c, ui)            // may call note(c, ui), table(c, ui), ... of its own
```

`ui` is the context: `ui.t` (the tokens), `ui.read_only`, `ui.far`. The item (`s`, `c`, …) is a
handle onto the scene's own record, with getters for its fields and for what the board knows about
it right now (`c.carried`, `c.editing`, `c.picture`, `s.renaming`). Handles are reference-counted:
the scene is not copied or serialised for a view.

Where a section or a card is, is not a script's to say: the host places each one after it is built
(the store's place, plus the hand's travel), outside what is memoised, so carrying a section builds
none of its cards again. Their root keys are the host's too (`sec-<id>`, `card-<id>`).

### The vocabulary

Rune's builder, by Rune's names, so `view.rs` ports line for line and Rune's docs apply:

```rhai
fn empty_cell(e, ui) {
    let t = ui.t;
    let cell = col().key(`empty-${e.c}-${e.r}`).absolute(e.x, e.y).size(e.w, e.h).center().gap(10.0)
        .radius(R_PANE).border(2.0, tint(t.frost, 14.0)).border_dash(7.0, 5.0).hover_group()
        .child(text(e.label).font(TRACK).color(tint(t.frost, 18.0)));
    if !ui.read_only {
        cell = cell.child(el().key("add").px(16.0).py(7.0).radius(R_PILL).fill(color(t.raise))
            .child(text("+ Section").font(ADD).color(color(t.mist)))
            .on_press(emit("create-section", #{ c: e.c, r: e.r })));
    }
    cell
}
```

- Elements: `el()`, `row()`, `col()`, `text(s)`, `canvas(shape)`, and the builder's methods.
- Ink: `color(token)`, `tint(token, pct)`, `mix(a, b, part)`. Tokens only: there is no way to
  write a colour by number in a script (DESIGN.md: tokens only). `void` is a word Rhai keeps, so
  that token is `t["void"]`.
- Type: `face(size, weight)`, `mono(size, weight)`, then `.tracking()`, `.lh()`, `.features()`.
- Shapes: `shape().stroke(points, width, ink).fill(points, ink).view_box(w, h)`.
- Widgets Rust owns and a script places: `markdown(c)`, `note_field()`, `rename_field()`,
  `image(c)`.

### Behaviours are data

A script cannot run code on a press. It names what the element does, and Rust does it:

```rhai
.on_press(emit("section-tool", #{ id: s.id, tool: tool.id }))   // a bridge event
.on_press(settle(emit("section", #{ id: s.id })))               // close any open field first
.on_secondary_press(settle(emit("menu", #{ id: s.id })))        // the host adds where
.gesture("card", c.id)                                          // press, lift, carry, let go
.gesture("section-header", s.id)   .gesture("section-name", s.id)   .gesture("resize", c.id)
```

An `emit` is checked against `bridge::Event` when the element is built: a tag or a field the
bridge doesn't have is a script error, not a new event. So the rule the renderer was built on
holds with scripts in it: Rune says what the person did, and the store is the one writer.

### Failure

- **It doesn't compile:** the last good scripts keep drawing; the error (file, line, message) is
  kept and reported.
- **It fails while drawing:** that component is drawn by `view.rs` for that item, and the error is
  kept. The board never goes blank for a script.
- **It runs away:** the engine's limits stop it (a million operations a component and two million
  a view, 16 calls deep, and sizes for strings, arrays, maps and elements). That component is then
  drawn by `view.rs` until the next swap, so it isn't run to the limit every frame.

### Where scripts come from

- **Every build** carries `ui/*.rhai` inside the wasm (`include_str!`). A release reads nothing
  else: there is no export through which a shipped app can be handed a script.
- **A `hot` build** (`npm run rune:build -- --dev`, or `-- --hot` for the release profile) also
  exports `setScripts(json)` and `scriptStatus()`. Only the dev server's client calls them
  (`import.meta.env.DEV`), with the files Vite watches.

```
setScripts('{"board.rhai":"…","kit.rhai":"…"}') -> ""  |  '{"file":"board.rhai","line":12,"message":"…"}'
scriptStatus() -> '{"generation":3,"components":["card","empty_cell",…],"error":null}'
```

Files share one namespace and are merged in name order: a file's top-level `const`s are worked out
once, in that order, and every function can read them (one that is built from another file's must
sort after it). The built-in set is generation 0; every successful swap adds one, and the
generation is part of every memo's version. A new file is also named in `BUILT_IN`
(`src/script/mod.rs`); a test holds the list to the folder.

## The oracle

`view.rs` stays, whole. For a fixture board the scripted view and the native view must produce the
same elements (`Runtime::elements()`): `apps/rune/tests/script_parity.rs`. A script that drifts
from the web renderer's values fails there, the way the two engines are held to one geometry.
`view.rs` loses a component only when Josh says the script is the source.

## Cost

Rhai walks a tree; it is tens of times slower than the compiled view. What bounds it:

- The camera, the card in hand and the paper are live values: a pan, a zoom or a carry runs no
  view, scripted or not (`tests/frames.rs`).
- `rune::memo` per section and per card, versioned by the item, its state, the tokens and the
  script generation: a commit builds only what changed.
- The measure, kept in `tests/script_cost.rs`: the 300-note board, native and scripted. First
  numbers (2026-12-26, native release build, a busy machine; no wasm frame times yet): building all
  300 again, the view alone takes 18 ms native and 96 ms scripted; with one note changed, or none,
  the scripted view takes about 2 ms. So what changes every item at once pays about five times
  over: day and night, `far` flipping during a zoom, a swap, the first draw.

## What a script can't do yet

Local state (a script's own toggle), its own handlers, its own gestures, new widgets. Each is a
Rust change today. The first two are the next slice if the look alone proves too narrow.
