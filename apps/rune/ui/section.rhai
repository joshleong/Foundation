// A section: paper on the desk, no bar; its name, coordinates and count sit on the paper, and its
// tools wait in the top-right corner until the pointer is on it.

// store.ts SECTION_HEADER
const SECTION_HEADER = 42.0;

const NAME = face(14.0, 600.0).tracking(-0.07);
const COORDS = face(10.0, 600.0).tracking(0.8).features("'tnum' 1");
const CONFIRM = face(12.5, 400.0);

fn section_name(s, ui) {
    let t = ui.t;
    if s.renaming {
        return rename_field().w(160.0).px(6.0).py(2.0).radius(R_CARD).fill(color(t.raise)).border(1.5, color(t.pulse));
    }
    let label = el().key("name").px(6.0).py(3.0).radius(R_CARD).child(text(s.name).font(NAME).color(color(t.frost)).truncate());
    if ui.read_only { label } else { label.hover(tint(t.frost, 5.0)).gesture("section-name", s.id) }
}

fn section_tools(s, t) {
    let bar = row().key("tools").h(30.0).px(4.0).center_y().gap(1.0).radius(R_CARD).fill(tint(t.raise, 92.0)).border(1.0, color(t.line))
        .shadow(4.0, 12.0, tint(t.frost, 10.0)).group_opacity(0.0, 1.0);
    for (tool, i) in s.tools {
        if tool.gap && i > 0 {
            bar = bar.child(el().size(1.0, 16.0).mx(3.0).fill(color(t.line)));
        }
        bar = bar.child(tool_button(t, tool, 26.0, 24.0, t.mist).on_press(emit("section-tool", #{ id: s.id, tool: tool.id })));
    }
    bar
}

// The cards that don't fit, and the way to all of them.
fn section_more(s, t) {
    row().key("more").pin((), (), 12.0, 12.0).h(28.0).px(12.0).center_y().gap(6.0).radius(R_PILL).fill(color(t.raise)).border(1.0, color(t.line))
        .shadow(4.0, 12.0, tint(t.frost, 10.0)).press_scale(0.97).cursor("pointer")
        .child(text(`${s.more} more`).font(COUNT).color(color(t.mist)))
        .child(icon("open", color(t.pulse)))
        .child(text("Expand").font(BUTTON).color(color(t.mist)))
        .on_press(emit("section-tool", #{ id: s.id, tool: "open" }))
}

fn confirm_answer(s, t, yes) {
    let button = el().key(if yes { "yes" } else { "no" }).px(12.0).py(5.0).radius(R_CARD).press_scale(0.94).cursor("pointer")
        .on_press(emit("confirm", #{ id: s.id, yes: yes }));
    if yes {
        button.fill(color(t.bad)).border(1.0, color(t.bad)).child(text("Remove").font(BUTTON).color(color(t["void"])))
    } else {
        button.fill(color(t.raise)).border(1.0, color(t.line_strong)).child(text("Cancel").font(BUTTON).color(color(t.mist)))
    }
}

fn section_confirm(s, t) {
    row().key("confirm").pin((), 48.0, 10.0, ()).center_y().gap(10.0).px(12.0).py(10.0).radius(R_CARD).fill(color(t.raise)).border(1.0, color(t.line_strong))
        .shadow(14.0, 44.0, tint(t.frost, 16.0))
        .child(text(s.confirm).font(CONFIRM).color(color(t.mist)))
        .child(confirm_answer(s, t, true))
        .child(confirm_answer(s, t, false))
}

// Where it is on the board, and going along when it's carried, is the host's: whatever `absolute` says here.
fn section(s, ui) {
    let t = ui.t;
    let header = row().key("header").absolute(0.0, 0.0).w_full().h(SECTION_HEADER).center_y().gap(8.0).pl(10.0).pr(8.0).cursor("grab")
        .child(section_name(s, ui))
        .child(el().px(6.0).py(2.0).radius(R_PAPER).fill(tint(t.moss, 9.0)).child(text(s.coords).font(COORDS).color(color(t.moss))));
    if s.count != "" {
        header = header.child(el().min_w(18.0).h(18.0).px(5.0).center().radius(R_PILL).fill(color(t.panel)).child(text(s.count).font(COUNT).color(color(t.mist))));
    }
    if s.tools.len > 0 {
        header = header.child(el().grow(1.0)).child(section_tools(s, t));
    }
    if !ui.read_only {
        header = header.gesture("section-header", s.id);
    }

    let paper = el().key("sec-" + s.id).absolute(s.x, s.y).size(s.w, s.h).radius(R_PANE).hover_group()
        // App.css .section-card: solid paper keeps the grid's dots outside the section
        .fill(mix(t.raise, t["void"], 0.72))
        .border(1.0, color(if s.active { t.dim } else { t.line_strong }));
    // the active one stands higher
    paper = if s.active {
        paper.shadow(1.0, 2.0, tint(t.frost, 6.0)).shadow(14.0, 44.0, tint(t.frost, 9.0))
    } else {
        paper.shadow(1.0, 2.0, tint(t.frost, 4.0)).shadow(10.0, 30.0, tint(t.frost, 5.0))
    };
    paper = paper.child(header).on_press(settle(emit("section", #{ id: s.id })));
    if !ui.read_only {
        paper = paper.on_secondary_press(settle(emit("menu", #{ id: s.id })));
    }
    if s.more > 0 {
        paper = paper.child(section_more(s, t));
    }
    if s.confirm != "" {
        paper = paper.child(section_confirm(s, t));
    }
    paper
}
