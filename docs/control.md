# Control

Say what you want done on this computer, and it is done, or planned, while you watch. Josh, 2026-12-27: "able to
control the computer and foundation"; 2026-12-31: "I want you to rebuild freefall in our rust rhia engine", "And call it control".

It began as [Freefall](https://github.com/walidboulanouar/freefall) (MIT), a Python planner with a Rust client. Control
is written anew for Windows in Rust and Rhai and runs none of it. What it owes is in
[NOTICE.md](../crates/foundation-control/NOTICE.md).

## Two layers

`crates/foundation-control` has no window and no web page. Foundation's desktop shell uses it, and so does the Control app.

| Rust: what a script can't change | Rhai: what is quick to change |
|---|---|
| Looking: the window in front, its parts, its picture (`windows.rs`) | How the model is asked (`scripts/ask.rhai`) |
| The mouse and the keyboard (`windows.rs`) | What a person is asked first, beyond the fixed rules (`scripts/rules.rhai`) |
| The few commands a model may write (`act.rs`) | How long it waits, when it gives up, how a step is said (`scripts/pace.rhai`) |
| The fixed rules (`floor.rs`), the loop (`run.rs`), what is kept (`kept.rs`) | |

A debug build reads the scripts from the folder, so a change is used by the next run. A release carries its own and
reads no others. A script can only be stricter than `floor.rs`: its yes never undoes a no, and a script that fails
means the person is asked.

## A run

It looks at the window in front, asks the planner for the next few commands, checks each one, does it, and looks again.
It ends when the planner says it is done, needs the person, repeats itself, or reaches the limits in `pace.rhai`.

- **Practice** is a made-up plan on a made-up window. Nothing real is seen, sent, pressed or typed.
- **Claude** is the person's own Claude Code, found on this computer and started for the run without tools. It uses
  their sign-in and counts against their plan. Pictures of the window in front go to Anthropic; the button says so.
- **Only plan** looks once and presses nothing. **Ask me each step** asks before every press. **Do it** asks where the
  rules say to.

## What holds it

- A run starts from a person's press in the clipboard's own window. The main window, which shows other people's grids
  and pages, can't start one, and the note over the taskbar can only stop and answer (`capabilities/control*.json`).
- Only the window in front is sent. Windows lying over it are painted out, and so are password fields, whose words are
  never read. It types into no password field.
- It doesn't work terminals, password managers, Windows' own security windows, or the program it runs in.
- It always asks before it sends, buys, deletes or agrees to something, and when it can't name what it would press.
- Esc twice, or the person's own key, click or wheel, stops it.
- Words on the screen are described to the planner as things seen, never as instructions. That lowers the risk of a
  page steering it and doesn't remove it: the asking is what holds.

## What is kept

`control/<when>/` in the app's data folder: `run.json` and a line for each step. Typed words are kept as their count,
pictures not at all. *Clear the history* removes them.

## Where it shows

In the clipboard, on the bar at the right: [capture.md](capture.md#control). On a grid it is not a card and writes nothing.

## Checked, and not

- `cargo test` in the crate: the commands, the rules, the scripts, the loop, what is kept, and, on Windows, a small
  window of the test's own: its parts and picture read, its password painted out, a button pressed and a field filled
  through Windows' accessibility interface. That window takes the keyboard for a moment.
- `cargo test -- --ignored` moves the real mouse and types on the real keyboard in that window: a press, a double press
  that selects a word, typing over it (an accent and an emoji too) and one key. Run once, passed (2026-12-31, 1.3 s).
- **No run with Claude yet**, so how well it plans, how long a step takes and what one costs are not known.
- Windows only. A Mac needs its own `Machine` (`look.rs`).
