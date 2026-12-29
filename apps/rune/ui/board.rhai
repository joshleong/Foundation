// The board under its sections: the frame and its labels, the empty cells, and where a dragged
// section would land. `ui.t` holds the tokens; colours are made from them and nothing else.

const TRACK = face(15.0, 700.0).tracking(2.1).features("'tnum' 1");
const ADD = face(12.5, 600.0);
const DROP = face(13.0, 600.0);

fn track_label(s, t) {
    text(s).font(TRACK).color(tint(t.frost, 30.0))
}

// The frame round the whole grid, the track lines where they divide sections, and the
// spreadsheet labels above and beside it.
fn grid_chrome(g, ui) {
    let t = ui.t;
    let w = g.w;
    let h = g.h;
    let chrome = el().key("grid").absolute(0.0, 0.0).size(max(w, 1.0), max(h, 1.0)).inert()
        .child(el().key("frame").absolute(0.0, 0.0).size(w, h).radius(R_PANE).border(1.5, tint(t.frost, 14.0)));
    for (l, i) in g.lines {
        let line = el().key("line-" + i).absolute(l.x, l.y).fill(tint(t.frost, 10.0));
        chrome = chrome.child(if l.vertical { line.size(1.5, l.len) } else { line.size(l.len, 1.5) });
    }
    for (c, i) in g.cols {
        chrome = chrome.child(el().key("col-" + i).absolute(c.at, -46.0).size(c.len, 34.0).center().child(track_label(c.label, t)));
    }
    for (r, i) in g.rows {
        chrome = chrome.child(el().key("row-" + i).absolute(-46.0, r.at).size(34.0, r.len).center().child(track_label(r.label, t)));
    }
    chrome
}

// An empty cell: a dashed target with its coordinates, and "+ Section" once the pointer is on it.
fn empty_cell(e, ui) {
    let t = ui.t;
    let cell = col().key(`empty-${e.c}-${e.r}`).absolute(e.x, e.y).size(e.w, e.h).center().gap(10.0).radius(R_PANE)
        .border(2.0, tint(t.frost, 14.0)).border_dash(7.0, 5.0).hover_group()
        .child(text(e.label).font(TRACK).color(tint(t.frost, 18.0)));
    if !ui.read_only {
        cell = cell.child(
            el().key("add").px(16.0).py(7.0).radius(R_PILL).fill(color(t.raise)).border(1.0, color(t.line_strong))
                .shadow(2.0, 8.0, tint(t.frost, 8.0)).group_opacity(0.0, 1.0).press_scale(0.97).cursor("pointer")
                .child(text("+ Section").font(ADD).color(color(t.mist)))
                .on_press(emit("create-section", #{ c: e.c, r: e.r }))
        );
    }
    cell
}

// Where a dragged section would land: the cell it's over, or a band along an edge of the board.
fn drop_target(d, ui) {
    let t = ui.t;
    let target = el().key("drop").absolute(d.x, d.y).size(d.w, d.h).center().radius(R_PANE).fill(tint(t.pulse, 7.0)).border(2.5, color(t.pulse)).inert();
    if d.label != "" {
        target = target.child(text(d.label).font(DROP).color(color(t.pulse)));
    }
    target
}
