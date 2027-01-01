// How long it waits, when it gives up, and how a step is said to a person.

// milliseconds for the window to catch up
fn settle(verb) {
    switch verb {
        "open" => 1500,
        "press" | "keys" => 500,
        _ => 200
    }
}

// r: turns, seconds, refused (in a row), same (looks in a row that were given the same reply). Why it stops, or ()
fn enough(r) {
    if r.same >= 3 { return "It kept trying the same thing, so it stopped."; }
    if r.refused >= 4 { return "Every way it tried was held back, so it stopped."; }
    if r.turns > 40 { return "It took 40 looks without finishing, so it stopped."; }
    if r.seconds > 900 { return "It worked for 15 minutes without finishing, so it stopped."; }
}

fn on(a) {
    if a.name != "" { `“${a.name}”` } else if a.known { `a ${a.role} with no name` } else if a.verb == "press" || a.verb == "drag" { `the point ${a.x}, ${a.y}` } else { "" }
}

const KEYS = #{ enter: "Enter", esc: "Esc", tab: "Tab", ctrl: "Ctrl", alt: "Alt", shift: "Shift", win: "Win", space: "Space", backspace: "Backspace", delete: "Delete", pageup: "Page Up", pagedown: "Page Down", up: "Up", down: "Down", left: "Left", right: "Right", home: "Home", end: "End" };

fn chord(keys) {
    let said = "";
    for k in keys { said += " " + (KEYS[k] ?? k.to_upper()); }
    said
}

// What is typed is never said here: this is kept in the history.
fn plain(a) {
    switch a.verb {
        "press" => (if a.how == "twice" { "Double-click " } else if a.how == "right" { "Right-click " } else { "Press " }) + on(a),
        "type" => `Type ${a.text.len()} character${if a.text.len() == 1 { "" } else { "s" }}` + (if on(a) == "" { "" } else { ` into ${on(a)}` }),
        "keys" => "Press" + chord(a.keys),
        "scroll" => if a.count > 0 { "Scroll down" } else { "Scroll up" },
        "drag" => `Drag from ${a.x}, ${a.y}`,
        "open" => `Open ${a.text}`,
        "wait" => "Wait",
        _ => a.text
    }
}
