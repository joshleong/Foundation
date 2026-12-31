// Label: for a coffee bag, a wine bottle, a jar or a box, at its real size. Each design sets its words by measure; the foot
// is held to the bottom edge, and the whole goes a step smaller until it fits.

// what each is, as it is usually made (millimetres)
const USUAL = #{ bag: [90.0, 120.0], wine: [90.0, 115.0], back: [90.0, 75.0], wrap: [216.0, 70.0], seal: [64.0, 64.0], box: [110.0, 75.0] };

// what goes first when there isn't room
const GOES = ["small", "blanks", "lot", "roast", "notes", "alcohol", "year", "process", "weight", "origin", "maker"];
const SAID = #{ maker: "the maker", name: "the name", origin: "where it is from", process: "the process or grape", year: "the year", notes: "the notes", roast: "the roast", weight: "the weight", alcohol: "the alcohol", lot: "the lot", blanks: "the blank lines", small: "the small print" };

fn about() { #{
    name: "Label", version: 1, kind: "make", shelf: "Labels", by: "Foundation",
    about: "Labels for coffee bags, wine bottles, jars and boxes, at their real size, in nine designs.",
    mark: "M2.5 2.5h7l4 4v7h-11zM5 8h5M5 10.5h3",
    size: #{ w: 90, h: 120, mm: true },
    dials: [
        #{ id: "for_what", name: "For", kind: "choice", under: "Label", of: [
            #{ id: "bag", name: "Coffee bag" }, #{ id: "wine", name: "Wine bottle, front" }, #{ id: "back", name: "Wine bottle, back" }, #{ id: "wrap", name: "Jar, all the way round" }, #{ id: "seal", name: "Round seal" }, #{ id: "box", name: "Box" },
        ] },
        #{ id: "size", name: "Size", kind: "choice", under: "Label", of: [#{ id: "usual", name: "As it is usually made" }, #{ id: "sheet", name: "As the sheet" }] },
        #{ id: "design", name: "Design", kind: "choice", under: "Label", of: [
            #{ id: "classic", name: "Classic, centred" }, #{ id: "big", name: "Big name" }, #{ id: "index", name: "Index card" }, #{ id: "band", name: "Two-tone band" }, #{ id: "strip", name: "Side strip" },
            #{ id: "picture", name: "Picture above" }, #{ id: "grid", name: "All-type grid" }, #{ id: "ring", name: "Seal" }, #{ id: "quiet", name: "Quiet" },
        ] },
        #{ id: "corner", name: "Corners", kind: "number", min: 0, max: 15, step: 0.5, value: 0, unit: "mm", under: "Label" },
        #{ id: "bleed", name: "Bleed", kind: "number", min: 0, max: 5, step: 0.5, value: 0, unit: "mm", under: "Label", hint: "Colour past the cut on every side: printers ask for 2 or 3" },
        #{ id: "name", name: "Name", kind: "text", value: "House espresso", lines: 2, under: "Words" },
        #{ id: "maker", name: "Maker", kind: "text", value: "Corner Coffee", under: "Words" },
        #{ id: "origin", name: "From", kind: "text", value: "Brazil and Ethiopia", under: "Words" },
        #{ id: "process_name", name: "Process or grape, its name", kind: "text", value: "Process", under: "Words" },
        #{ id: "process", name: "Process or grape", kind: "text", value: "Natural and washed", under: "Words" },
        #{ id: "year", name: "Year", kind: "text", value: "2026", under: "Words" },
        #{ id: "notes", name: "Notes", kind: "text", value: "Cocoa, toasted hazelnut, orange peel", lines: 3, under: "Words" },
        #{ id: "roast", name: "Roast", kind: "number", min: 0, max: 5, value: 3, under: "Words", hint: "Five dots, light to dark. 0 leaves it out" },
        #{ id: "weight", name: "Net weight or volume", kind: "text", value: "250 g", under: "Small words" },
        #{ id: "alcohol", name: "Alcohol", kind: "text", value: "", under: "Small words" },
        #{ id: "lot", name: "Lot", kind: "text", value: "Lot 014", under: "Small words" },
        #{ id: "blanks", name: "Blank lines", kind: "text", value: "Roasted on", lines: 3, under: "Small words", hint: "For a stamp or a pen: one to a line" },
        #{ id: "small", name: "Small print", kind: "text", value: "Whole beans. Keep closed, cool and out of the light.", lines: 4, under: "Small words" },
        #{ id: "mark", name: "Mark", kind: "art", under: "Pictures" },
        #{ id: "one_ink", name: "Mark in one ink", kind: "toggle", value: true, under: "Pictures" },
        #{ id: "picture", name: "Picture", kind: "art", under: "Pictures", hint: "For Picture above. Until one is given, hills are drawn", when: #{ id: "design", any: ["picture"] } },
        #{ id: "seed", name: "Other hills", kind: "seed", value: 7, under: "Pictures", when: #{ id: "design", any: ["picture"] } },
        #{ id: "font", name: "Font", kind: "text", value: "Hanken Grotesk", under: "Type", hint: "Any font this computer has. Another than Hanken Grotesk is given a little more room." },
        #{ id: "type", name: "Type size", kind: "number", min: 60, max: 140, value: 100, unit: "%", under: "Type", hint: "The largest it is set: smaller where the words need it" },
        #{ id: "big", name: "Name's size", kind: "number", min: 50, max: 150, value: 100, unit: "%", under: "Type" },
        #{ id: "heavy", name: "Name's weight", kind: "number", min: -400, max: 400, step: 50, value: 0, under: "Type", hint: "Lighter or heavier than the design sets it" },
        #{ id: "ink", name: "Ink", kind: "color", value: "#2a211b", under: "Colours" },
        #{ id: "paper", name: "Paper", kind: "color", value: "#f7f2e8", under: "Colours" },
        #{ id: "accent", name: "Colour", kind: "color", value: "#b4532a", under: "Colours" },
    ],
    looks: [
        #{ name: "Classic", set: WINE + #{ design: "classic" } },
        #{ name: "Big name", set: #{ design: "big", name: "Good morning", accent: "#e4572e", ink: "#231815", notes: "Milk chocolate, almond, cherry" } },
        #{ name: "Index card", set: #{ design: "index", paper: "#fbfaf4", ink: "#1f2a44", accent: "#d0473a", blanks: "Roasted on\nBest before" } },
        #{ name: "Two-tone band", set: #{ design: "band", name: "Slow Sunday", paper: "#efe6d2", accent: "#2c5f56", ink: "#1f2c2a", origin: "Colombia", process: "Washed", notes: "Red apple, caramel, black tea", roast: 2 } },
        #{ name: "Side strip", set: #{ design: "strip", name: "Night shift", paper: "#e8eaee", accent: "#27304f", ink: "#1b2036", origin: "Sumatra and Brazil", process: "Wet hulled, natural", notes: "Dark cocoa, cedar, molasses", roast: 5, blanks: "" } },
        #{ name: "Picture above", set: #{ design: "picture", name: "High valley", paper: "#fbf5ea", accent: "#d9713c", ink: "#26343a", origin: "Peru", process: "Washed", notes: "Stone fruit, honey, lime", roast: 2, blanks: "" } },
        #{ name: "All-type grid", set: #{ design: "grid", for_what: "box", name: "Ten filter bags", paper: "#f4d35e", ink: "#1d1d1b", accent: "#1d1d1b", origin: "Kenya", process: "Washed", notes: "Blackcurrant, grapefruit, brown sugar", weight: "10 × 12 g", roast: 2, blanks: "" } },
        #{ name: "Seal", set: #{ design: "ring", for_what: "seal", name: "Small batch", paper: "#f7f2e8", accent: "#7a2e2e", ink: "#3a1c1c", origin: "Roasted by hand", process: "", notes: "", roast: 0, blanks: "", small: "", lot: "" } },
        #{ name: "Quiet", set: WINE + #{ design: "quiet", name: "First pick", maker: "Corner Cellar", origin: "Hillside white", process: "Chenin blanc", notes: "White peach, almond, a little salt", paper: "#f3f1ea", ink: "#2b2b28", accent: "#c9a227" } },
        #{ name: "Wine, the back", set: WINE + #{ design: "index", for_what: "back", notes: "Picked by hand over two cool mornings and pressed whole. Pour it a little cold, with something roasted.", small: "Contains sulphites. Please recycle the bottle.", blanks: "" } },
        #{ name: "Jar, all round", set: #{ design: "band", for_what: "wrap", name: "Plum and ginger", maker: "Corner Pantry", origin: "Made in small pans", process_name: "Kind", process: "Jam", notes: "For toast, for cheese, or for a spoon when nobody is looking.", roast: 0, weight: "220 g", lot: "Lot 08", blanks: "Best before", small: "Plums, sugar, ginger, lemon juice. Once open, keep it cold and eat it within a month.", paper: "#f8efe6", accent: "#6a2c4a", ink: "#35182a", year: "" } },
        #{ name: "Big name, wine", set: WINE + #{ design: "big", name: "Red", origin: "For the long table", accent: "#8c1c2c", ink: "#2a1014" } },
    ],
} }
const WINE = #{
    for_what: "wine", name: "The long table", maker: "Corner Cellar", origin: "Village red", process_name: "Grape", process: "Gamay", year: "2024", notes: "Sour cherry, violets, wet stone", roast: 0, weight: "750 ml", alcohol: "12.5% vol", lot: "L 2407", blanks: "", small: "",
    paper: "#faf6ee", ink: "#33131c", accent: "#8c2239",
};

fn cut_said(dial) { say("Cut short to fit: " + (SAID[dial.split(".")[0]] ?? dial) + "."); }

// a word of the label, unless it had to go
fn val(p, c, id) { if c.gone.contains(id) { "" } else { tidy(p[id]) } }

fn draw(p) {
    p = typed(p);
    let usual = USUAL[p.for_what];
    let c = #{ w: p.w, h: p.h, b: p.bleed, round: p.for_what == "seal", gone: [] };
    if p.size == "usual" { c.w = usual[0]; c.h = usual[1]; } else { c.w = most_of(5.0, p.w - c.b * 2.0); c.h = most_of(5.0, p.h - c.b * 2.0); }
    if c.round { c.w = least(c.w, c.h); c.h = c.w; }
    c.corner = if c.round { c.w / 2.0 } else { least(p.corner, least(c.w, c.h) / 2.0) };
    c.wrap = !c.round && c.w > c.h * 2.2;
    let side = least(c.w, c.h);
    c.m = side * 0.075;
    c.least = least(1.45, side * 0.03);
    // the front: the whole label, the middle of one that goes all the way round, the square inside a seal
    c.x = c.m; c.y = c.m; c.fw = c.w - c.m * 2.0; c.fh = c.h - c.m * 2.0;
    if c.wrap { c.fw = least(c.w * 0.4, c.h * 1.25); c.x = (c.w - c.fw) / 2.0; }
    if c.round && p.design != "ring" { c.fw = c.w * 0.7; c.fh = c.h * 0.62; c.x = (c.w - c.fw) / 2.0; c.y = (c.h - c.fh) / 2.0; }
    let base = least(c.fw, c.fh * if p.for_what == "back" || c.wrap { 1.0 } else { 0.82 });
    c.unit = base / 100.0 * (110.0 / base) ** 0.35;
    c.hair = least(0.28, most_of(0.12, c.unit * 0.24));
    // on a label that goes all the way round, the sides say these
    if c.wrap { c.gone = ["small", "blanks", "lot", "roast", "notes", "process", "weight", "alcohol", "year"]; }

    let full = p.type / 100.0;
    let k = full;
    p.trying = true;
    let set = one(p, c, k);
    if set.need > 0.001 {
        let lo = full * 0.6;
        for i in 0..5 { let mid = (lo + k) / 2.0; if one(p, c, mid).need > 0.001 { k = mid; } else { lo = mid; } }
        k = lo;
        set = one(p, c, k);
    }
    let left = [];
    for id in GOES {
        if set.need <= 0.001 { break; }
        if val(p, c, id) == "" { continue; }
        c.gone.push(id);
        left.push(SAID[id]);
        set = one(p, c, k);
    }
    while set.need > 0.001 && k > 0.12 { k *= 0.9; set = one(p, c, k); }
    p.trying = false;
    set = one(p, c, k);
    if k < full - 0.001 { say("The type was made smaller so everything fits."); }
    if left.len > 0 { let s = ""; for l in left { s += if s == "" { l } else { ", " + l }; } say("There wasn't room for " + s + "."); }

    let ground = rect(-c.b, -c.b, c.w + c.b * 2.0, c.h + c.b * 2.0).fill(set.paper).job("skip").named("Paper");
    let back = window(-c.b, -c.b, c.w + c.b * 2.0, c.h + c.b * 2.0, [ground] + set.back).named("Ground");
    if c.b == 0.0 { back = back.radius(c.corner); }
    let out = [back];
    out += set.more;
    let spare = most_of(0.0, set.y2 - set.y - deep(set.top) - if set.foot.len > 0 { tall(set.foot) + set.air } else { 0.0 });
    out.lay(set.top, set.y + spare * set.hold);
    out.lay(set.foot, set.y2 - tall(set.foot));
    if c.wrap { out += sides(p, c, set, k); }
    let line = blend(set.paper, p.ink, 0.3);
    let edge = if c.round { circle(c.w / 2.0, c.h / 2.0, c.w / 2.0) } else { rect(0, 0, c.w, c.h).radius(c.corner) };
    out.push(edge.line(line, 0.1).job("cut").named("Cut"));
    let moved = [];
    for s in out { moved.push(s.move(c.b, c.b)); }
    #{ shapes: moved, w: c.w + c.b * 2.0, h: c.h + c.b * 2.0 }
}

// One design at one size of type. It answers what lies behind (`back`), its stack from the top and its foot, where they may
// stand (`y` to `y2`), and how far past that they run (`need`: nothing, when they fit).
fn one(p, c, k) {
    c.k = k;
    c.u = c.unit * k;
    c.ink = p.ink; c.paper = p.paper; c.accent = p.accent;
    let set = switch p.design {
        "big" => big(p, c), "index" => index(p, c), "band" => band(p, c), "strip" => strip(p, c), "picture" => picture(p, c),
        "grid" => grid(p, c), "ring" => ring(p, c), "quiet" => quiet(p, c), _ => classic(p, c),
    };
    let base = #{ back: [], more: [], top: [], foot: [], hold: 0.0, air: 4.0 * c.u, y: c.y, y2: c.y + c.fh, ink: c.ink, paper: c.paper, over: 0.0, side_y: c.m, side_y2: c.h - c.m };
    set = base + set;
    set.top = there(set.top);
    set.foot = there(set.foot);
    if set.need == () { set.need = most_of(set.over, set.y + deep(set.top) + (if set.foot.len > 0 { tall(set.foot) + set.air } else { 0.0 }) - set.y2); }
    set
}

// a stack with the tails of its last line
fn deep(blocks) { if blocks.len == 0 { 0.0 } else { tall(blocks) + blocks[blocks.len - 1].under } }

// ---------- the parts the designs share

fn weight(p, w) { clamp(w + p.heavy, 100, 900) }
fn small_caps(color, align) { #{ weight: 650, color: color, track: 0.12, caps: true, align: align } }
fn plain(color, align) { #{ weight: 420, color: color, align: align, lead: 1.3 } }
// a piece of type that is one of the label's words
fn piece(p, c, id, t, x, w, max, min, lines, gap) { type_block(p, set_in(p, val(p, c, id), t, w, max, most_of(c.least, min), lines), t, x, w, id, gap) }
fn free(p, c, said, id, t, x, w, max, min, lines, gap) { type_block(p, set_in(p, said, t, w, max, most_of(c.least, min), lines), t, x, w, id, gap) }
fn named(p, c, t, x, w, max, lines, gap) { let max = max * p.big / 100.0; free(p, c, tidy(p.name), "name", t, x, w, max, max * 0.42, lines, gap) }
fn both(a, b, by) { if a == "" { b } else if b == "" { a } else { a + by + b } }

// "Roasted on ______": the words, then a line to the end of its column, tall enough for a pen
fn blank_lines(p, c, x, w, ink, gap) {
    let all = [];
    for l in val(p, c, "blanks").split("\n") { let l = tidy(l); if l != "" && all.len < 4 { all.push(l); } }
    if all.len == 0 { return (); }
    let across = if all.len > 1 && w > 62.0 * c.u { 2 } else { 1 };
    let space = 4.0 * c.u;
    let each = (w - space * (across - 1)) / across;
    let t = plain(ink, "left");
    let rows = [];
    for i in range(0, all.len, across) {
        let row = [];
        for j in 0..across {
            if i + j >= all.len { continue; }
            let at_x = x + j * (each + space);
            let got = set_in(p, all[i + j], t, each * 0.62, 3.0 * c.u, c.least, 1);
            let b = type_block(p, got, t, at_x, each * 0.62, "blanks", 0.0);
            let far = width(p, got.lines[0], t, got.size) + 1.6 * c.u;
            b.art.push(hairline(at_x + far, b.h + 0.5 * c.u, each - far, ink, c.hair));
            row.push(b);
        }
        rows.push(beside(row, most_of(4.6 * c.u, 3.0), true));
    }
    one_of(rows, gap)
}
// five dots, light to dark
fn roast_scale(p, c, x, w, ink, align, gap) { roast_at(p, c, x, w, ink, ink, align, 0.0, gap) }
// `tab`: the dots stand this far in, in a column with what is over them
fn roast_at(p, c, x, w, word_ink, ink, align, tab, gap) {
    if p.roast < 0.5 || c.gone.contains("roast") { return (); }
    let t = plain(word_ink, "left") + if tab > 0.0 { #{ weight: 500 } } else { #{} };
    let size = most_of(c.least, (if tab > 0.0 { 3.5 } else { 3.0 }) * c.u);
    let r = size * 0.36;
    let words_w = if tab > 0.0 { tab } else { width(p, "Roast", t, size) + size * 1.08 };
    let total = words_w + r * 2.0 * 5 + r * 1.1 * 4;
    let from = if align == "center" { x + (w - total) / 2.0 } else if align == "right" { x + w - total } else { x };
    let b = type_block(p, #{ lines: ["Roast"], size: size, cut: false }, t, from, w, "roast", gap);
    for i in 0..5 {
        let dot = circle(from + words_w + r + i * r * 3.1, b.h / 2.0, r - c.hair / 2.0).line(ink, c.hair).edits("roast");
        b.art.push(if i < p.roast.round() { dot.fill(ink) } else { dot });
    }
    b
}
// up to three short words on one line: at the left, the middle and the right
fn row_of(p, c, ids, x, w, t, size, gap) {
    let ids = ids.filter(|id| val(p, c, id) != "");
    if ids.len == 0 { return (); }
    let each = (w - 3.0 * c.u * (ids.len - 1)) / ids.len;
    let least_size = size;
    for id in ids { least_size = least(least_size, set_in(p, val(p, c, id), t, each, size, most_of(c.least * 0.9, size * 0.6), 1).size); }
    let list = [];
    for i in 0..ids.len {
        let align = if ids.len == 1 { t.align ?? "left" } else if i == 0 { "left" } else if i == ids.len - 1 { "right" } else { "center" };
        let t = t + #{ align: align };
        list.push(type_block(p, set_in(p, val(p, c, ids[i]), t, each, least_size, least_size, 1), t, x + i * (each + 3.0 * c.u), each, ids[i], 0.0));
    }
    beside(list, gap, true)
}
// the maker at the left and the year at the right; in a circle, both in the middle
fn maker_year(p, c, t, size, gap) {
    if (t.align ?? "left") != "center" { return row_of(p, c, ["maker", "year"], c.x, c.fw, t, size, gap); }
    free(p, c, both(val(p, c, "maker"), val(p, c, "year"), " · "), "maker", t, c.x, c.fw, size, c.least, 1, gap)
}
fn small_print(p, c, x, w, ink, align, gap) { piece(p, c, "small", plain(ink, align) + #{ lead: 1.32 }, x, w, 2.5 * c.u, 2.0 * c.u, 4, gap) }
fn rule(x, w, color, thick, gap) { solid(0.0, gap, [hairline(x, 0, w, color, thick)]) }
// the foot most designs share: blank lines, a hairline, the small words in a row, the small print
fn foot_of(p, c, ids, x, w, ink, align) {
    let row = row_of(p, c, ids, x, w, #{ weight: 600, color: ink, align: align }, 3.2 * c.u, 2.8 * c.u);
    there([
        blank_lines(p, c, x, w, ink, 4.0 * c.u),
        if type_of(row) == "()" { () } else { rule(x, w, ink, c.hair, 3.0 * c.u) },
        row,
        small_print(p, c, x, w, ink, align, 0.0),
    ])
}
// what the label says about itself, each with its name
fn facts_of(p, c) {
    let all = [];
    for f in [["origin", "From"], ["process", tidy(p.process_name)], ["year", "Year"], ["alcohol", "Alcohol"], ["lot", "Lot"], ["weight", "Net"]] {
        let v = val(p, c, f[0]);
        if v == "" { continue; }
        // "Lot 014" under "Lot" says it twice
        if f[0] == "lot" && v.to_lower().starts_with("lot ") { v = tidy(v.sub_string(4)); }
        if f[0] == "alcohol" && v.to_lower().ends_with(" vol") { v = tidy(v.sub_string(0, v.len - 4)); }
        all.push(#{ id: f[0], name: f[1], value: v });
    }
    all
}
// a fact on a line of its own: its name at the left, what it is beside it
fn fact_row(p, c, f, x, w, ink, faint, size, gap) {
    let a = plain(faint, "left") + #{ weight: 500 };
    let b = plain(ink, "left") + #{ weight: 550 };
    let first = w * 0.3;
    beside([
        free(p, c, f.name, if f.id == "process" { "process_name" } else { f.id }, a, x, first - 2.0 * c.u, size, size * 0.7, 1, 0.0),
        free(p, c, f.value, f.id, b, x + first, w - first, size, size * 0.8, 2, 0.0),
    ], gap, false)
}

// ---------- the designs

fn classic(p, c) {
    let u = c.u;
    let x = c.x;
    let w = c.fw;
    let inset = c.m * 0.5;
    let more = [];
    let fx = inset;
    let fw = c.w - inset * 2.0;
    if c.wrap { fx = c.x - c.m * 0.6; fw = c.fw + c.m * 1.2; }
    if c.round {
        x += w * 0.07; w *= 0.86;
        more.push(circle(c.w / 2.0, c.h / 2.0, c.w / 2.0 - inset * 0.7).line(c.accent, c.hair * 1.8).named("Line round"));
        more.push(circle(c.w / 2.0, c.h / 2.0, c.w / 2.0 - inset * 0.7 - 1.3 * c.unit).line(c.accent, c.hair * 0.8).named("Line round"));
    } else {
        let r = most_of(0.0, c.corner - inset);
        more.push(rect(fx, inset, fw, c.h - inset * 2.0).radius(r).line(c.accent, c.hair * 1.8).named("Line round"));
        let i = 1.3 * c.unit;
        more.push(rect(fx + i, inset + i, fw - i * 2.0, c.h - (inset + i) * 2.0).radius(most_of(0.0, r - i)).line(c.accent, c.hair * 0.8).named("Line round"));
        x += c.m * 0.35; w -= c.m * 0.7;
    }
    let pad = if c.round { 0.0 } else { c.m * 0.75 };
    let mid = x + w / 2.0;
    let d = 1.1 * u;
    let ornament = solid(d * 2.0, 5.0 * u, [
        hairline(mid - 13.0 * u, d, 10.0 * u, c.accent, c.hair), hairline(mid + 3.0 * u, d, 10.0 * u, c.accent, c.hair),
        poly([[mid, 0.0], [mid + d, d], [mid, d * 2.0], [mid - d, d]], true).fill(c.accent).named("Ornament"),
    ]);
    let name = #{ weight: weight(p, 480), color: c.ink, align: "center", track: -0.01, lead: 1.04 };
    let said = both(val(p, c, "origin"), val(p, c, "process"), " · ");
    #{
        more: more, y: c.y + pad, y2: c.y + c.fh - pad, hold: 0.42, air: 6.0 * u,
        top: [
            mark_in(p, x, w, 13.0 * u, c.accent, "center", 5.5 * u),
            piece(p, c, "maker", small_caps(c.accent, "center"), x, w, 3.6 * u, 2.4 * u, 1, 8.0 * u),
            named(p, c, name, x, w, 15.0 * u, 3, 6.2 * u),
            free(p, c, said, "origin", plain(c.ink, "center") + #{ italic: true }, x, w, 4.4 * u, 3.0 * u, 2, 6.5 * u),
            if val(p, c, "notes") == "" && val(p, c, "year") == "" { () } else { ornament },
            piece(p, c, "year", #{ weight: 500, color: c.ink, align: "center", track: 0.08 }, x, w, 6.0 * u, 3.4 * u, 1, 5.0 * u),
            piece(p, c, "notes", plain(c.ink, "center"), x, w * 0.94, 3.6 * u, 2.8 * u, 3, 5.0 * u),
            roast_scale(p, c, x, w, c.ink, "center", 0.0),
        ],
        foot: foot_of(p, c, ["weight", "lot", "alcohol"], x, w, c.ink, "center"),
    }
}

fn big(p, c) {
    let u = c.u;
    let on = ink_on(c.accent);
    let name = #{ weight: weight(p, 820), color: on, track: -0.035, lead: 0.98, hang: true };
    let t = plain(on, "left") + #{ weight: 520 };
    let head = maker_year(p, c, #{ weight: 650, color: on }, 3.6 * u, 8.0 * u);
    let half = (c.fw - 5.0 * u) / 2.0;
    let far = c.x + half + 5.0 * u;
    let row = row_of(p, c, ["weight", "alcohol", "lot"], c.x, c.fw, #{ weight: 650, color: on }, 3.4 * u, 2.8 * u);
    #{
        paper: c.accent, ink: on, air: 7.0 * u,
        top: [
            mark_in(p, c.x, c.fw, 11.0 * u, on, "left", 6.0 * u), head,
            named(p, c, name, c.x, c.fw, 38.0 * u, 5, 0.0),
        ],
        foot: [
            blank_lines(p, c, c.x, c.fw, on, 4.6 * u),
            beside([
                one_of([piece(p, c, "origin", t, c.x, half, 3.6 * u, 2.6 * u, 2, 1.8 * u), piece(p, c, "process", t, c.x, half, 3.6 * u, 2.6 * u, 2, 0.0)], 0.0),
                one_of([piece(p, c, "notes", t, far, half, 3.6 * u, 2.6 * u, 4, 0.0)], 0.0),
            ], 4.4 * u, false),
            roast_scale(p, c, c.x, c.fw, on, "left", 4.4 * u),
            if type_of(row) == "()" { () } else { rule(c.x, c.fw, on, c.hair, 3.0 * u) },
            row,
            small_print(p, c, c.x, c.fw, on, "left", 0.0),
        ],
    }
}

fn index(p, c) {
    let u = c.u;
    let x = c.x;
    let w = c.fw;
    let faint = blend(c.ink, c.paper, 0.32);
    let line = blend(c.paper, c.ink, 0.35);
    let name = #{ weight: weight(p, 680), color: c.ink, track: -0.015, lead: 1.06, hang: true };
    let rows = [rule(x, w, c.accent, c.hair * 2.4, 3.1 * u)];
    let facts = facts_of(p, c);
    for f in facts { rows.push(fact_row(p, c, f, x, w, c.ink, faint, 3.5 * u, 2.7 * u)); rows.push(rule(x, w, line, c.hair * 0.8, 2.9 * u)); }
    let scale = roast_at(p, c, x, w, faint, c.ink, "left", w * 0.3, 2.7 * u);
    if type_of(scale) != "()" { rows.push(scale); rows.push(rule(x, w, line, c.hair * 0.8, 2.9 * u)); }
    rows.push(blank_lines(p, c, x, w, c.ink, 3.6 * u));
    rows.push(small_print(p, c, x, w, faint, "left", 0.0));
    #{
        air: 5.0 * u,
        top: [
            mark_in(p, x, w, 9.0 * u, c.accent, "left", 5.0 * u),
            piece(p, c, "maker", #{ weight: 650, color: c.accent }, x, w, 3.5 * u, 2.6 * u, 1, 4.6 * u),
            named(p, c, name, x, w, 12.0 * u, 3, 4.6 * u),
            piece(p, c, "notes", plain(c.ink, "left"), x, w, 3.8 * u, 2.9 * u, 4, 0.0),
        ],
        foot: rows,
    }
}

fn band(p, c) {
    let u = c.u;
    let on = ink_on(c.accent);
    // round a jar the band stands up: the front in one tone, the sides in the other
    if c.wrap {
        let name = #{ weight: weight(p, 640), color: on, track: -0.02, lead: 1.02, align: "center" };
        return #{
            back: [rect(c.x - c.m, -c.b, c.fw + c.m * 2.0, c.h + c.b * 2.0).fill(c.accent).named("Band").edits("accent")], hold: 0.5,
            top: [
                mark_in(p, c.x, c.fw, 11.0 * u, on, "center", 5.0 * u),
                piece(p, c, "maker", small_caps(on, "center"), c.x, c.fw, 3.6 * u, 2.6 * u, 1, 7.5 * u),
                named(p, c, name, c.x, c.fw, 19.0 * u, 3, 8.0 * u),
                piece(p, c, "origin", plain(on, "center"), c.x, c.fw, 4.4 * u, 3.0 * u, 2, 0.0),
            ],
        };
    }
    let align = if c.round { "center" } else { "left" };
    let name = #{ weight: weight(p, 640), color: on, track: -0.02, lead: 1.02, align: align, hang: align == "left" };
    let title = named(p, c, name, c.x, c.fw, 17.0 * u, 2, 0.0);
    let head = if align == "center" {
        there([mark_in(p, c.x, c.fw, 9.0 * u, c.accent, "center", 4.0 * u), piece(p, c, "maker", small_caps(c.ink, "center"), c.x, c.fw, 3.4 * u, 2.4 * u, 1, 0.0)])
    } else {
        there([mark_in(p, c.x, c.fw, 12.0 * u, c.accent, "left", 5.0 * u), row_of(p, c, ["maker", "year"], c.x, c.fw, #{ weight: 650, color: c.ink }, 3.7 * u, 0.0)])
    };
    let pad = 6.5 * u;
    // the band stands above the middle, lower when what is over it needs the room
    let y1 = most_of(c.y + tall(head) + 5.5 * u, c.h * if c.round { 0.3 } else { 0.24 });
    let band_h = tall(there([title])) + pad * 2.0;
    let y = y1 + band_h;
    let t = plain(c.ink, align);
    let foot = foot_of(p, c, ["weight", "alcohol", "lot"], c.x, c.fw, c.ink, align);
    let under = there([
        free(p, c, both(val(p, c, "origin"), val(p, c, "process"), " · "), "origin", t + #{ weight: 650 }, c.x, c.fw, 4.4 * u, 3.0 * u, 2, 3.6 * u),
        piece(p, c, "notes", t, c.x, c.fw, 4.4 * u, 3.0 * u, 3, 4.6 * u),
        roast_scale(p, c, c.x, c.fw, c.ink, align, 0.0),
    ]);
    let more = [];
    more.lay(head, c.y);
    more.lay(there([title]), y1 + pad);
    #{
        back: [
            rect(-c.b, y1, c.w + c.b * 2.0, band_h).fill(c.accent).named("Band").edits("accent"),
            rect(-c.b, y + 1.0 * c.unit, c.w + c.b * 2.0, 0.7 * c.unit).fill(c.accent).named("Band"),
        ],
        more: more, y: y + 7.5 * u, top: under, foot: foot, 
    }
}

fn strip(p, c) {
    let u = c.u;
    let on = ink_on(c.accent);
    let from = if c.wrap || c.round { c.x } else { 0.0 };
    let sw = if c.round { c.fw * 0.16 } else { c.fw * 0.19 + c.m * 0.3 };
    let x = from + sw + if c.round { c.m * 0.5 } else { c.m * 0.9 };
    let w = c.x + c.fw - x;
    let name = #{ weight: weight(p, 330), color: c.ink, track: 0.1, caps: true, lead: 1.2, hang: true };
    let two_top = if c.round { [c.y, c.y + c.fh] } else { [0.0, c.h] };
    let top = two_top[0];
    let bottom = two_top[1];
    let more = [];
    let mark = mark_in(p, from + sw * 0.2, sw * 0.6, sw * 0.6, on, "center", 0.0);
    let y = top + c.m;
    if type_of(mark) != "()" { more.lay([mark], y); y += sw * 0.6 + c.m * 0.6; }
    // the maker, up the strip
    let long = bottom - c.m - y;
    let t = small_caps(on, "left") + #{ track: 0.18 };
    let maker = set_in(p, both(val(p, c, "maker"), val(p, c, "year"), " · "), t, long, least(4.2 * u, sw * 0.42), c.least, 1);
    if maker.lines.len > 0 {
        let cap = maker.size * 0.7;
        let base_x = from + (sw + cap) / 2.0;
        more.push(words(maker.lines[0], base_x, bottom - c.m, at(p, t, maker.size)).turn(-90, base_x, bottom - c.m).edits("maker"));
        if maker.cut { cut_said("maker"); }
    }
    let bleed = if from == 0.0 { c.b } else { 0.0 };
    let t = plain(c.ink, "left");
    #{
        back: [rect(from - bleed, if c.round { top } else { -c.b }, sw + bleed, if c.round { c.fh } else { c.h + c.b * 2.0 }).fill(c.accent).named("Strip").edits("accent")],
        more: more, air: 5.0 * u,
        top: [
            named(p, c, name, x, w, 11.5 * u, 4, 6.0 * u),
            rule(x, 12.0 * u, c.accent, c.hair * 3.0, 5.6 * u),
            piece(p, c, "origin", t + #{ weight: 600 }, x, w, 4.0 * u, 2.9 * u, 2, 2.6 * u),
            piece(p, c, "process", t, x, w, 4.0 * u, 2.9 * u, 2, 6.0 * u),
            piece(p, c, "notes", t, x, w, 4.0 * u, 2.9 * u, 4, 0.0),
        ],
        foot: [roast_scale(p, c, x, w, c.ink, "left", 4.4 * u)] + foot_of(p, c, ["weight", "alcohol", "lot"], x, w, c.ink, "left"),
    }
}

// Hills under a sun, from the seed: something to look at until a picture is given.
fn hills(p, c, x, y, w, h) {
    let d = dice(p.seed);
    let out = [rect(x, y, w, h).fill(blend(c.paper, c.accent, 0.28)).named("Sky")];
    let r = h * d.roll(0.13, 0.2);
    out.push(circle(x + w * d.roll(0.22, 0.78), y + h * d.roll(0.24, 0.4), r).fill(c.accent).named("Sun"));
    for i in 0..4 {
        let base = 0.56 + i * 0.12;
        let pts = [];
        for j in 0..8 { pts.push([x - w * 0.1 + w * 1.2 * j / 7.0, y + h * (base + (noise(j * 0.62 + i * 9.0, i * 3.7, p.seed) - 0.5) * 0.3)]); }
        let ridge = smooth(pts, false);
        let points = ridge.along(w / 60.0);
        let shape = [[x - w * 0.1, y + h * 1.3]];
        for q in points { shape.push([q[0], q[1]]); }
        shape.push([x + w * 1.1, y + h * 1.3]);
        out.push(poly(shape, true).fill(blend(blend(c.paper, c.accent, 0.4), c.ink, 0.25 + i * 0.22)).named("Hill"));
    }
    window(x, y, w, h, out).named("Hills").edits("seed").job("skip")
}

fn picture(p, c) {
    let u = c.u;
    let share = if c.w > c.h * 1.2 && !c.wrap { 0.4 } else { 0.47 };
    let h = c.h * share;
    let two_px = if c.wrap { [c.x - c.m * 0.6, c.fw + c.m * 1.2] } else { [-c.b, c.w + c.b * 2.0] };
    let px = two_px[0];
    let pw = two_px[1];
    let art = if type_of(p.picture) == "()" { hills(p, c, px, -c.b, pw, h + c.b) } else { p.picture.shape.into(px, -c.b, pw, h + c.b, "cover").named("Picture").edits("picture") };
    let align = if c.round { "center" } else { "left" };
    let name = #{ weight: weight(p, 700), color: c.ink, track: -0.02, lead: 1.04, align: align, hang: align == "left" };
    let t = plain(c.ink, align);
    #{
        back: [art], y: h + 6.0 * u, y2: if c.round { c.h * 0.83 } else { c.y + c.fh }, air: 4.4 * u,
        top: [
            mark_in(p, c.x, c.fw, 7.0 * u, c.accent, align, 3.6 * u),
            maker_year(p, c, small_caps(c.accent, align) + #{ track: 0.08 }, 2.9 * u, 4.2 * u),
            named(p, c, name, c.x, c.fw, 13.0 * u, 2, 5.4 * u),
            free(p, c, both(val(p, c, "origin"), val(p, c, "process"), " · "), "origin", t + #{ weight: 550 }, c.x, c.fw, 3.8 * u, 2.8 * u, 2, 2.4 * u),
            piece(p, c, "notes", t, c.x, c.fw, 3.8 * u, 2.8 * u, 3, 0.0),
        ],
        foot: [roast_scale(p, c, c.x, c.fw, c.ink, align, 4.0 * u)] + foot_of(p, c, ["weight", "alcohol", "lot"], c.x, c.fw, c.ink, align),
    }
}

// Boxes of type, ruled to the edge.
fn grid(p, c) {
    let u = c.u;
    let pad = 3.2 * u;
    let thick = c.hair * 1.5;
    let two_x = if c.wrap || c.round { [c.x, c.fw] } else { [0.0, c.w] };
    let x = two_x[0];
    let w = two_x[1];
    let two_top = if c.round { [c.y, c.y + c.fh] } else { [0.0, c.h] };
    let top = two_top[0];
    let bottom = two_top[1];
    let side = if x == 0.0 { c.m } else { pad };
    let faint = blend(c.ink, c.paper, 0.25);
    let label = plain(faint, "left") + #{ weight: 500 };
    let value = plain(c.ink, "left") + #{ weight: 650, lead: 1.18 };
    // a box: a small name over what it says
    let facts = facts_of(p, c);
    let rows = [];
    let head = there([row_of(p, c, ["maker", "year"], x + side, w - side * 2.0, #{ weight: 700, color: c.ink }, 3.8 * u, 0.0)]);
    facts = facts.filter(|f| f.id != "year");
    let per = if w > (bottom - top) * 1.2 { 4 } else { 2 };
    if facts.len > 0 && facts.len < per { per = facts.len; }
    let lines = [];
    let total = 0.0;
    let i = 0;
    while i < facts.len {
        let n = least(per, facts.len - i);
        // the last row fills its width
        let col = w / n;
        let cells = [];
        for j in 0..n {
            let f = facts[i + j];
            let cx = x + j * col + if j == 0 { side } else { pad };
            let cw = col - (if j == 0 { side } else { pad }) - if j == n - 1 { side } else { pad };
            cells.push(one_of([
                free(p, c, f.name, if f.id == "process" { "process_name" } else { f.id }, label, cx, cw, 2.7 * u, 2.2 * u, 1, 2.2 * u),
                free(p, c, f.value, f.id, value, cx, cw, 4.0 * u, 2.8 * u, 2, 0.0),
            ], 0.0));
        }
        let row = beside(cells, 0.0, false);
        lines.push(#{ block: row, n: n, col: col, h: row.h + pad * 2.0 + row.under * 0.5 });
        total += row.h + pad * 2.0 + row.under * 0.5;
        i += n;
    }
    for b in [
        one_of([piece(p, c, "notes", value + #{ weight: 450, lead: 1.28 }, x + side, w - side * 2.0, 4.0 * u, 2.9 * u, 3, 3.6 * u), roast_scale(p, c, x + side, w - side * 2.0, c.ink, "left", 0.0)], 0.0),
        blank_lines(p, c, x + side, w - side * 2.0, c.ink, 0.0),
        small_print(p, c, x + side, w - side * 2.0, c.ink, "left", 0.0),
    ] {
        if type_of(b) == "()" { continue; }
        lines.push(#{ block: b, n: 1, col: w, h: b.h + pad * 2.0 + b.under * 0.5 });
        total += b.h + pad * 2.0 + b.under * 0.5;
    }
    let more = [];
    let y = top + if top == 0.0 { c.m * 0.8 } else { pad };
    if head.len > 0 { more.lay(head, y); y += tall(head) + pad; more.push(hairline(x, y, w, c.ink, thick)); }
    // the name takes what is left
    let room = bottom - total - y - (if total == 0.0 && top == 0.0 { c.m * 0.6 } else { 0.0 });
    let mark = mark_in(p, x + side, w - side * 2.0, 9.0 * u, c.accent, "right", 0.0);
    let name = #{ weight: weight(p, 760), color: c.ink, track: -0.03, lead: 1.0, hang: true };
    let max = 26.0 * u;
    let trying = p + #{ trying: true };
    let title = named(trying, c, name, x + side, w - side * 2.0, max, 3, 0.0) ?? solid(0.0, 0.0, []);
    let need = title.h + pad * 2.4 + title.under * 0.6 + if type_of(mark) == "()" { 0.0 } else { mark.h + pad };
    // set smaller by its height before the rest has to be
    let size = max;
    while need > room && size > 9.0 * u {
        size *= 0.92;
        title = named(trying, c, name, x + side, w - side * 2.0, size, 3, 0.0) ?? solid(0.0, 0.0, []);
        need = title.h + pad * 2.4 + title.under * 0.6 + if type_of(mark) == "()" { 0.0 } else { mark.h + pad };
    }
    if !p.trying { title = named(p, c, name, x + side, w - side * 2.0, size, 3, 0.0) ?? solid(0.0, 0.0, []); }
    if type_of(mark) != "()" { more.lay([mark], y + pad); }
    // it stands on the line under it
    more.lay([title], y + room - pad * 1.2 - title.under * 0.6 - title.h);
    y += room;
    for l in lines {
        more.push(hairline(x, y, w, c.ink, thick));
        for j in 1..l.n { more.push(line(x + j * l.col, y, x + j * l.col, y + l.h).line(c.ink, thick).named("Hairline")); }
        more.lay([l.block], y + pad);
        y += l.h;
    }
    if c.round || c.wrap { more.push(rect(x, top, w, bottom - top).line(c.ink, thick).named("Line round")); }
    #{ more: more, need: need - room }
}

// Words round a circle, a letter at a time: each is still type. `over`: along the top, else along the bottom.
fn round_words(p, said, t, cx, cy, r, over, size, dial) {
    let up = said.to_upper();
    let s = at(p, t, size) + #{ caps: false, align: "center" };
    let total = wide(up, s) * p.slack;
    let out = [];
    let before = "";
    for ch in up.chars() {
        before += ch;
        let now = wide(before, s) * p.slack;
        let one = wide("" + ch, s) * p.slack;
        if ch != ' ' {
            let angle = ((now - one / 2.0 - total / 2.0) / r).to_degrees();
            let l = words("" + ch, cx, if over { cy - r } else { cy + r }, s);
            out.push(l.turn(if over { angle } else { -angle }, cx, cy).edits(dial));
        }
    }
    group(if over { "Words over" } else { "Words under" }, out).edits(dial)
}

fn ring(p, c) {
    let u = c.u;
    let on = ink_on(c.accent);
    let cx = c.x + c.fw / 2.0;
    let under = [];
    let foot = [];
    let top = c.y;
    let d = c.fw;
    if c.round { d = c.w - c.m * 0.7; top = c.m * 0.35; } else {
        under = there([
            free(p, c, both(val(p, c, "process"), val(p, c, "year"), " · "), "process", small_caps(c.ink, "center"), c.x, c.fw, 3.2 * u, 2.4 * u, 1, 4.0 * u),
            piece(p, c, "notes", plain(c.ink, "center"), c.x, c.fw, 4.0 * u, 2.9 * u, 3, 4.4 * u),
            roast_scale(p, c, c.x, c.fw, c.ink, "center", 0.0),
        ]);
        foot = foot_of(p, c, ["weight", "alcohol", "lot"], c.x, c.fw, c.ink, "center");
        let rest = tall(under) + tall(foot) + if under.len > 0 { 6.0 * u } else { 0.0 } + if foot.len > 0 { 6.0 * u } else { 0.0 };
        d = least(c.fw, c.fh - rest);
    }
    let over = if c.round { 0.0 } else { least(c.fw, c.fh) * 0.42 - d };
    d = most_of(d, 1.0);
    let r = d / 2.0;
    let cy = top + r;
    let deep = r * 0.24;
    let inner = r - deep;
    let more = [
        circle(cx, cy, r - c.hair).line(c.accent, c.hair * 2.0).named("Ring"),
        circle(cx, cy, inner).fill(c.accent).named("Middle").edits("accent"),
    ];
    // the maker over the top, where it is from under it
    let t = #{ weight: 650, color: c.accent, track: 0.14, caps: true };
    let a = val(p, c, "maker");
    let b = val(p, c, "origin");
    let size = deep * 0.44 * c.k;
    let way = 6.2832 * (inner + deep * 0.35) * if a != "" && b != "" { 0.4 } else { 0.8 };
    let least_ring = most_of(c.least * 0.9, size * 0.5);
    for one in [[a, true, "maker"], [b, false, "origin"]] {
        if one[0] == "" { continue; }
        let got = set_in(p, one[0], t, way, size, least_ring, 1);
        // middle of the ring: the letters' foot stands inside it over the top, and outside it along the bottom
        let mid = (inner + r - c.hair * 2.0) / 2.0;
        more.push(round_words(p, got.lines[0], t, cx, cy, if one[1] { mid - got.size * 0.35 } else { mid + got.size * 0.35 }, one[1], got.size, one[2]));
        if got.cut { cut_said(one[2]); }
    }
    if a != "" && b != "" { for s in [-1.0, 1.0] { more.push(circle(cx + s * (inner + deep / 2.0), cy, deep * 0.09).fill(c.accent).named("Dot")); } }
    // in the middle, by the room there is
    let w = inner * 1.5;
    let name = #{ weight: weight(p, 640), color: on, track: -0.015, lead: 1.02, align: "center" };
    let small = #{ weight: 550, color: on, align: "center", track: 0.04 };
    let step = 1.0;
    let mid = [];
    loop {
        let s = inner * step;
        mid = there([
            mark_in(p, cx - w / 2.0, w, s * 0.3, on, "center", s * 0.14),
            free(p, c, tidy(p.name), "name", name, cx - w / 2.0, w, s * 0.46 * p.big / 100.0, s * 0.13, 3, s * 0.16),
            if c.round { free(p, c, both(both(val(p, c, "process"), val(p, c, "year"), " · "), both(val(p, c, "weight"), val(p, c, "alcohol"), " · "), " · "), "weight", small, cx - w * 0.42, w * 0.84, s * 0.12, s * 0.08, 2, 0.0) } else { () },
        ]);
        if tall(mid) <= inner * 1.12 || step < 0.35 { break; }
        step *= 0.93;
    }
    more.lay(mid, cy - tall(mid) / 2.0);
    let at_y = top + d + 6.0 * u;
    #{ more: more, y: at_y, top: under, foot: foot, hold: 0.3, air: 5.0 * u, y2: if c.round { c.h } else { c.y + c.fh }, need: if c.round { 0.0 } else { over } }
}

fn quiet(p, c) {
    let u = c.u;
    let align = if c.round { "center" } else { "left" };
    let name = #{ weight: weight(p, 480), color: c.ink, track: -0.015, lead: 1.08, align: align, hang: align == "left" };
    let t = plain(c.ink, align);
    let faint = blend(c.ink, c.paper, 0.25);
    let r = 4.2 * u;
    let mark = mark_in(p, c.x, c.fw, 11.0 * u, c.accent, align, 0.0);
    let dot = if type_of(mark) == "()" { solid(r * 2.0, 0.0, [circle(if align == "center" { c.x + c.fw / 2.0 } else { c.x + r }, r, r).fill(c.accent).named("Dot").edits("accent")]) } else { mark };
    let rest = there([
        named(p, c, name, c.x, c.fw, 9.5 * u, 3, 4.4 * u),
        free(p, c, both(val(p, c, "origin"), val(p, c, "process"), " · "), "origin", t, c.x, c.fw, 4.0 * u, 2.9 * u, 2, 2.4 * u),
        piece(p, c, "notes", plain(faint, align), c.x, c.fw, 4.0 * u, 2.9 * u, 3, 9.0 * u),
        roast_scale(p, c, c.x, c.fw, c.ink, align, 5.0 * u),
        blank_lines(p, c, c.x, c.fw, c.ink, 5.0 * u),
        maker_year(p, c, #{ weight: 550, color: c.ink, align: align }, 2.9 * u, 2.4 * u),
        row_of(p, c, ["weight", "lot", "alcohol"], c.x, c.fw, #{ weight: 420, color: c.ink, align: align }, 2.9 * u, 2.4 * u),
        small_print(p, c, c.x, c.fw, faint, align, 0.0),
    ]);
    #{ top: [dot], foot: rest, air: 6.0 * u }
}

// ---------- the sides of a label that goes all the way round

fn sides(p, c, set, k) {
    let u = c.unit * k * 1.25;
    let out = [];
    let y = set.side_y;
    let gap = c.m * 1.9;
    let w = c.x - c.m - gap;
    let ink = set.ink;
    let sides = [#{ x: c.m, gone: ["small", "blanks", "weight", "alcohol"] }, #{ x: c.x + c.fw + gap, gone: ["notes", "process", "roast", "lot", "year", "origin"] }];
    for i in 0..2 {
        let s = sides[i];
        // set by itself: a step smaller until it stands in its room, and then without what goes first
        let gone = s.gone;
        let step = 1.0;
        let list = [];
        let drop = 0;
        loop {
            let d = c + #{ u: u * step, gone: gone };
            let v = d.u;
            list = there(if i == 0 { [
                piece(p, d, "notes", plain(ink, "left"), s.x, w, 4.6 * v, 3.2 * v, 6, 5.5 * v),
                { let f = []; for one in facts_of(p, d + #{ gone: gone + ["origin"] }) { f.push(rule(s.x, w, blend(set.paper, ink, 0.35), c.hair * 0.8, 2.9 * v)); f.push(fact_row(p, d, one, s.x, w, ink, blend(ink, set.paper, 0.3), 3.6 * v, 2.8 * v)); } one_of(f, 4.0 * v) },
                roast_scale(p, d, s.x, w, ink, "left", 0.0),
            ] } else { [
                piece(p, d, "small", plain(ink, "left"), s.x, w, 3.6 * v, 2.6 * v, 7, 6.0 * v),
                blank_lines(p, d, s.x, w, ink, 5.0 * v),
                rule(s.x, w, ink, c.hair, 3.4 * v),
                row_of(p, d, ["weight", "alcohol"], s.x, w, #{ weight: 700, color: ink }, 5.0 * v, 0.0),
            ] });
            if y + tall(list) <= set.side_y2 { break; }
            if step > 0.62 { step *= 0.94; continue; }
            if drop >= GOES.len { step *= 0.9; if step < 0.1 { list = []; break; } continue; }
            if val(p, d, GOES[drop]) != "" { say("There wasn't room at the side for " + SAID[GOES[drop]] + "."); }
            gone.push(GOES[drop]);
            drop += 1;
        }
        // the right side's weight stands on the bottom margin
        out.lay(list, if i == 0 { y } else { set.side_y2 - tall(list) });
    }
    out
}

// ---------- setting type: by measure, so nothing runs past its room (the same in menu, drink-card and label: a plugin is
// one file)

// What every piece of type here is set with: the font, and the room kept for one the engine can't measure.
fn typed(p) {
    let own = tidy(p.font);
    p.face = if own == "" || own.to_lower() == "hanken grotesk" { "" } else { own };
    p.slack = if p.face == "" { 1.0 } else { 1.2 };
    p
}
fn tidy(s) { if type_of(s) == "()" { return ""; } let t = "" + s; t.trim(); t }
fn cell(row, key) { tidy(row[key]) }
fn least(a, b) { if a < b { a } else { b } }
fn most_of(a, b) { if a > b { a } else { b } }

// A look of type (`t`: weight, color, and track, lead, caps, italic, align, hang where they matter) at a size.
fn at(p, t, size) {
    #{
        size: size, weight: t.weight, color: t.color, font: p.face, letter: size * (t.track ?? 0.0), line: size * (t.lead ?? 1.2),
        caps: t.caps ?? false, italic: t.italic ?? false, align: t.align ?? "left",
    }
}
fn width(p, said, t, size) { wide(said, at(p, t, size)) * p.slack }
fn marked(said) { if said.bytes == said.len { return false; } for c in said.chars() { if c.to_int() > 191 { return true; } } false }
fn run_of(lines) { let s = ""; for l in lines { s += if s == "" { l } else { " " + l }; } s }

// A line cut short with an ellipsis so it stays in its room.
fn clipped(p, line, t, size, room) {
    let s = line;
    if width(p, s + "…", t, size) > room {
        // the most letters that go in, by halves
        let lo = 1; let hi = s.len;
        while hi - lo > 1 { let mid = (lo + hi) / 2; if width(p, line.sub_string(0, mid) + "…", t, size) > room { hi = mid; } else { lo = mid; } }
        s = line.sub_string(0, lo);
    }
    while s.len > 1 && " ,.;:·-".contains(s[s.len - 1]) { s.pop(); }
    s + "…"
}

// Words in a room: the largest size from `max` down to `min` that keeps them to `most` lines, no word broken unless the
// smallest size still can't hold it. Lines are evened so a last word doesn't stand alone (not while sizes are being tried,
// `p.trying`: it changes no height).
fn set_in(p, said, t, room, max, min, most) {
    if said == "" { return #{ lines: [], size: max, cut: false }; }
    let min = least(min, max);
    // words that fill more than their lines at the smallest size are cut: no need to try the sizes between
    let short = false;
    // far more than could ever go in isn't measured at all
    let ever = (room * most / (min * 0.3)).to_int() + 20;
    if said.len > ever { said = said.sub_string(0, ever); short = true; }
    let total = width(p, said, t, 1.0);
    if total * min > room * most {
        let keep = (said.len * room * (most + 2) / (total * min)).to_int() + 12;
        if keep < said.len { said = said.sub_string(0, keep); short = true; }
        max = min;
    }
    let word = 0.0;
    let each = said.split();
    let long = 0;
    for w in each { if w.len > long { long = w.len; } }
    // only the long ones can be the widest
    for w in each { if w.len * 5 >= long * 3 { word = most_of(word, width(p, w, t, 1.0)); } }
    let size = least(max, room * 0.999 / most_of(word, 0.001));
    if !said.contains("\n") { size = least(size, room * most / most_of(total, 0.001)); }
    size = most_of(size, min);
    let lines = broken(said, room / p.slack, at(p, t, size));
    // small steps first, longer ones the further it has to go
    let step = 0.965;
    while lines.len > most && size > min {
        size = most_of(min, size * step);
        step -= 0.015;
        lines = broken(said, room / p.slack, at(p, t, size));
    }
    let cut = lines.len > most || short;
    if cut {
        if lines.len > most { lines.truncate(most); }
        lines[lines.len - 1] = clipped(p, lines[lines.len - 1], t, size, room);
    } else if lines.len > 1 && !(p.trying ?? false) && !said.contains("\n") {
        lines = evened(p, said, t, size, room, lines);
    }
    #{ lines: lines, size: size, cut: cut }
}
fn evened(p, said, t, size, room, lines) {
    let n = lines.len;
    let centred = (t.align ?? "left") == "center";
    let last = width(p, lines[n - 1], t, size);
    // a paragraph set left only needs its last line to be more than a word or so
    if !(centred || (t.hang ?? false)) && last > room * 0.33 { return lines; }
    let lo = if centred || (t.hang ?? false) { 0.5 } else { 0.8 };
    let hi = 1.0;
    let best = lines;
    for i in 0..5 {
        let mid = (lo + hi) / 2.0;
        let got = broken(said, room * mid / p.slack, at(p, t, size));
        // a word broken in two is worse than an uneven edge
        let whole = got.len == n && run_of(got) == run_of(lines);
        if whole { best = got; hi = mid; } else { lo = mid; }
    }
    best
}

// A block: what stands between the top of its capitals (0) and its last baseline (`h`), how far accents and tails reach
// past those, and the space it asks for after it.
fn type_block(p, got, t, x, room, dial, gap) {
    if got.lines.len == 0 { return (); }
    let said = "";
    for l in got.lines { said += if said == "" { l } else { "\n" + l }; }
    let low = false;
    let shown = if t.caps ?? false { said.to_upper() } else { said };
    for c in "gjpqyQ,;()[]/|_@$ßÇç".chars() { if shown.contains(c) { low = true; break; } }
    let marks = marked(said);
    let s = at(p, t, got.size);
    if marks && got.lines.len > 1 { s.line = most_of(s.line, got.size * 1.2); }
    let cap = got.size * 0.7;
    let align = t.align ?? "left";
    let shape = words(said, if align == "center" { x + room / 2.0 } else if align == "right" { x + room } else { x }, cap, s).edits(dial);
    // large type is hung so its first letters' ink, not their side room, stands on the margin
    if (t.hang ?? false) && p.face == "" && !(p.trying ?? false) {
        let ink = shape.letters();
        if align == "left" { shape = shape.move(x - ink.x, 0); }
        if align == "right" { shape = shape.move(x + room - ink.x - ink.w, 0); }
    }
    #{
        h: cap + (got.lines.len - 1) * s.line, over: got.size * if marks { 0.24 } else { 0.06 }, under: got.size * if low { 0.27 } else { 0.05 },
        gap: gap, art: [shape], cuts: if got.cut { [dial] } else { [] }, size: got.size,
    }
}
fn solid(h, gap, art) { #{ h: h, over: 0.0, under: 0.0, gap: gap, art: art, cuts: [] } }
fn between(a, b) { most_of(a.gap, (a.under + b.over) * 1.08) }
fn tall(blocks) {
    let h = 0.0;
    for i in 0..blocks.len { h += blocks[i].h; if i + 1 < blocks.len { h += between(blocks[i], blocks[i + 1]); } }
    h
}
fn there(blocks) { blocks.filter(|b| type_of(b) != "()") }
// Blocks one under another from `top`; called on the list they are drawn into.
fn lay(blocks, top) {
    let y = top;
    for i in 0..blocks.len {
        for s in blocks[i].art { this.push(s.move(0, y)); }
        for c in blocks[i].cuts { cut_said(c); }
        y += blocks[i].h;
        if i + 1 < blocks.len { y += between(blocks[i], blocks[i + 1]); }
    }
}
// A stack as one block.
fn one_of(blocks, gap) {
    let blocks = there(blocks);
    if blocks.len == 0 { return (); }
    let art = [];
    let y = 0.0;
    let cuts = [];
    for i in 0..blocks.len {
        for s in blocks[i].art { art.push(s.move(0, y)); }
        cuts += blocks[i].cuts;
        y += blocks[i].h + if i + 1 < blocks.len { between(blocks[i], blocks[i + 1]) } else { 0.0 };
    }
    #{ h: y, over: blocks[0].over, under: blocks[blocks.len - 1].under, gap: gap, art: art, cuts: cuts }
}
// Blocks beside each other as one, level at their tops, or at their last baselines (`foot`).
fn beside(blocks, gap, foot) {
    let blocks = there(blocks);
    if blocks.len == 0 { return (); }
    let out = #{ h: 0.0, over: 0.0, under: 0.0, gap: gap, art: [], cuts: [] };
    for b in blocks { out.h = most_of(out.h, b.h); out.over = most_of(out.over, b.over); out.under = most_of(out.under, b.under); out.cuts += b.cuts; }
    for b in blocks { for s in b.art { out.art.push(if foot { s.move(0, out.h - b.h) } else { s }); } }
    out
}
// The mark given, `tall` high and no wider than most of its room; in one ink where that is asked for.
fn mark_in(p, x, w, tall, color, align, gap) {
    if type_of(p.mark) == "()" { return (); }
    let art = if p.one_ink && type_of(p.mark.outline) != "()" { p.mark.outline.fill(color) } else { p.mark.shape };
    let wide = least(w * 0.7, tall * art.w / most_of(art.h, 0.001));
    solid(tall, gap, [art.into(if align == "center" { x + (w - wide) / 2.0 } else if align == "right" { x + w - wide } else { x }, 0, wide, tall, "contain").named("Mark").edits("mark")])
}
fn hairline(x, y, w, color, thick) { line(x, y, x + w, y).line(color, thick).named("Hairline") }
