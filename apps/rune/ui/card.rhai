// A card, and what is on it: a note (at rest, from far out, being written), a table, an image; who
// made it; and the tools the pointer calls up.

// a held card lifts 2.5 % (DESIGN.md §1.5)
const LIFT = 1.025;

const TABLE_NAME = face(15.0, 650.0).tracking(-0.15);
const TABLE_HEAD = face(10.5, 600.0).tracking(0.84).features("'tnum' 1");
const CELL = face(13.5, 400.0);
const CELL_NUM = face(13.5, 400.0).features("'tnum' 1");
const CELL_ERR = face(11.5, 600.0).tracking(0.35);
// store.ts: a table's own measures
const CELL_W = 148.0;
const CELL_H = 40.0;
const HEADER_H = 52.0;
const ROWNUM_W = 44.0;
const COLHEAD_H = 32.0;

const AGENT = face(11.0, 600.0);
const BAR_TITLE = face(12.0, 650.0);

// A note seen from far out: each of its blocks as bars where its lines would be, a heading's
// heavier, in the text's own ink faded. The words come back when the camera does.
fn note_far(c, t) {
    let body = col().key("far").w_full().gap(9.0);
    for (b, i) in c.blocks {
        if i >= 12 { break; }
        // about 60 characters a line at the note's width; a line or two of every block, at most four
        let lines = min((b.chars + 59) / 60, 4);
        for l in 0..lines {
            let w = if b.heading { 0.55 } else if l + 1 == lines && lines > 1 { 0.6 } else { 0.92 };
            body = body.child(el().key(`f${i}-${l}`).w_frac(w).h(if b.heading { 14.0 } else { 9.0 }).radius(2.0).fill(tint(t.frost, if b.heading { 34.0 } else { 18.0 })));
        }
    }
    el().w_full().h_full().px(18.0).py(16.0).child(body)
}

fn note(c, ui) {
    if c.editing {
        // it starts below where the card's bar sits
        return el().w_full().h_full().px(18.0).pt(42.0).pb(14.0).child(note_field());
    }
    if ui.far { return note_far(c, ui.t); }
    el().w_full().h_full().px(18.0).py(14.0).child(markdown(c))
}

// The bars a card is held by, `n` of them.
fn grip(n, gap, x, y, t) {
    let bars = col().gap(gap).px(x).py(y).opacity(0.5);
    for i in 0..n {
        bars = bars.child(el().size(14.0, 2.0).radius(2.0).fill(color(t.dim)));
    }
    bars
}

// A table at rest: its header, the column and row heads, the ruling and what each cell shows.
// Pressed, it becomes the card in hand and the web's live sheet takes its place.
fn table(c, t) {
    let rows_h = c.rows * CELL_H;
    let sheet_w = ROWNUM_W + c.cols * CELL_W;
    let top = HEADER_H + COLHEAD_H;
    let header = row().absolute(0.0, 0.0).size(sheet_w, HEADER_H).center_y().gap(10.0).pl(10.0).pr(14.0)
        .gradient(color(t.abyss), color(t["void"]))
        .child(grip(3, 3.0, 4.0, 6.0, t))
        .child(el().px(6.0).py(4.0).child(text(c.name).font(TABLE_NAME).color(color(t.frost)).truncate()));
    let line = color(t.line);
    let strong = color(t.line_strong);
    let well = color(t.panel);
    let dim = color(t.dim);
    let sheet = el().w_full().h_full().fill(color(t.raise)).child(header)
        // the heads' wells, then the ruling over them: one line a track, not a border a cell
        .child(el().absolute(0.0, HEADER_H).size(sheet_w, COLHEAD_H).fill(well))
        .child(el().absolute(0.0, top).size(ROWNUM_W, rows_h).fill(well))
        .child(el().absolute(0.0, HEADER_H - 1.0).size(sheet_w, 1.0).fill(line))
        .child(el().absolute(0.0, top - 1.0).size(sheet_w, 1.0).fill(strong))
        .child(el().absolute(ROWNUM_W - 1.0, HEADER_H).size(1.0, COLHEAD_H + rows_h).fill(strong));
    for i in 0..c.cols {
        let x = ROWNUM_W + i * CELL_W;
        sheet = sheet
            .child(el().key("ch-" + i).absolute(x, HEADER_H).size(CELL_W, COLHEAD_H).center().child(text(col_name(i)).font(TABLE_HEAD).color(dim)))
            .child(el().key("cl-" + i).absolute(x + CELL_W - 1.0, HEADER_H).size(1.0, COLHEAD_H + rows_h).fill(line));
    }
    for i in 0..c.rows {
        let y = top + i * CELL_H;
        sheet = sheet
            .child(el().key("rn-" + i).absolute(0.0, y).size(ROWNUM_W, CELL_H).center().child(text(`${i + 1}`).font(TABLE_HEAD).color(dim)))
            .child(el().key("rl-" + i).absolute(0.0, y + CELL_H - 1.0).size(sheet_w, 1.0).fill(line));
    }
    let ink = color(t.frost);
    let bad = color(t.bad);
    for cell in c.cells {
        let label = text(cell.text).truncate();
        label = if cell.error { label.font(CELL_ERR).color(bad) } else { label.font(if cell.number { CELL_NUM } else { CELL }).color(ink) };
        // numbers sit at the left like text, in tabular figures: what the web table draws
        sheet = sheet.child(row().key(`c-${cell.c}-${cell.r}`).absolute(ROWNUM_W + cell.c * CELL_W, top + cell.r * CELL_H).size(CELL_W - 1.0, CELL_H - 1.0).center_y().px(12.0).child(label));
    }
    sheet
}

// A card at rest says itself in one item to a screen reader; the one in hand, or being written, keeps everything inside it.
fn quiet(e, whole) {
    if whole { e } else { e.a11y_hidden() }
}

// A card's chrome, called by the pointer: a note's bar over its top edge (grip, title, tools), an
// image's round buttons, and the resize corner.
fn card_chrome(frame, c, t, whole) {
    if c.chrome == "bar" {
        let bar = row().key("bar").absolute(5.0, 5.0).size(c.w - 10.0, 30.0).center_y().gap(8.0).px(6.0).radius(R_CARD)
            .fill(tint(t.abyss, 95.0)).border(1.0, tint(t.frost, 14.0)).shadow(4.0, 12.0, tint(t.frost, 10.0)).group_opacity(0.0, 1.0)
            .child(grip(2, 2.5, 3.0, 4.0, t))
            .child(text(c.name).font(BAR_TITLE).color(color(t.mist)).truncate().grow(1.0));
        for tool in c.tools {
            bar = bar.child(tool_button(t, tool, 26.0, 26.0, t.dim).on_press(emit("card-tool", #{ id: c.id, tool: tool.id })));
        }
        frame = frame.child(quiet(bar, whole));
    } else if c.chrome == "icons" {
        let icons = col().key("icons").absolute(c.w - 36.0, 8.0).gap(6.0).group_opacity(0.0, 1.0);
        for tool in c.tools {
            icons = icons.child(tool_button(t, tool, 28.0, 28.0, t.mist).radius(R_PILL).fill(tint(t.abyss, 95.0)).border(1.0, tint(t.frost, 14.0))
                .on_press(emit("card-tool", #{ id: c.id, tool: tool.id })));
        }
        frame = frame.child(quiet(icons, whole));
    }
    if c.resizable {
        let corner = canvas(shape().stroke([[15.0, 5.0], [15.0, 15.0], [5.0, 15.0]], 2.5, color(t.dim)).view_box(22.0, 22.0));
        frame = frame.child(corner.key("resize").a11y_hidden().absolute(c.w - 22.0, c.h - 22.0).size(22.0, 22.0).group_opacity(0.0, 1.0).gesture("resize", c.id));
    }
    frame
}

// A card at its place in its section, at the section's fit, lifted while it's carried. Where it is,
// and following the pointer, is the host's: whatever `absolute` says here.
fn card(c, ui) {
    let t = ui.t;
    let kind = c.kind;
    let frame = el().key("card-" + c.id).absolute(c.x, c.y).size(c.w, c.h).origin(0.0, 0.0).hover_group()
        .scale(if c.carried { c.s * LIFT } else { c.s }).radius(R_CARD).clip_rounded(R_CARD);
    // images rest bare; everything else is paper with a hairline (DESIGN.md §5 Card, Media card)
    if !c.picture {
        frame = frame.fill(color(t.raise)).border(1.0, color(t.line));
        frame = if c.carried { frame.shadow(14.0, 44.0, tint(t.frost, 16.0)) } else { frame.shadow(1.0, 2.0, tint(t.frost, 5.0)) };
    }
    let whole = c.active || c.editing;
    if whole {
        frame = frame.border(2.0, color(t.pulse));
    }
    let body = switch kind {
        "note" => note(c, ui),
        "table" => table(c, t),
        // an image still on its way: its paper, until the pixels land
        _ => if c.picture { image(c).w_full().h_full() } else { el().w_full().h_full().fill(color(t.panel)) },
    };
    frame = frame.child(quiet(body, whole));
    if !whole {
        frame = frame.role(if kind == "image" { "img" } else { "article" }).label(c.name);
        if kind == "note" && c.text != "" {
            frame = frame.description(c.text);
        }
    }
    if c.agent != "" {
        frame = frame.child(
            el().key("by").absolute(8.0, c.h - 26.0).h(18.0).px(7.0).center().radius(R_PILL).fill(tint(t.agent, 12.0))
                .child(text(`✦ ${c.agent}`).font(AGENT).color(color(t.agent)))
        );
    }
    if !ui.read_only {
        frame = card_chrome(frame, c, t, whole);
    }
    if c.editing { frame } else { frame.cursor("grab").gesture("card", c.id) }
}
