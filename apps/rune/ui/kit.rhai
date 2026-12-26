// What the other files share: radii, tones, icons and the button on a toolbar.
// Every value is the web renderer's (apps/client/src/App.css, DESIGN.md), as src/view.rs has it.

// DESIGN.md §4: radii, nothing in between
const R_PAPER = 3.0;
const R_CARD = 5.0;
const R_PANE = 8.0;
const R_PILL = 999.0;

const BUTTON = face(12.0, 600.0);
const COUNT = face(10.5, 600.0).features("'tnum' 1");

// The ink a tool's tone asks for.
fn tone(t, tool, rest) {
    switch tool.tone {
        "agent" => t.agent,
        "danger" => t.bad,
        _ => rest,
    }
}

// A 14 pt line icon, drawn (the web's glyphs are symbols Rune's face doesn't carry).
fn icon(name, c) {
    let w = 1.4;
    let sq = [[2.0, 2.0], [12.0, 2.0], [12.0, 12.0], [2.0, 12.0], [2.0, 2.0]];
    let sh = shape();
    let sh = switch name {
        "app" => sh.stroke(sq, w, c).stroke([[7.0, 2.0], [7.0, 7.0], [12.0, 7.0]], w, c),
        "table" => sh.stroke(sq, w, c).stroke([[7.0, 2.0], [7.0, 12.0]], w, c).stroke([[2.0, 7.0], [12.0, 7.0]], w, c),
        "map" => {
            let ring = [];
            for i in 0..=16 {
                let a = i.to_float() * (PI() * 2.0) / 16.0;
                ring.push([7.0 + 5.0 * cos(a), 7.0 + 5.0 * sin(a)]);
            }
            sh.stroke(ring, w, c).stroke([[6.5, 7.0], [7.5, 7.0]], 2.4, c)
        }
        "note" => sh.stroke(sq, w, c).stroke([[4.5, 5.0], [9.5, 5.0]], w, c).stroke([[4.5, 7.0], [9.5, 7.0]], w, c).stroke([[4.5, 9.0], [8.0, 9.0]], w, c),
        "upload" => sh.stroke([[7.0, 10.0], [7.0, 2.5]], w, c).stroke([[4.0, 5.5], [7.0, 2.5], [10.0, 5.5]], w, c).stroke([[3.0, 12.0], [11.0, 12.0]], w, c),
        "split-h" => sh.stroke(sq, w, c).stroke([[7.0, 2.0], [7.0, 12.0]], w, c),
        "split-v" => sh.stroke(sq, w, c).stroke([[2.0, 7.0], [12.0, 7.0]], w, c),
        "open" | "frame" => sh.stroke([[3.0, 11.0], [11.0, 3.0]], w, c).stroke([[7.0, 3.0], [11.0, 3.0], [11.0, 7.0]], w, c).stroke([[3.0, 7.0], [3.0, 11.0], [7.0, 11.0]], w, c),
        "up" => sh.stroke([[3.0, 3.0], [11.0, 11.0]], w, c).stroke([[3.0, 7.0], [3.0, 3.0], [7.0, 3.0]], w, c).stroke([[11.0, 7.0], [11.0, 11.0], [7.0, 11.0]], w, c),
        "ask" => sh.fill([[7.0, 1.0], [8.6, 5.4], [13.0, 7.0], [8.6, 8.6], [7.0, 13.0], [5.4, 8.6], [1.0, 7.0], [5.4, 5.4]], c),
        "remove" => sh.stroke([[3.5, 3.5], [10.5, 10.5]], w, c).stroke([[10.5, 3.5], [3.5, 10.5]], w, c),
        "unhost" => sh.stroke(sq, w, c).stroke([[2.0, 7.0], [7.0, 7.0], [7.0, 12.0]], w, c),
        "fill" => sh.stroke(sq, w, c).stroke([[4.5, 4.5], [9.5, 4.5], [9.5, 9.5], [4.5, 9.5], [4.5, 4.5]], w, c),
        // a floating card can be docked into the flow (a grid), a docked one set free (a cross)
        "dock" => sh.stroke([[5.0, 2.0], [5.0, 12.0]], w, c).stroke([[9.0, 2.0], [9.0, 12.0]], w, c).stroke([[2.0, 5.0], [12.0, 5.0]], w, c).stroke([[2.0, 9.0], [12.0, 9.0]], w, c),
        "float" => sh.stroke([[7.0, 2.0], [7.0, 12.0]], w, c).stroke([[2.0, 7.0], [12.0, 7.0]], w, c).stroke([[5.5, 3.5], [7.0, 2.0], [8.5, 3.5]], w, c).stroke([[5.5, 10.5], [7.0, 12.0], [8.5, 10.5]], w, c),
        _ => sh.stroke([[6.5, 7.0], [7.5, 7.0]], 2.4, c),
    };
    canvas(sh.view_box(14.0, 14.0)).size(14.0, 14.0)
}

// One toolbar button: a tint under the pointer, its icon in the tone it asks for. Whoever places it says what it does.
fn tool_button(t, tool, w, h, rest) {
    let under = if tool.tone == "danger" { tint(t.bad, 12.0) } else { tint(t.frost, 8.0) };
    el().key("tool-" + tool.id).size(w, h).center().radius(R_PAPER).hover(under).press_scale(0.92).cursor("pointer")
        .child(icon(tool.icon, color(tone(t, tool, rest))))
}
