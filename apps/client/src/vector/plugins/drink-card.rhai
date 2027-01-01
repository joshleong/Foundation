// Drink card: the card served beside one drink. The name and what it tastes of from the top, the facts and the prices held
// to the foot, everything in proportion to the card and set smaller together until it fits.

const SIZES = #{ a6: [105.0, 148.0], card46: [102.0, 152.0], tall: [99.0, 210.0], square: [110.0, 110.0], tag: [55.0, 85.0] };

fn about() { #{
    name: "Drink card", version: 1, kind: "make", shelf: "Cards", by: "Foundation",
    about: "The card served beside one drink: what it is, how it tastes, the facts, and what a cup and a bag cost.",
    mark: "M3.5 1.5h9v13h-9zM5.5 4h5M5.5 6h3M5.5 11.5h2M9 11.5h1.5",
    size: #{ w: 105, h: 148, mm: true },
    dials: [
        #{ id: "name", name: "Name", kind: "text", value: "House espresso", lines: 2, under: "Words" },
        #{ id: "kind", name: "Under the name", kind: "text", value: "Two farms, one roast", under: "Words", hint: "The variety, the grape or the blend" },
        #{ id: "taste_name", name: "Above the flavour", kind: "text", value: "Tastes of", under: "Words" },
        #{ id: "taste", name: "Flavour", kind: "text", value: "Cocoa, toasted hazelnut and a little orange peel", lines: 3, under: "Words" },
        #{ id: "facts", name: "Facts", kind: "rows", of: [#{ id: "name", name: "What" }, #{ id: "value", name: "Is" }], value: [
            #{ name: "Country", value: "Brazil and Ethiopia" }, #{ name: "Process", value: "Natural, washed" },
            #{ name: "Grown at", value: "1,200 to 1,900 m" }, #{ name: "Roast", value: "Medium" },
        ], under: "Facts", hint: "Up to six, two to a row" },
        #{ id: "cup_name", name: "Cup", kind: "text", value: "Cup", under: "Prices" },
        #{ id: "cup", name: "Price of a cup", kind: "text", value: "4.50", under: "Prices" },
        #{ id: "bag_name", name: "Bag or bottle", kind: "text", value: "250 g bag", under: "Prices" },
        #{ id: "bag", name: "Price of a bag", kind: "text", value: "19.00", under: "Prices" },
        #{ id: "mark", name: "Mark", kind: "art", under: "Pictures", hint: "A logo, small at the top" },
        #{ id: "one_ink", name: "Mark in one ink", kind: "toggle", value: true, under: "Pictures" },
        #{ id: "picture", name: "Picture", kind: "art", under: "Pictures", hint: "Across the top of the card" },
        #{ id: "tall_pic", name: "Picture's height", kind: "number", min: 15, max: 50, value: 34, unit: "%", under: "Pictures" },
        #{ id: "size", name: "Size", kind: "choice", value: "sheet", under: "Card", of: [
            #{ id: "sheet", name: "As the sheet" }, #{ id: "a6", name: "A6, 105 × 148" }, #{ id: "card46", name: "4 × 6 in" }, #{ id: "tall", name: "Tall, 99 × 210" }, #{ id: "square", name: "Square, 110" }, #{ id: "tag", name: "Small tag, 55 × 85" },
        ] },
        #{ id: "align", name: "Words stand", kind: "choice", of: [#{ id: "left", name: "Left" }, #{ id: "center", name: "Centred" }], under: "Card" },
        #{ id: "block", name: "Colour behind the name", kind: "toggle", value: false, under: "Card" },
        #{ id: "frame", name: "Line round the card", kind: "toggle", value: false, under: "Card" },
        #{ id: "margin", name: "Margin", kind: "number", min: 4, max: 16, step: 0.5, value: 8.5, unit: "%", under: "Card" },
        #{ id: "corner", name: "Corners", kind: "number", min: 0, max: 12, step: 0.5, value: 0, unit: "mm", under: "Card" },
        #{ id: "hole", name: "Hole for a string", kind: "toggle", value: false, under: "Card" },
        #{ id: "font", name: "Font", kind: "text", value: "Hanken Grotesk", under: "Type", hint: "Any font this computer has. Another than Hanken Grotesk is given a little more room." },
        #{ id: "type", name: "Type size", kind: "number", min: 60, max: 140, value: 100, unit: "%", under: "Type", hint: "The largest it is set: smaller where the words need it" },
        #{ id: "big", name: "Name's size", kind: "number", min: 60, max: 180, value: 100, unit: "%", under: "Type" },
        #{ id: "weight", name: "Name's weight", kind: "number", min: 200, max: 900, step: 50, value: 700, under: "Type" },
        #{ id: "caps", name: "Name in capitals", kind: "toggle", value: false, under: "Type" },
        #{ id: "slant", name: "Flavour in italics", kind: "toggle", value: false, under: "Type" },
        #{ id: "ink", name: "Ink", kind: "color", value: "#2a211b", under: "Colours" },
        #{ id: "ground", name: "Card", kind: "color", value: "#f6f1e7", under: "Colours" },
        #{ id: "accent", name: "Colour", kind: "color", value: "#a8512b", under: "Colours" },
    ],
    looks: [
        #{ name: "Coffee", set: #{} },
        #{ name: "Matcha", set: #{
            name: "Iced matcha", kind: "First harvest, stone milled", taste: "Sweet grass, cream and white peach", size: "a6", block: true, weight: 500, big: 120,
            ink: "#1f2d1f", ground: "#f3f5ea", accent: "#5b7d3a", cup_name: "Glass", cup: "6.00", bag_name: "30 g tin", bag: "24.00",
            facts: [#{ name: "Country", value: "Japan" }, #{ name: "Shaded", value: "Twenty days" }, #{ name: "Leaf", value: "Okumidori" }, #{ name: "Whisked with", value: "Oat or whole milk" }],
        } },
        #{ name: "Wine", set: #{
            name: "Red, by the glass", kind: "Gamay, 2024", taste_name: "In the glass", taste: "Sour cherry, violets and a clean stony finish", size: "tall", align: "center", weight: 350, big: 135, slant: true, frame: true,
            ink: "#43121f", ground: "#faf5f0", accent: "#8c2239", cup_name: "Glass", cup: "12", bag_name: "Bottle", bag: "54",
            facts: [#{ name: "Country", value: "France" }, #{ name: "Soil", value: "Granite" }, #{ name: "Alcohol", value: "12.5%" }, #{ name: "Serve", value: "Lightly chilled" }, #{ name: "Farmed", value: "Organic" }, #{ name: "Drink with", value: "Roast chicken" }],
        } },
        #{ name: "Small tag", set: #{
            name: "Filter of the week", kind: "Washed Ethiopia", taste_name: "", taste: "Bergamot, apricot, honey", size: "tag", hole: true, corner: 3, weight: 750, big: 115,
            ink: "#17233f", ground: "#e9eef7", accent: "#325bb4", cup_name: "Cup", cup: "5", bag_name: "Bag", bag: "21", facts: [],
        } },
        #{ name: "Night", set: #{
            name: "Cold brew", kind: "Steeped for eighteen hours", taste: "Dark chocolate, cherry and a long, sweet finish", size: "square", caps: true, weight: 800, big: 130,
            ink: "#f3ead9", ground: "#1d1b19", accent: "#e0a24a", cup_name: "Glass", cup: "5.50", bag_name: "Bottle, 1 l", bag: "18.00",
            facts: [#{ name: "Served", value: "Over one large ice cube" }, #{ name: "Keeps", value: "Ten days, cold" }],
        } },
    ],
} }

// What stops at a line of its own when a piece of it was cut.
fn cut_said(dial) {
    let of = #{ name: "the name", kind: "the line under the name", taste: "the flavour", taste_name: "the words above the flavour", facts: "a fact", cup: "the price of a cup", cup_name: "a price's name", bag: "the price of a bag", bag_name: "a price's name" };
    say("Cut short to fit: " + (of[dial.split(".")[0]] ?? dial) + ".");
}

fn draw(p) {
    p = typed(p);
    let sheet = SIZES[p.size] ?? [p.w, p.h];
    let c = #{ w: sheet[0], h: sheet[1], facts: [] };
    // sizes follow the card's width, a small card's a little less, so its small print can still be read
    let side = least(c.w, c.h * 0.75);
    c.u = side / 100.0 * (100.0 / side) ** 0.3;
    c.m = side * p.margin / 100.0;
    // a line round the card asks for more air inside it
    c.v = c.m * if p.frame { 1.3 } else { 1.0 };
    c.room = c.w - c.m * 2.0;
    c.least = least(1.6, side * 0.03);
    c.hair = most_of(0.1, 0.22 * c.u);
    for i in 0..p.facts.len { if c.facts.len < 6 && cell(p.facts[i], "value") != "" { c.facts.push(#{ name: cell(p.facts[i], "name"), value: cell(p.facts[i], "value"), row: i }); } }
    let given = c.facts.len;
    // every function gets its own copy of what it is given: not a whole table each time
    p.facts = [];

    p.trying = true;
    // the largest size at which it all goes in. A card with few words is set larger than asked, while it keeps some air
    let full = p.type / 100.0;
    let room = c.h * 0.84;
    let lo = full; let k = full * 1.3;
    if laid(p, c, full, given, 4).need > room { room = c.h; lo = full * 0.5; k = full; }
    let set = laid(p, c, k, given, 4);
    if set.need > room {
        for i in 0..6 { let mid = (lo + k) / 2.0; if laid(p, c, mid, given, 4).need > room { k = mid; } else { lo = mid; } }
        k = lo;
        set = laid(p, c, k, given, 4);
    }
    // still too much: fewer lines of flavour, then fewer facts, then the name and its price alone; no more than it takes
    let facts = given;
    let lines = 4;
    if set.need > c.h {
        let steps = [];
        for l in [3, 2, 1] { steps.push([l, given]); }
        for f in 1..=given { steps.push([1, given - f]); }
        steps.push([0, 0]);
        let a = -1; let b = steps.len - 1;
        while b - a > 1 { let mid = (a + b) / 2; if laid(p, c, k, steps[mid][1], steps[mid][0]).need > c.h { a = mid; } else { b = mid; } }
        lines = steps[b][0]; facts = steps[b][1];
    }
    p.trying = false;
    set = laid(p, c, k, facts, lines);
    if k < full - 0.001 { say("The type was made smaller so everything fits."); }
    if facts < given { say("" + (given - facts) + (if given - facts == 1 { " fact was" } else { " facts were" }) + " left out: there wasn't room."); }
    if lines == 0 { say("The flavour was left out: there wasn't room."); }

    let out = [window(0, 0, c.w, c.h, [rect(0, 0, c.w, c.h).fill(p.ground).job("skip").named("Card")] + set.back).radius(p.corner).named("Ground")];
    out.lay(set.head, set.top);
    // centred words stand in the middle of the air they have
    out.lay(set.body, set.under + if p.align == "center" { (c.h - set.need) * 0.45 } else { 0.0 });
    out.lay(set.facts, c.h - set.foot_h - tall(set.facts));
    out.lay(set.foot, c.h - c.v - tall(set.foot));
    let edge = rect(0, 0, c.w, c.h).radius(p.corner);
    if p.frame {
        let inset = c.m * 0.42;
        out.push(rect(inset, inset, c.w - inset * 2.0, c.h - inset * 2.0).radius(most_of(0.0, p.corner - inset)).line(p.accent, c.hair).named("Line round"));
    }
    if p.hole { out.push(circle(c.w / 2.0, set.hole.y, set.hole.r).fill("#ffffff").line(blend(p.ground, p.ink, 0.4), 0.1).job("cut").named("Hole")); }
    out.push(edge.line(blend(p.ground, p.ink, 0.25), 0.1).inside().job("cut").named("Edge"));
    #{ shapes: out, w: c.w, h: c.h }
}

// The card set at one size of type: its stacks, and how tall it all is.
fn laid(p, c, k, facts, lines) {
    let u = c.u * k;
    let align = p.align;
    let x = c.m;
    let small = most_of(c.least, 2.75 * u);
    let label = #{ weight: 700, color: p.accent, track: 0.02, align: align };
    let value = #{ weight: 400, color: p.ink, align: align, lead: 1.28 };
    let set = #{ hole: #{ r: least(2.5, c.w * 0.045), y: 0.0 } };
    set.hole.y = set.hole.r + most_of(2.0, c.m * 0.4);
    let back = [];

    let y = c.v;
    if p.hole { y = most_of(y, set.hole.y + set.hole.r + c.m * 0.6); }
    let pic = 0.0;
    if type_of(p.picture) != "()" {
        pic = c.h * p.tall_pic / 100.0;
        // inside the line round the card, where there is one
        let edge = if p.frame { c.m * 0.42 } else { 0.0 };
        back.push(p.picture.shape.into(edge, edge, c.w - edge * 2.0, pic - edge, "cover").named("Picture").edits("picture"));
        y = pic + c.m;
    }
    let on = if p.block { ink_on(p.accent) } else { p.ink };
    let mark = mark_in(p, x, c.room, 9.0 * u, if p.block { on } else { p.accent }, align, 5.0 * u);
    let name = #{ weight: p.weight, color: on, caps: p.caps, track: if p.caps { 0.03 } else { -0.015 }, lead: if p.caps { 1.02 } else { 1.06 }, align: align, hang: true };
    let max = 11.5 * u * p.big / 100.0;
    set.head = there([
        mark,
        type_block(p, set_in(p, tidy(p.name), name, c.room, max, max * 0.5, 3), name, x, c.room, "name", 5.2 * u),
        { let t = #{ weight: 400, color: if p.block { blend(p.accent, on, 0.88) } else { p.ink }, align: align }; type_block(p, set_in(p, tidy(p.kind), t, c.room, 4.3 * u, small, 2), t, x, c.room, "kind", 5.0 * u) },
        if p.block || align != "center" { () } else { solid(0.0, 0.0, [hairline(c.w / 2.0 - 6.0 * u, 0, 12.0 * u, p.accent, c.hair * 2.0)]) },
    ]);
    set.top = y;
    y += tall(set.head);
    if p.block {
        y += c.m;
        back.push(rect(0, pic, c.w, y - pic).fill(p.accent).named("Colour").edits("accent"));
        y += c.m * 0.95;
    } else { y += 5.2 * u; }
    set.back = back;

    let said = value + #{ italic: p.slant };
    set.body = if lines == 0 || tidy(p.taste) == "" { [] } else { there([
        if p.block || align == "center" { () } else { solid(0.0, 5.0 * u, [hairline(x, 0, c.room, p.ink, c.hair)]) },
        type_block(p, set_in(p, tidy(p.taste_name), label, c.room, small, small, 1), label, x, c.room, "taste_name", 3.1 * u),
        type_block(p, set_in(p, tidy(p.taste), said, c.room, most_of(5.0 * u, small * 1.2), most_of(c.least, 3.6 * u), lines), said, x, c.room, "taste", 0.0),
    ]) };
    set.under = y;
    y += tall(set.body);

    // the facts, two to a row, each row under its own line
    let gap = 5.0 * u;
    let half = (c.room - gap) / 2.0;
    let rows = [];
    for i in range(0, facts, 2) {
        let pair = [];
        for j in 0..2 {
            if i + j >= facts { continue; }
            let f = c.facts[i + j];
            let across = if i + 1 >= facts && align == "center" { c.room } else { half };
            let at_x = x + j * (half + gap);
            pair.push(one_of([
                type_block(p, set_in(p, f.name, label, across, small, small * 0.8, 1), label, at_x, across, "facts." + f.row + ".name", 2.1 * u),
                type_block(p, set_in(p, f.value, value, across, most_of(3.9 * u, small * 1.12), most_of(c.least, 3.0 * u), 3), value, at_x, across, "facts." + f.row + ".value", 0.0),
            ], 0.0));
        }
        rows.push(solid(0.0, 3.2 * u, [hairline(x, 0, c.room, blend(p.ground, p.ink, 0.3), c.hair * 0.8)]));
        let row = beside(pair, 3.6 * u, false);
        rows.push(row);
    }
    set.facts = rows;

    // the prices: one size for both, on one baseline
    let prices = [];
    let both = tidy(p.cup) != "" && tidy(p.bag) != "";
    let each = if both { half } else { c.room };
    let price = #{ weight: 650, color: p.ink, align: align, hang: true };
    let size = 8.0 * u;
    for said in [tidy(p.cup), tidy(p.bag)] { if said != "" { size = least(size, set_in(p, said, price, each, size, most_of(c.least, 3.6 * u), 1).size); } }
    for i in 0..2 {
        let id = ["cup", "bag"][i];
        let said = tidy(p[id]);
        if said == "" { continue; }
        let side = if both && i == 1 && align == "left" { "right" } else { align };
        let at_x = x + if both && i == 1 { half + gap } else { 0.0 };
        let price = price + #{ align: side };
        let label = label + #{ align: side };
        prices.push(one_of([
            type_block(p, set_in(p, tidy(p[id + "_name"]), label, each, small, small * 0.8, 1), label, at_x, each, id + "_name", 2.6 * u),
            type_block(p, set_in(p, said, price, each, size, size, 1), price, at_x, each, id, 0.0),
        ], 0.0));
    }
    set.foot = if prices.len == 0 { [] } else { [solid(0.0, 3.8 * u, [hairline(x, 0, c.room, p.ink, c.hair)]), beside(prices, 0.0, true)] };
    set.foot_h = c.v + if prices.len == 0 { 0.0 } else { tall(set.foot) + 4.6 * u };
    set.need = y + tall(set.facts) + set.foot_h + if rows.len > 0 { 5.0 * u } else { 1.5 * u };
    set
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
