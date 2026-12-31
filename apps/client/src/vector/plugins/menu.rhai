// Menu: from a handful of drinks to a whole evening, set as a list in columns that balance themselves, as tasting cards, or
// as cards to cut. The type is the largest that fits; what can't fit is said, never printed over something else.

// the most lines one menu takes: what the engine lets a script hold
const MOST = 160;
// sheets in millimetres; the posts are 1080 pixels across at 150 to the inch
const SHEETS = #{ a5: [148.0, 210.0], a4: [210.0, 297.0], letter: [215.9, 279.4], tabloid: [279.4, 431.8], square: [182.88, 182.88], portrait: [182.88, 228.6] };

const FOOD = [
    #{ section: "Coffee", name: "Espresso", about: "Two shots, short and sweet", price: "3.5" },
    #{ section: "", name: "Flat white", about: "Double shot, silky milk", price: "4.5" },
    #{ section: "", name: "Filter of the day", about: "Ask what is on the bar", price: "4" },
    #{ section: "", name: "Iced latte", about: "Over one big cube", price: "5", tag: "Oat +1" },
    #{ section: "", name: "Cold brew", about: "Eighteen hours, black", price: "5" },
    #{ section: "Tea and matcha", name: "Matcha latte", about: "Whisked to order, hot or iced", price: "6", tag: "New" },
    #{ section: "", name: "Breakfast tea", about: "A pot for one", price: "4" },
    #{ section: "", name: "Mint and lemon", about: "Fresh leaves, honey on the side", price: "4" },
    #{ section: "To eat", name: "Toast and jam", about: "Sourdough, salted butter, plum jam", price: "7" },
    #{ section: "", name: "Eggs on greens", about: "Two soft eggs, chilli oil, yoghurt", price: "14" },
    #{ section: "", name: "Grain bowl", about: "Barley, roast roots, seeds, herbs", price: "15", tag: "Vegan" },
    #{ section: "", name: "Cheese toastie", about: "Three cheeses, pickles, mustard", price: "12" },
    #{ section: "Sweet", name: "Lemon slice", about: "Sharp, with a thick top", price: "5" },
    #{ section: "", name: "Seeded cookie", about: "Dark chocolate, sea salt", price: "4.5" },
    #{ section: "", name: "Carrot cake", about: "Walnuts, brown butter", price: "6.5" },
];
const WINE = [
    #{ section: "Bubbles", name: "House sparkling", about: "Green apple, toast, a fine bead", price: "11 / 48" },
    #{ section: "", name: "Pink fizz", about: "Wild strawberry, dry", price: "12 / 54" },
    #{ section: "White", name: "Coastal white", about: "Lemon, salt, wet stone", price: "10 / 42" },
    #{ section: "", name: "Hillside white", about: "Pear, almond, a round middle", price: "12 / 52" },
    #{ section: "", name: "Skin contact", about: "Apricot, tea, a little grip", price: "13 / 58", tag: "New" },
    #{ section: "Red", name: "Village red", about: "Sour cherry, violets, very light", price: "11 / 46" },
    #{ section: "", name: "Old vines", about: "Black plum, dried herbs, long", price: "14 / 62" },
    #{ section: "", name: "Mountain red", about: "Blackberry, pepper, iron", price: "13 / 56" },
];
const POSTER = [
    #{ section: "All day", name: "Flat white", about: "Double shot, silky milk", price: "4.5" },
    #{ section: "", name: "Filter of the day", about: "Ask what is on the bar", price: "4" },
    #{ section: "", name: "Iced matcha", about: "Whisked to order", price: "6" },
    #{ section: "Until three", name: "Eggs on greens", about: "Chilli oil, yoghurt", price: "14" },
    #{ section: "", name: "Cheese toastie", about: "Three cheeses, pickles, mustard", price: "12" },
    #{ section: "", name: "Lemon slice", about: "Sharp, with a thick top", price: "5" },
];
const FLIGHT = [
    #{ section: "Three ways with one coffee", name: "Washed", about: "Bergamot, lemon curd, black tea", price: "5" },
    #{ section: "", name: "Honey", about: "Apricot, almond, soft and round", price: "5" },
    #{ section: "", name: "Natural", about: "Strawberry, cocoa, a winey finish", price: "6" },
];

fn about() { #{
    name: "Menu", version: 1, kind: "make", shelf: "Menus", by: "Foundation",
    about: "Menus from your own lines or a table on the grid: boards, pages, posters, tasting cards, and cards to cut.",
    mark: "M3.5 1.5h9v13h-9zM5.5 4.5h5M5.5 7.5h3M10 7.5h.5M5.5 9.5h3M10 9.5h.5M5.5 11.5h3M10 11.5h.5",
    size: #{ w: 210, h: 297, mm: true },
    dials: [
        #{ id: "items", name: "Lines", kind: "rows", of: [#{ id: "section", name: "Section" }, #{ id: "name", name: "Name" }, #{ id: "about", name: "About" }, #{ id: "price", name: "Price" }, #{ id: "tag", name: "Tag" }], value: FOOD, under: "On the menu", hint: "An empty section is the one above. Two prices: 11 / 48. A section with words but no name sets them under its heading" },
        #{ id: "title", name: "Title", kind: "text", value: "Corner", under: "On the menu" },
        #{ id: "sub", name: "Under the title", kind: "text", value: "Coffee, food and something sweet", under: "On the menu" },
        #{ id: "note", name: "At the foot", kind: "text", value: "Tell us what you can't eat. Oat milk is on the house.", lines: 2, under: "On the menu" },

        #{ id: "how", name: "Template", kind: "choice", under: "Layout", of: [#{ id: "list", name: "List" }, #{ id: "mixed", name: "List and tasting cards" }, #{ id: "cards", name: "Tasting cards" }, #{ id: "cut", name: "Cards to cut" }] },
        #{ id: "size", name: "Size", kind: "choice", value: "sheet", under: "Layout", of: [#{ id: "sheet", name: "As the sheet" }, #{ id: "a5", name: "A5" }, #{ id: "a4", name: "A4" }, #{ id: "letter", name: "Letter" }, #{ id: "tabloid", name: "Tabloid board, 11 × 17 in" }, #{ id: "square", name: "Square post" }, #{ id: "portrait", name: "Portrait post" }] },
        #{ id: "side", name: "On its side", kind: "toggle", value: false, under: "Layout", when: #{ id: "size", any: ["a5", "a4", "letter", "tabloid"] } },
        #{ id: "head", name: "Heading", kind: "choice", under: "Layout", of: [#{ id: "left", name: "At the left" }, #{ id: "center", name: "Centred" }, #{ id: "wide", name: "The whole width" }, #{ id: "beside", name: "Down the side" }, #{ id: "none", name: "None" }], when: #{ id: "how", any: ["list", "mixed", "cards"] } },
        #{ id: "columns", name: "Columns", kind: "choice", under: "Layout", of: [#{ id: "auto", name: "As fits best" }, #{ id: "1", name: "One" }, #{ id: "2", name: "Two" }, #{ id: "3", name: "Three" }], when: #{ id: "how", any: ["list", "mixed"] } },
        #{ id: "across", name: "Cards across", kind: "number", min: 0, max: 6, value: 0, under: "Layout", hint: "0: as fits best", when: #{ id: "how", any: ["mixed", "cards"] } },
        #{ id: "rings", name: "A ring to stand the glass on", kind: "toggle", value: false, under: "Layout", when: #{ id: "how", any: ["mixed", "cards"] } },
        #{ id: "margin", name: "Margin", kind: "number", min: 2, max: 14, step: 0.5, value: 7, unit: "%", under: "Layout" },
        #{ id: "air", name: "Air", kind: "number", min: 50, max: 200, step: 5, value: 100, unit: "%", under: "Layout" },
        #{ id: "col_line", name: "Line between columns", kind: "toggle", value: false, under: "Layout" },
        #{ id: "row_line", name: "Line under each", kind: "toggle", value: false, under: "Layout" },

        #{ id: "cut_w", name: "Card's width", kind: "number", min: 30, max: 200, value: 90, unit: "mm", under: "Cards to cut", when: #{ id: "how", any: ["cut"] } },
        #{ id: "cut_h", name: "Card's height", kind: "number", min: 20, max: 150, value: 50, unit: "mm", under: "Cards to cut", when: #{ id: "how", any: ["cut"] } },
        #{ id: "cut_gap", name: "Between cards", kind: "number", min: 0, max: 20, step: 0.5, value: 4, unit: "mm", under: "Cards to cut", when: #{ id: "how", any: ["cut"] } },
        #{ id: "cut_corner", name: "Corners", kind: "number", min: 0, max: 15, step: 0.5, value: 3, unit: "mm", under: "Cards to cut", when: #{ id: "how", any: ["cut"] } },
        #{ id: "cut_sheet", name: "Which sheet", kind: "number", min: 1, max: 40, value: 1, under: "Cards to cut", hint: "More cards than one sheet holds go on the next", when: #{ id: "how", any: ["cut"] } },

        #{ id: "font", name: "Font", kind: "text", value: "Hanken Grotesk", under: "Type", hint: "Any font this computer has. Another than Hanken Grotesk is given a little more room." },
        #{ id: "fit", name: "As large as fits", kind: "toggle", value: true, under: "Type" },
        #{ id: "type", name: "Type size", kind: "number", min: 5, max: 60, step: 0.5, value: 12, unit: "pt", under: "Type", when: #{ id: "fit", any: [false] } },
        #{ id: "title_size", name: "Title's size", kind: "number", min: 40, max: 250, step: 5, value: 100, unit: "%", under: "Type" },
        #{ id: "contrast", name: "Hierarchy", kind: "number", min: 0, max: 100, step: 5, value: 45, unit: "%", under: "Type", hint: "How far the descriptions step down from the names" },
        #{ id: "weight", name: "Names' weight", kind: "number", min: 300, max: 900, step: 50, value: 650, under: "Type" },
        #{ id: "caps", name: "Names in capitals", kind: "toggle", value: false, under: "Type" },
        #{ id: "about_caps", name: "Descriptions", kind: "choice", under: "Type", of: [#{ id: "typed", name: "As typed" }, #{ id: "sentence", name: "As a sentence" }, #{ id: "caps", name: "Capitals" }] },
        #{ id: "about_lines", name: "Lines to a description", kind: "number", min: 0, max: 6, value: 2, under: "Type", hint: "The most. 0 leaves them out" },
        #{ id: "sections", name: "Section headings", kind: "choice", under: "Type", of: [#{ id: "small", name: "Small capitals" }, #{ id: "large", name: "Large" }, #{ id: "bar", name: "On a bar of colour" }] },

        #{ id: "price_style", name: "Prices", kind: "choice", under: "Prices", of: [#{ id: "typed", name: "As typed" }, #{ id: "short", name: "4.5" }, #{ id: "plain", name: "4.50" }, #{ id: "sign", name: "With a sign, $4.50" }] },
        #{ id: "sign", name: "Sign", kind: "text", value: "$", under: "Prices", when: #{ id: "price_style", any: ["sign"] } },
        #{ id: "price_at", name: "They stand", kind: "choice", under: "Prices", of: [#{ id: "edge", name: "At the edge" }, #{ id: "dots", name: "At the edge, dotted" }, #{ id: "after", name: "After the name" }] },

        #{ id: "ink", name: "Ink", kind: "color", value: "#26231f", under: "Colours" },
        #{ id: "ground", name: "Ground", kind: "color", value: "#faf6ee", under: "Colours" },
        #{ id: "accent", name: "Colour", kind: "color", value: "#b4532a", under: "Colours" },
        #{ id: "pattern", name: "Pattern behind", kind: "choice", under: "Colours", of: [#{ id: "none", name: "None" }, #{ id: "dots", name: "Dots" }, #{ id: "stripes", name: "Stripes" }, #{ id: "check", name: "Check" }, #{ id: "scallops", name: "Scallops" }] },
        #{ id: "strength", name: "Its strength", kind: "number", min: 2, max: 30, value: 9, unit: "%", under: "Colours", when: #{ id: "pattern", any: ["dots", "stripes", "check", "scallops"] } },
        #{ id: "repeat", name: "Its size", kind: "number", min: 4, max: 60, value: 12, unit: "mm", under: "Colours", when: #{ id: "pattern", any: ["dots", "stripes", "check", "scallops"] } },

        #{ id: "mark", name: "Mark", kind: "art", under: "Pictures" },
        #{ id: "one_ink", name: "Mark in one ink", kind: "toggle", value: true, under: "Pictures" },
        #{ id: "picture", name: "Picture", kind: "art", under: "Pictures", hint: "Across the top, in the side, or at the left of each card to cut" },
        #{ id: "pic_h", name: "Picture's height", kind: "number", min: 10, max: 45, value: 20, unit: "%", under: "Pictures", when: #{ id: "how", any: ["list", "mixed", "cards"] } },
    ],
    looks: [
        #{ name: "Counter board", set: #{ items: FOOD.extract(0, 8) + FOOD.extract(12, 3) + FOOD.extract(8, 4), how: "list", size: "tabloid", side: true, head: "left", ground: "#1f2a26", ink: "#f4ecdc", accent: "#e6a756", columns: "3", sections: "small", contrast: 40, weight: 700, margin: 6, air: 85 } },
        #{ name: "Wide list", set: #{ how: "list", size: "a4", side: true, head: "beside", columns: "2", col_line: true, sections: "large", ground: "#f3f1ec", ink: "#1e1f24", accent: "#325bb4", price_style: "short", weight: 600 } },
        #{ name: "Printed page", set: #{ how: "list", size: "a4", head: "center", columns: "2", col_line: true, sections: "small", price_style: "plain", items: FOOD + WINE, sub: "Coffee in the morning, wine by the evening", contrast: 55, about_lines: 2 } },
        #{ name: "Poster", set: #{ how: "list", size: "tabloid", head: "wide", title: "Corner", columns: "1", sections: "bar", ground: "#e4572e", ink: "#241512", accent: "#241512", caps: true, weight: 800, contrast: 50, price_at: "edge", items: POSTER, air: 82, about_lines: 1, sub: "A small menu, made well", note: "Open every day, eight till late." } },
        #{ name: "List and tasting cards", set: #{ how: "mixed", size: "letter", side: true, head: "left", title: "By the glass", sub: "Small pours and whole bottles", note: "Two prices: the glass, then the bottle.", items: WINE, columns: "1", across: 3, col_line: true, ground: "#fbf6f1", ink: "#35131d", accent: "#8c2239", sections: "small" } },
        #{ name: "Tasting flight", set: #{ how: "cards", size: "a4", side: true, head: "center", rings: true, title: "The flight", sub: "One farm, one harvest, three ways of drying", note: "Start at the left. Go back to the first when it has cooled.", items: FLIGHT, ground: "#f6f2e9", ink: "#22302c", accent: "#2c5f56" } },
        #{ name: "Table card", set: #{ how: "list", size: "a5", head: "center", title: "Wine", sub: "By the glass and the bottle", note: "Ask for a taste first.", items: WINE, columns: "1", price_at: "dots", sections: "small", ground: "#faf6ee", ink: "#33131c", accent: "#8c2239", pattern: "scallops", strength: 7, repeat: 14 } },
        #{ name: "Cards to cut", set: #{ how: "cut", size: "a4", ground: "#fbf8f1", ink: "#26231f", accent: "#b4532a", items: FOOD.filter(|r| r.section != "Sweet"), price_style: "short", margin: 4 } },
        #{ name: "Square post", set: #{ how: "list", size: "square", head: "wide", title: "This week", sub: "On the counter until Sunday", note: "", columns: "1", sections: "small", items: [#{ section: "", name: "Plum cake", about: "Brown sugar, thick cream", price: "7" }, #{ section: "", name: "Iced matcha", about: "With white peach", price: "7" }, #{ section: "", name: "Tomato toast", about: "Good oil, flaky salt", price: "9" }], ground: "#f4d35e", ink: "#1d1d1b", accent: "#c8452f", price_style: "short", pattern: "check", strength: 8, repeat: 16, weight: 700 } },
    ],
} }

fn cut_said(dial) {
    let of = #{ title: "the title", sub: "the line under the title", note: "the words at the foot" };
    say("Cut short to fit: " + (of[dial.split(".")[0]] ?? "some of a line's words") + ".");
}

fn draw(p) {
    p = typed(p);
    let sheet = SHEETS[p.size];
    let c = #{ w: p.w, h: p.h };
    if type_of(sheet) != "()" { let turned = p.side && p.size != "square" && p.size != "portrait"; c.w = sheet[if turned { 1 } else { 0 }]; c.h = sheet[if turned { 0 } else { 1 }]; }
    let side = least(c.w, c.h);
    c.side = side;
    c.m = most_of(side * p.margin / 100.0, 1.0);
    c.hair = most_of(0.1, side * 0.0011);
    // the smallest type here: names just over five points, less only on a very small sheet
    c.least = least(1.95, side * 0.03);
    let sections = read_lines(p);
    // every function gets its own copy of what it is given: not all the lines each time
    p.items = [];
    let out = [rect(0, 0, c.w, c.h).fill(p.ground).job("skip").named("Ground")];
    out += pattern(p, c);
    if p.how == "cut" { out += cards_to_cut(p, c, sections); return #{ shapes: out, w: c.w, h: c.h }; }

    let lines = 0;
    for s in sections { lines += s.lines.len; }
    let top = heading(p, c, lines);
    out += top.art;
    let area = top.area;
    if p.how == "mixed" && sections.len > 1 {
        let last = sections.pop();
        let gap = c.m * 1.15;
        let a = area; let b = area;
        if area.w > area.h * 0.95 {
            let share = 0.44;
            a = area + #{ w: (area.w - gap) * share };
            b = area + #{ x: area.x + a.w + gap, w: (area.w - gap) * (1.0 - share) };
            if p.col_line { out.push(line(a.x + a.w + gap / 2.0, area.y, a.x + a.w + gap / 2.0, area.y + area.h).line(blend(p.ground, p.ink, 0.35), c.hair).named("Hairline")); }
        } else {
            a = area + #{ h: (area.h - gap) * 0.55 };
            b = area + #{ y: area.y + a.h + gap, h: (area.h - gap) * 0.45 };
        }
        out += list(p, c, sections, a);
        out += tasting(p, c, [last], b, true);
    } else if p.how == "list" { out += list(p, c, sections, area); } else { out += tasting(p, c, sections, area, false); }
    #{ shapes: out, w: c.w, h: c.h }
}

// ---------- the lines

fn price_of(p, said) {
    if p.price_style == "typed" { return said; }
    let digits = "";
    for ch in said.chars() {
        if "0123456789.".contains(ch) { digits += ch; } else if !"$€£¥ ".contains(ch) && !p.sign.contains(ch) { return said; }
    }
    if digits == "" || digits == "." || digits.split(".").len > 2 || digits.len > 9 { return said; }
    let cents = (parse_float(digits) * 100.0).round().to_int();
    let whole = "" + cents / 100;
    let rest = "" + cents % 100;
    if rest.len == 1 { rest = "0" + rest; }
    if p.price_style == "short" { return if rest == "00" { whole } else if rest[1] == '0' { whole + "." + rest[0] } else { whole + "." + rest }; }
    (if p.price_style == "sign" { tidy(p.sign) } else { "" }) + whole + "." + rest
}
fn sentence(s) { if s.len < 2 { return s.to_upper(); } s.sub_string(0, 1).to_upper() + s.sub_string(1).to_lower() }

// The rows as sections of lines, each piece measured once (at size 1), so trying a size costs only sums.
fn read_lines(p) {
    let all = [];
    let looks = looks_of(p);
    let taken = 0;
    for i in 0..p.items.len {
        let r = p.items[i];
        let section = cell(r, "section");
        let name = cell(r, "name");
        let about = cell(r, "about");
        let price = cell(r, "price");
        if all.len == 0 || (section != "" && section != all[all.len - 1].said) { all.push(#{ said: section, row: i, name: measured(p, section, looks.section, 2), note: (), lines: [], prices: [] }); }
        if name == "" && price == "" {
            if about != "" { let last = all.len - 1; all[last].note = measured(p, about, looks.about, 3) + #{ row: i }; }
            continue;
        }
        if p.about_caps == "sentence" { about = sentence(about); }
        let parts = [];
        for part in price.split("/") { let part = price_of(p, tidy(part)); parts.push(#{ said: part, w: if part == "" { 0.0 } else { width(p, part, looks.price, 1.0) } }); }
        let tag = cell(r, "tag");
        taken += 1;
        if taken > MOST { break; }
        let last = all.len - 1;
        all[last].lines.push(#{ row: i, name: measured(p, name, looks.name, 3), about: measured(p, about, looks.about, 6), prices: parts, tag: tag, tag_w: if tag == "" { 0.0 } else { width(p, tag, looks.tag, 1.0) } });
    }
    if taken > MOST { say("Only the first " + MOST + " lines are set: more than that is more than one menu holds."); }
    let kept = [];
    for s in all { if s.lines.len > 0 { kept.push(s); } }
    kept
}
fn looks_of(p) { #{
    name: #{ weight: p.weight, color: p.ink, caps: p.caps, track: if p.caps { 0.03 } else { -0.005 }, lead: 1.16 },
    about: #{ weight: 400, color: blend(p.ink, p.ground, 0.22), caps: p.about_caps == "caps", track: if p.about_caps == "caps" { 0.05 } else { 0.0 }, lead: 1.32 },
    price: #{ weight: clamp(p.weight - 100, 400, 900), color: p.ink },
    tag: #{ weight: 750, color: p.accent, caps: true, track: 0.06 },
    section: if p.sections == "large" { #{ weight: 650, color: p.accent, track: -0.015, lead: 1.08 } } else { #{ weight: 750, color: if p.sections == "bar" { p.ground } else { p.accent }, caps: true, track: 0.1, lead: 1.2 } },
} }

// Words with their widths at size 1. Words past what `most` lines could ever hold are left off here: a description of a
// thousand words is cut either way.
fn measured(p, said, t, most) {
    let m = #{ words: [], w: [], gap: 0.0, all: 0.0, broke: false };
    if said == "" { return m; }
    let one = at(p, t, 1.0);
    m.gap = (wide(" ", one) + (t.track ?? 0.0) * 2.0) * p.slack;
    for w in said.split() {
        if m.words.len >= most * 16 { m.broke = true; break; }
        let got = wide(w, one) * p.slack * 1.002;
        m.words.push(w);
        m.w.push(got);
        m.all += got + m.gap;
    }
    m.all -= m.gap;
    m
}
// How many lines they take in a room of `per` sizes, counting no further than one past `most`. (Called on the words, as
// what a list of lines goes through many times is: a script's function gets its own copy of anything else it is given.)
fn count(per, most) {
    if this.words.len == 0 { return 0; }
    if this.all <= per && !this.broke { return 1; }
    // too many by their length alone
    if this.all > per * most { return most + 1; }
    let n = 1;
    let x = 0.0;
    let gap = this.gap;
    for w in this.w {
        if x > 0.0 && x + gap + w <= per { x += gap + w; } else {
            if x > 0.0 { n += 1; }
            // a word wider than the room is broken: at most into so many
            if w > per { n += (w / most_of(per * 0.98 - 1.1, 0.5)).floor().to_int(); x = per; } else { x = w; }
            if n > most { return n; }
        }
    }
    if this.broke { most + 1 } else { n }
}
// The lines themselves, at most so many, the last with an ellipsis where words were left over.
fn lines_in(p, t, per, most) {
    let n = this.count(per, most);
    // no last line of one short word, where a slightly narrower setting takes no more lines
    let room = per;
    if n > 1 && n <= most { for k in [0.94, 0.88, 0.82] { if this.count(per * k, most) == n && this.last_in(per * k) > this.last_in(room) && this.last_in(room) < per * 0.3 { room = per * k; } } }
    let out = [];
    let s = "";
    let x = 0.0;
    for i in 0..this.w.len {
        let w = this.w[i];
        if s != "" && x + this.gap + w <= room { s += " " + this.words[i]; x += this.gap + w; continue; }
        if s != "" { out.push(s); }
        if w > room {
            let pieces = broken(this.words[i], room * 0.98 / p.slack, at(p, t, 1.0));
            for j in 0..pieces.len - 1 { out.push(pieces[j]); }
            s = pieces[pieces.len - 1]; x = room;
        } else { s = this.words[i]; x = w; }
        if out.len > most { break; }
    }
    if s != "" { out.push(s); }
    let cut = out.len > most || this.broke;
    if out.len > most { out.truncate(most); }
    if cut { out[out.len - 1] = clipped(p, out[out.len - 1], t, 1.0, per); }
    #{ lines: out, cut: cut }
}
fn last_in(per) {
    let x = 0.0;
    let gap = this.gap;
    for w in this.w { if x > 0.0 && x + gap + w <= per { x += gap + w; } else { x = w; } }
    x
}
fn block_of(p, m, t, size, room, most, x, dial, gap) {
    let got = m.lines_in(p, t, room / size, most);
    type_block(p, #{ lines: got.lines, size: size, cut: got.cut }, t, x, room, dial, gap)
}

// ---------- the heading, the foot and the picture: what is left is the list's

fn mark_shape(p, color) { if p.one_ink && type_of(p.mark.outline) != "()" { p.mark.outline.fill(color) } else { p.mark.shape } }

fn heading(p, c, lines) {
    let art = [];
    let how = p.head;
    let m = c.m;
    // a sheet far wider than tall has room for its title only at the side, a far taller one only at the top
    if how != "none" && c.w > c.h * 2.4 { how = "beside"; }
    if how == "beside" && c.w < c.h * 0.9 { how = "left"; }
    let base = c.side / 100.0;
    let faint = blend(p.ink, p.ground, 0.22);
    let title = #{ weight: 750, color: p.ink, track: -0.025, lead: 1.0, hang: true };
    let sub = #{ weight: 450, color: faint, lead: 1.25 };
    let note = #{ weight: 450, color: faint, lead: 1.3 };
    let has_mark = type_of(p.mark) != "()";
    let has_pic = type_of(p.picture) != "()";
    let big = p.title_size / 100.0;
    let small = most_of(c.least * 0.85, 1.8 * base);

    if how == "beside" {
        let w = most_of(c.w * 0.23, m * 2.0);
        let x = m;
        let top = m;
        let bottom = c.h - m;
        if has_pic {
            let h = c.h * least(0.6, p.pic_h * 0.018);
            art.push(p.picture.shape.into(0, 0, x + w + m * 0.6, h, "cover").named("Picture").edits("picture"));
            top = h + m;
        }
        let foot = there([type_block(p, set_in(p, tidy(p.note), note, w, small, small * 0.9, 6), note, x, w, "note", 0.0)]);
        let k = 1.0;
        let list = [];
        loop {
            list = there([
                mark_in(p, x, w, 12.0 * base * k, p.accent, "left", 6.0 * base * k),
                type_block(p, set_in(p, tidy(p.title), title, w, 13.0 * base * big * k, 3.0 * base * k, 4), title, x, w, "title", 5.0 * base * k),
                type_block(p, set_in(p, tidy(p.sub), sub, w, 2.9 * base * k, 2.0 * base * k, 6), sub, x, w, "sub", 0.0),
            ]);
            if tall(list) + tall(foot) + 5.0 * base <= bottom - top || k < 0.15 { break; }
            k *= 0.9;
        }
        if k < 0.15 { foot = []; if tall(list) > bottom - top { list = []; } }
        art.lay(list, top);
        art.lay(foot, bottom - tall(foot));
        let from = x + w + m * 1.2;
        if p.col_line { art.push(line(from - m * 0.6, top, from - m * 0.6, c.h - m).line(blend(p.ground, p.ink, 0.35), c.hair).named("Hairline")); }
        return #{ art: art, area: #{ x: from, y: m, w: c.w - from - m, h: c.h - m * 2.0 } };
    }

    let x = m;
    let w = c.w - m * 2.0;
    let y = m;
    if has_pic {
        let h = c.h * p.pic_h / 100.0;
        art.push(p.picture.shape.into(0, 0, c.w, h, "cover").named("Picture").edits("picture"));
        y = h + m * 0.9;
    }
    let centred = how == "center";
    let align = if centred { "center" } else { "left" };
    // the foot first: it is as tall as its words
    note.align = align;
    let foot = there([type_block(p, set_in(p, tidy(p.note), note, w, small, small * 0.85, 3), note, x, w, "note", 0.0)]);
    let bottom = c.h - m;
    if foot.len > 0 {
        let y2 = c.h - m - tall(foot);
        art.lay(foot, y2);
        art.push(hairline(x, y2 - 2.2 * base, w, blend(p.ground, p.ink, 0.35), c.hair));
        bottom = y2 - 2.2 * base - 4.4 * base;
    }
    if how == "none" { return #{ art: art, area: #{ x: x, y: y, w: w, h: bottom - y } }; }

    // the more there is to list, the less of the sheet its heading takes
    let share = clamp(0.44 - lines * 0.009, 0.2, 0.42);
    let k = 1.0;
    let list = [];
    loop {
        if how == "wide" {
            // the title as wide as the sheet, unless that takes too much of its height
            let one = tidy(p.title);
            let size = if one == "" { 1.0 } else { least(w / width(p, one, title, 1.0) * 1.0, c.h * 0.24 / 0.7) * least(big, 1.0) * k };
            let tight = title + #{ weight: 800, track: -0.035 };
            let got = set_in(p, one, tight, w, w / most_of(0.01, if one == "" { 1.0 } else { width(p, one, tight, 1.0) }), size * 0.5, 1);
            if got.size > c.h * 0.24 / 0.7 * k * least(big, 1.0) { got = set_in(p, one, tight, w, c.h * 0.24 / 0.7 * k * least(big, 1.0), 2.0 * base * k, 2); }
            let line_under = row_pair(p, c, tidy(p.sub), sub, x, w, 3.3 * base * k, has_mark, 6.0 * base * k);
            list = there([type_block(p, got, tight, x, w, "title", 5.0 * base * k), line_under, solid(0.0, 0.0, [hairline(x, 0, w, p.ink, c.hair * 3.0)])]);
        } else if centred {
            let title = title + #{ align: "center", track: -0.015, weight: 650 };
            let sub = sub + #{ align: "center" };
            let short = 5.0 * base;
            list = there([
                mark_in(p, x, w, 10.0 * base * k, p.accent, "center", 4.6 * base * k),
                type_block(p, set_in(p, tidy(p.title), title, w, 11.0 * base * big * k, 4.0 * base * k, 2), title, x, w, "title", 4.4 * base * k),
                type_block(p, set_in(p, tidy(p.sub), sub, w * 0.9, 2.9 * base * k, 1.9 * base * k, 2), sub, x + w * 0.05, w * 0.9, "sub", 4.6 * base * k),
                solid(0.0, 0.0, [hairline(c.w / 2.0 - short, 0, short * 2.0, p.accent, c.hair * 3.0)]),
            ]);
        } else {
            let size = 13.0 * base * big * k;
            // a wide mark is held to under half the sheet
            let mark_w = if has_mark { least(w * 0.4, 12.0 * base * k * p.mark.w / most_of(p.mark.h, 0.001)) } else { 0.0 };
            let got = set_in(p, tidy(p.title), title, w - if has_mark { mark_w + 4.0 * base * k } else { 0.0 }, size, 4.0 * base * k, 2);
            let t = type_block(p, got, title, x, w, "title", 4.6 * base * k);
            // the line under the title stands beside it, on its baseline, when there is room for both
            let beside_w = if got.lines.len == 1 { w - width(p, got.lines[0], title, got.size) - 8.0 * base } else { 0.0 };
            let s = sub + #{ align: "right" };
            let said = tidy(p.sub);
            let size = 3.0 * base * k;
            if type_of(t) != "()" && !has_mark && said != "" && width(p, said, s, size) <= beside_w {
                let b = type_block(p, #{ lines: [said], size: size, cut: false }, s, x, w, "sub", 0.0);
                t = beside([t, b], t.gap, true);
                said = "";
            }
            if has_mark {
                let tall_mark = least(12.0 * base * k, if type_of(t) == "()" { 12.0 * base * k } else { most_of(t.h, 6.0 * base * k) });
                let mark = mark_in(p, x + w - mark_w / 0.7, mark_w / 0.7, tall_mark, p.accent, "right", 0.0);
                t = beside([t, mark], 4.6 * base * k, false);
            }
            list = there([t, type_block(p, set_in(p, said, sub, w, size, 1.9 * base * k, 2), sub, x, w, "sub", 4.4 * base * k), solid(0.0, 0.0, [hairline(x, 0, w, p.ink, c.hair * 3.0)])]);
        }
        if tall(list) <= (bottom - y) * share || k < 0.15 { break; }
        k *= 0.92;
    }
    if tidy(p.title) == "" && tidy(p.sub) == "" && !has_mark { list = []; }
    art.lay(list, y);
    y += tall(list) + if list.len > 0 { most_of(4.6 * base, 1.0) * k ** 0.5 } else { 0.0 };
    #{ art: art, area: #{ x: x, y: y, w: w, h: bottom - y } }
}
// a line of words at the left with the mark at the right, both on one line
fn row_pair(p, c, said, t, x, w, size, has_mark, gap) {
    let tall_mark = size * 1.9;
    let mark_w = if has_mark { least(w * 0.4, tall_mark * p.mark.w / most_of(p.mark.h, 0.001)) } else { 0.0 };
    let words = type_block(p, set_in(p, said, t, w - mark_w * 1.3, size, size * 0.6, 2), t, x, w, "sub", 0.0);
    let mark = if has_mark { mark_in(p, x + w - mark_w / 0.7, mark_w / 0.7, tall_mark, p.accent, "right", 0.0) } else { () };
    beside([words, mark], gap, true)
}

// ---------- a list in columns

// What everything measures at a size of type, in one column's width: each heading with what it holds. Called on the sections.
fn sized(p, c, w, s, most, air) {
    let a = most_of(s * (1.0 - 0.42 * p.contrast / 100.0), c.least * 0.8);
    let z = #{ s: s, a: a, w: w, most: most, tag: s * 0.62, cols: [], head: s * if p.sections == "large" { 1.75 } else { 0.8 }, air: air, items: [] };
    z.head = most_of(z.head, c.least * 0.8);
    z.after = z.head * 0.3 + s * (if p.sections == "bar" { 1.5 } else { 1.15 }) * air;
    for i in 0..this.len {
        // the prices stand in columns of their own, as wide as this section needs
        let cols = [];
        for l in this[i].lines { for j in 0..l.prices.len { if cols.len <= j { cols.push(0.0); } cols[j] = most_of(cols[j], l.prices[j].w * s); } }
        let pw = 0.0;
        for q in cols { pw += q; }
        pw += (cols.len - 1) * s * 0.9;
        // a price of many words is held to half the column and set smaller there
        let k = least(1.0, w * 0.45 / most_of(pw, 0.001));
        if pw <= 0.0 { k = 1.0; }
        if pw < 0.0 { pw = 0.0; }
        let col = #{ cols: cols, k: k, w: pw * k };
        z.cols.push(col);
        if this[i].said != "" {
            let pad = if p.sections == "bar" { z.head * 0.62 } else { 0.0 };
            let n = least(2, this[i].name.count((w - pad * 2.0) / z.head, 2));
            let h = z.head * 0.7 + (n - 1) * z.head * (if p.sections == "large" { 1.08 } else { 1.2 }) + pad * 2.0;
            let extra = 0.0;
            if type_of(this[i].note) != "()" { let m = least(3, this[i].note.count(w / a, 3)); extra = z.head * 0.3 + a * (0.75 + 0.7 + (m - 1) * 1.32); }
            z.items.push(#{ head: true, section: i, h: h + extra, before: s * 2.5 * air + z.head * 0.25, pad: pad, words_h: h });
        }
        for j in 0..this[i].lines.len {
            let room = most_of(w - (if pw > 0.0 { col.w + s * 0.8 } else { 0.0 }), w * 0.3);
            let tag_w = least(this[i].lines[j].tag_w * z.tag, room * 0.4);
            let name_w = room - if this[i].lines[j].tag == "" { 0.0 } else { tag_w + s * 0.45 };
            let n = least(3, this[i].lines[j].name.count(name_w / s, 3));
            let about_w = least(room, a * 36.0);
            let m = if most < 1 { 0 } else { least(most, this[i].lines[j].about.count(about_w / a, most)) };
            let h = s * 0.7 + most_of(0, n - 1) * s * 1.2;
            if m > 0 { h += s * 0.3 + a * (0.24 + 0.34 + 0.7 + (m - 1) * 1.34); }
            let tail = if m > 0 { a } else { s } * 0.27;
            z.items.push(#{ head: false, section: i, line: j, h: h, before: if j == 0 { if this[i].said == "" { s * 2.0 * air } else { z.after } } else { most_of(s * (if p.row_line { 1.7 } else { 1.12 }) * air, s * 0.62) + s * 0.1 }, name_w: name_w, about_w: about_w, tag_w: tag_w, tail: tail });
        }
    }
    z
}
// Fills columns `h` tall from the top: where each thing goes, and whether it all went. A heading never ends a column.
// `whole`: a section starts a column rather than running over into the next.
fn flow(h, n, whole) {
    let at = [];
    let col = 0;
    let y = 0.0;
    let most = 0.0;
    let i = 0;
    while i < this.items.len {
        let it = this.items[i];
        let need = it.h;
        if it.head || (whole && y > 0.0 && i > 0 && this.items[i - 1].section != it.section) {
            // what must come with it: the first line under a heading, or all of it
            let j = i + 1;
            while j < this.items.len && this.items[j].section == it.section && (whole || j == i + 1) { need += this.items[j].before + this.items[j].h; j += 1; }
        }
        let gap = if y > 0.0 { it.before } else { 0.0 };
        if y > 0.0 && y + gap + need > h {
            col += 1; y = 0.0; gap = 0.0;
        }
        if col >= n || need > h + 0.0001 && (!whole || y + gap + it.h > h) || y + gap + it.h > h + 0.0001 { return #{ at: at, all: false, h: h }; }
        at.push(#{ col: col, y: y + gap });
        y += gap + it.h;
        most = most_of(most, y);
        i += 1;
    }
    #{ at: at, all: true, h: most, cols: col + 1 }
}
// the largest size at which it all goes in `n` columns
fn largest(p, c, w, h, n, most, air, lo, hi, whole) {
    let z = this.sized(p, c, w, lo, most, air);
    if !z.flow(h, n, whole).all { return 0.0; }
    let z = this.sized(p, c, w, hi, most, air);
    if z.flow(h, n, whole).all { return hi; }
    let a = lo; let b = hi;
    for i in 0..8 {
        let mid = (a + b) / 2.0;
        let z = this.sized(p, c, w, mid, most, air);
        if z.flow(h, n, whole).all { a = mid; } else { b = mid; }
        if b - a < a * 0.012 { break; }
    }
    a
}

fn list(p, c, sections, area) {
    if sections.len == 0 || area.w <= 1.0 || area.h <= 1.0 { return []; }
    let gutter = c.m * if p.col_line { 1.3 } else { 1.05 };
    let air = p.air / 100.0;
    let asked = p.type * 0.3528;
    let lo = c.least;
    let hi = if p.fit { least(c.side * 0.05, area.h * 0.12) } else { asked };
    if hi < lo { lo = hi; }
    let tries = if p.columns == "auto" { [1, 2, 3] } else { [parse_int(p.columns)] };
    let best = #{ s: 0.0, n: tries[tries.len - 1], whole: false };
    let most = p.about_lines.to_int();
    let first = most;
    // fewer lines to a description before a line is left out
    loop {
        for n in tries {
            let w = (area.w - gutter * (n - 1)) / n;
            // a column holds about a dozen letters of a name, or it isn't one
            if w < lo * 9.0 && n > 1 { continue; }
            let top = least(hi, w / 9.0);
            let low = least(lo, top);
            let s = sections.largest(p, c, w, area.h, n, most, air, low, top, false);
            let whole = false;
            // whole sections to a column, where that costs little size
            if n > 1 && s > 0.0 { let t = sections.largest(p, c, w, area.h, n, most, air, low, s, true); if t >= s * 0.84 { s = t; whole = true; } }
            // more columns only where the type gains by it
            if s > best.s * if best.s > 0.0 { 1.06 } else { 1.0 } { best = #{ s: s, n: n, whole: whole }; }
        }
        if best.s > 0.0 || most == 0 { break; }
        most = if most > 1 { 1 } else { 0 };
    }
    let n = best.n;
    let w = (area.w - gutter * (n - 1)) / n;
    let s = best.s;
    let left = 0;
    if s <= 0.0 { s = least(lo, w / 9.0); most = 0; air = least(air, 0.7); }
    if !p.fit && s < asked - 0.05 { say("The type was made smaller than " + p.type + " pt so everything fits."); }
    let z = sections.sized(p, c, w, s, most, air);
    let put = z.flow(area.h, n, best.whole);
    if put.all {
        // level the columns: the least height they still go in
        if n > 1 {
            let a = 0.0; let b = area.h;
            for i in 0..12 { let mid = (a + b) / 2.0; if z.flow(mid, n, best.whole).all { b = mid; } else { a = mid; } }
            put = z.flow(b, n, best.whole);
        }
        // and let what room is left into the spaces
        if p.fit {
            let a = 1.0; let b = 1.7;
            for i in 0..6 {
                let mid = (a + b) / 2.0;
                let wider = sections.sized(p, c, w, s, most, air * mid);
                if wider.placed_as(put.at).h <= area.h { a = mid; } else { b = mid; }
            }
            z = sections.sized(p, c, w, s, most, air * a);
            put = z.placed_as(put.at);
        }
    } else {
        for i in put.at.len..z.items.len { if !z.items[i].head { left += 1; } }
        if put.at.len > 0 && z.items[put.at.len - 1].head { put.at.pop(); }
        say("" + left + (if left == 1 { " line was" } else { " lines were" }) + " left out: there wasn't room. A larger sheet or fewer lines would hold them.");
    }
    if most < first { say(if most == 0 { "The descriptions were left out so every line fits." } else { "Descriptions were held to one line so every line fits." }); }

    let out = [];
    let sizes = z + #{ items: [] };
    for i in 0..put.at.len {
        let it = z.items[i];
        let sec = #{ row: sections[it.section].row };
        if it.head { sec.name = sections[it.section].name; sec.note = sections[it.section].note; } else { sec.line = sections[it.section].lines[it.line]; }
        let more = i + 1 < put.at.len && put.at[i + 1].col == put.at[i].col && !z.items[i + 1].head;
        out.set_item(p, c, sec, sizes, it, area.x + put.at[i].col * (w + gutter), area.y + put.at[i].y, more);
    }
    if p.col_line && n > 1 {
        let used = if put.at.len > 0 { put.at[put.at.len - 1].col } else { 0 };
        let foot = 0.0;
        for i in 0..put.at.len { foot = most_of(foot, put.at[i].y + z.items[i].h); }
        for j in 1..=used { let x = area.x + j * (w + gutter) - gutter / 2.0; out.push(line(x, area.y, x, area.y + foot).line(blend(p.ground, p.ink, 0.35), c.hair).named("Hairline")); }
    }
    out
}
// the same columns with other spaces: does it still go in, and where
fn placed_as(put) {
    let at = [];
    let col = -1;
    let y = 0.0;
    let most = 0.0;
    for i in 0..put.len {
        let it = this.items[i];
        if put[i].col != col { col = put[i].col; y = 0.0; } else { y += it.before; }
        at.push(#{ col: col, y: y });
        y += it.h;
        most = most_of(most, y);
    }
    #{ at: at, all: true, h: most }
}

// Draws a heading or a line; called on the list it goes into.
fn set_item(p, c, sec, z, it, x, y, more) {
    if it.head {
        let dial = "items." + sec.row + ".section";
        if p.sections == "bar" { this.push(rect(x, y, z.w, it.words_h).fill(p.accent).named("Bar")); }
        this.lay(there([block_of(p, sec.name, looks_of(p).section, z.head, z.w - it.pad * 2.0, 2, x + it.pad, dial, 0.0)]), y + it.pad);
        if type_of(sec.note) != "()" { this.lay(there([block_of(p, sec.note, looks_of(p).about, z.a, z.w, 3, x, "items." + sec.note.row + ".about", 0.0)]), y + it.words_h + z.head * 0.3 + z.a * 0.75); }
        return;
    }
    let l = sec.line;
    let s = z.s;
    let looks = looks_of(p);
    let dial = "items." + l.row + ".";
    let got = l.name.lines_in(p, looks.name, it.name_w / s, 3);
    let end = x;
    let last_y = y + s * 0.7;
    if got.lines.len > 0 {
        let b = type_block(p, #{ lines: got.lines, size: s, cut: got.cut }, looks.name + #{ lead: 1.2 }, x, it.name_w, dial + "name", 0.0);
        this.lay([b], y);
        last_y = y + b.h;
        end = x + width(p, got.lines[got.lines.len - 1], looks.name, s);
    }
    if l.tag != "" {
        let t = looks.tag;
        let said = l.tag;
        if l.tag_w * z.tag > it.tag_w + 0.001 { said = clipped(p, said, t, z.tag, it.tag_w); cut_said("items"); }
        let at_x = end + s * 0.45;
        this.push(words(said, at_x, last_y, at(p, t, z.tag)).edits(dial + "tag"));
        end = at_x + width(p, said, t, z.tag);
    }
    // the prices, on the first line of the name, each in its column from the right
    let money = z.cols[it.section];
    let size = s * money.k;
    let first_y = y + s * 0.7;
    let after = p.price_at == "after";
    let from = x + z.w;
    if after {
        let at_x = end + s * 0.7;
        let count = 0;
        for i in 0..l.prices.len {
            let q = l.prices[i];
            if q.said == "" { continue; }
            if count > 0 { this.push(line(at_x, last_y + s * 0.06, at_x + size * 0.22, last_y - s * 0.72).line(blend(p.ground, p.ink, 0.45), c.hair).named("Between")); at_x += size * 0.5; }
            this.push(words(q.said, at_x, last_y, at(p, looks.price + #{ weight: 400, color: p.accent }, size)).edits(dial + "price"));
            at_x += q.w * size + size * 0.28;
            count += 1;
        }
    } else {
        let cols = money.cols;
        // one price in a section of two stands in the last column
        let shift = if l.prices.len < cols.len { cols.len - l.prices.len } else { 0 };
        for j in 0..cols.len {
            let i = cols.len - 1 - j;
            let q = if i - shift >= 0 { l.prices[i - shift] } else { #{ said: "", w: 0.0 } };
            if q.said != "" {
                this.push(words(q.said, from, first_y, at(p, looks.price + #{ align: "right" }, size)).edits(dial + "price"));
            }
            if q.said != "" || j < cols.len - 1 { from -= if q.said != "" && j == cols.len - 1 { q.w * size } else { cols[i] * money.k }; }
            if j < cols.len - 1 { from -= s * 0.9 * money.k; }
        }
        let first_end = if got.lines.len > 1 { x + width(p, got.lines[0], looks.name, s) } else { end };
        if p.price_at == "dots" && l.prices[0].said != "" && from - first_end > s * 1.6 {
            this.push(line(first_end + s * 0.5, first_y - s * 0.03, from - s * 0.5, first_y - s * 0.03).line(blend(p.ground, p.ink, 0.5), s * 0.06).dash(s * 0.12).named("Leader"));
        }
    }
    let b = if z.most < 1 { () } else { block_of(p, l.about, looks.about + #{ lead: 1.34 }, z.a, it.about_w, z.most, x, dial + "about", 0.0) };
    if type_of(b) != "()" { this.lay([b], last_y + s * 0.3 + z.a * 0.58); }
    if p.row_line && more { this.push(hairline(x, y + it.h + it.tail + (most_of(s * 1.7 * z.air, s * 0.62) + s * 0.1 - it.tail) * 0.45, z.w, blend(p.ground, p.ink, 0.22), c.hair)); }
}

// ---------- tasting cards

fn tasting(p, c, sections, area, headed) {
    let items = [];
    for i in 0..sections.len { for l in sections[i].lines { items.push(l + #{ section: i }); } }
    if items.len == 0 || area.w <= 1.0 || area.h <= 1.0 { return []; }
    let out = [];
    let looks = looks_of(p);
    let x = area.x; let y = area.y; let h = area.h;
    let base = c.side / 100.0;
    let sect = #{ weight: 750, color: p.accent, caps: true, track: 0.1 };
    // one section's name stands over all its cards, several stand on each
    let one = headed || sections.len == 1;
    if one && sections[0].said != "" {
        let list = there([
            type_block(p, set_in(p, sections[0].said, sect + if p.rings { #{ align: "center" } } else { #{} }, area.w, 2.3 * base, c.least * 0.8, 1), sect + if p.rings { #{ align: "center" } } else { #{} }, x, area.w, "items." + sections[0].row + ".section", 3.0 * base),
        ]);
        out.lay(list, y);
        let d = tall(list) + 3.6 * base;
        y += d; h -= d;
    }
    if h <= 1.0 { return out; }
    let gap = c.m * 0.75;
    let lines = p.about_lines.to_int();
    if lines > 0 { lines += 2; }
    let first = lines;
    let best = #{ u: 0.0, n: 1, score: 0.0 };
    let shown = items.len;
    let tries = [];
    if p.across >= 1.0 { tries.push(p.across.to_int()); } else { for n in 1..=6 { if n <= items.len { tries.push(n); } } }
    let hi = if p.fit { base * if p.rings { 2.9 } else { 5.0 } } else { p.type * 0.3528 };
    let lo = least(c.least, hi);
    loop {
        for n in tries {
            let w = (area.w - gap * (n - 1)) / n;
            if w < lo * 7.0 && n > 1 { continue; }
            let rows = (shown + n - 1) / n;
            let a = lo; let b = least(hi, w / 7.0);
            if b < a { a = b; }
            if items.cards_h(p, c, shown, n, w, a, lines, gap, one, h) > h { continue; }
            if items.cards_h(p, c, shown, n, w, b, lines, gap, one, h) <= h { a = b; } else { for i in 0..8 { let mid = (a + b) / 2.0; if items.cards_h(p, c, shown, n, w, mid, lines, gap, one, h) <= h { a = mid; } else { b = mid; } } }
            // full rows look better than a last one with a hole in it
            let score = a * if shown % n == 0 { 1.0 } else { 0.82 } * if p.rings && rows > 1 { 0.8 } else { 1.0 };
            if score > best.score { best = #{ u: a, n: n, score: score }; }
        }
        if best.u > 0.0 { break; }
        if lines > 0 { lines = if lines > 2 { 2 } else { lines - 1 }; continue; }
        if shown <= 1 { break; }
        shown = most_of(1, shown * 3 / 4);
    }
    if best.u <= 0.0 { say("There wasn't room for the cards."); return out; }
    if !p.fit && best.u < hi - 0.05 { say("The type was made smaller than " + p.type + " pt so everything fits."); }
    if shown < items.len { say("" + (items.len - shown) + " of the cards were left out: there wasn't room."); }
    if lines == 0 && first > 0 { say("The descriptions were left out so every card fits."); }
    let n = best.n; let u = best.u;
    let w = (area.w - gap * (n - 1)) / n;
    let rows = (shown + n - 1) / n;
    // what is left over goes to the rings, then between the rows
    let need = items.cards_h(p, c, shown, n, w, u, lines, gap, one, h);
    let spare = (h - need) / rows;
    for r in 0..rows {
        let band = items.card_row(p, c, shown, r, n, w, u, lines, one);
        let from = r * n;
        let ring = 0.0;
        if p.rings { ring = least(w * 0.92, u * 5.0 + most_of(0.0, spare)); }
        let row_y = y;
        // cards without rings grow taller, their prices staying at the foot
        let stretch = if p.rings { 0.0 } else { least(spare, w * 1.2) };
        for i in from..least(shown, from + n) {
            let l = items[i];
            let cx = x + (i - from) * (w + gap);
            let dial = "items." + l.row + ".";
            let yy = row_y;
            let centred = p.rings;
            let al = if centred { #{ align: "center" } } else { #{} };
            if p.rings {
                let mid = cx + w / 2.0;
                out.push(circle(mid, yy + ring / 2.0, ring / 2.0 - c.hair).line(p.accent, c.hair * 2.0).named("Ring"));
                out.push(circle(mid, yy + ring / 2.0, ring * 0.46).fill(p.accent, 0.1).named("Ring"));
                let num = #{ weight: 300, color: p.accent, align: "center" };
                let size = ring * 0.3;
                out.push(words("" + (i + 1), mid, yy + ring / 2.0 + size * 0.35, at(p, num, size)).named("Number"));
                yy += ring + u * 1.5;
            } else {
                out.push(hairline(cx, yy, w, p.ink, c.hair * 2.0));
                yy += u * 1.15;
            }
            if !one { out.lay(there([type_block(p, set_in(p, sections[l.section].said, sect + al, w, u * 0.62, u * 0.4, 1), sect + al, cx, w, "items." + sections[l.section].row + ".section", 0.0)]), yy); yy += u * 0.45 + u * 0.95; }
            out.lay(there([block_of(p, l.name, looks.name + al, u * 1.15, w, 3, cx, dial + "name", 0.0)]), yy);
            yy += band.name + u * 0.95;
            if lines > 0 { out.lay(there([block_of(p, l.about, looks.about + al, band.a, w, lines, cx, dial + "about", 0.0)]), yy); }
            yy += band.about + stretch;
            // the price, held to the row's foot, its tag at the other end
            let line_y = yy;
            if band.foot > 0.0 {
                if !centred { out.push(hairline(cx, line_y, w, blend(p.ground, p.ink, 0.35), c.hair)); }
                let said = "";
                for q in l.prices { if q.said != "" { said += if said == "" { q.said } else { " / " + q.said }; } }
                let tag_w = if l.tag == "" { 0.0 } else { w * 0.4 };
                let t = looks.price + al;
                let at_y = line_y + u * 1.0;
                if centred && l.tag != "" { said = if said == "" { l.tag } else { said + " · " + l.tag }; tag_w = 0.0; }
                out.lay(there([type_block(p, set_in(p, said, t, w - tag_w, u * 1.25, u * 0.6, 1), t, cx, w - tag_w, dial + "price", 0.0)]), at_y);
                if tag_w > 0.0 { let g = looks.tag + #{ align: "right" }; out.lay(there([type_block(p, set_in(p, l.tag, g, tag_w - u * 0.4, u * 0.62, u * 0.4, 1), g, cx + w - tag_w + u * 0.4, tag_w - u * 0.4, dial + "tag", 0.0)]), at_y); }
            }
        }
        y += band.h - (if p.rings { u * 5.0 } else { 0.0 }) + ring + gap + stretch;
    }
    out
}
// how tall a row of cards is: each band as tall as its tallest, so their hairlines and prices line up
fn card_row(p, c, shown, r, n, w, u, lines, one) {
    let a = most_of(u * (1.1 - 0.42 * p.contrast / 100.0), c.least * 0.8);
    let b = #{ name: 0.0, about: 0.0, foot: 0.0, a: a };
    for i in r * n..least(shown, r * n + n) {
        let k = least(3, this[i].name.count(w / (u * 1.15), 3));
        b.name = most_of(b.name, u * 1.15 * (0.7 + (most_of(1, k) - 1) * 1.2));
        if lines > 0 { let m = least(lines, this[i].about.count(w / a, lines)); if m > 0 { b.about = most_of(b.about, a * (0.7 + (m - 1) * 1.34 + 0.3) + u * 0.9); } }
        if this[i].tag != "" || this[i].prices.some(|q| q.said != "") { b.foot = u * 2.25; }
    }
    b.h = (if p.rings { u * 6.5 } else { u * 1.15 }) + (if one { 0.0 } else { u * 1.4 }) + b.name + u * 0.95 + b.about + b.foot;
    b
}
fn cards_h(p, c, shown, n, w, u, lines, gap, one, room) {
    let rows = (shown + n - 1) / n;
    // more rows than would go in with one line of name on each
    if rows * (u * (if p.rings { 6.5 } else { 1.15 } + 1.75) + gap) - gap > room { return room + 1.0; }
    let h = 0.0;
    for r in 0..rows { h += this.card_row(p, c, shown, r, n, w, u, lines, one).h + if r > 0 { gap } else { 0.0 }; if h > room { break; } }
    h
}

// ---------- cards to cut

// A card for each line, over the sheet: the outline is cut, the hairline before the price is scored, the type engraved.
fn cards_to_cut(p, c, sections) {
    let items = [];
    for s in sections { for l in s.lines { items.push(l); } }
    let out = [];
    if items.len == 0 { return out; }
    let looks = looks_of(p);
    let room_w = c.w - c.m * 2.0; let room_h = c.h - c.m * 2.0;
    let w = least(p.cut_w, room_w); let h = least(p.cut_h, room_h);
    if w < p.cut_w || h < p.cut_h { say("The cards were made smaller to go on this sheet."); }
    let nx = most_of(1, ((room_w + p.cut_gap) / (w + p.cut_gap) + 0.0001).floor().to_int());
    let ny = most_of(1, ((room_h + p.cut_gap) / (h + p.cut_gap) + 0.0001).floor().to_int());
    let per = nx * ny;
    let sheets = (items.len + per - 1) / per;
    let sheet = least(p.cut_sheet.to_int(), sheets);
    if sheets > 1 { say("" + items.len + " cards, " + per + " to a sheet: this is sheet " + sheet + " of " + sheets + "."); }
    let left = (c.w - nx * w - (nx - 1) * p.cut_gap) / 2.0;
    let art = if type_of(p.picture) != "()" { p.picture.shape } else if type_of(p.mark) != "()" { mark_shape(p, p.accent) } else { () };
    let art_id = if type_of(p.picture) != "()" { "picture" } else { "mark" };
    // one size of price and of name for every card, so they stand together on a counter
    let u = least(h / 50.0, w / 90.0);
    let pad = 6.0 * u;
    let price = looks.price + #{ align: "center", weight: 650 };
    let cell = w * 0.27;
    let price_size = 13.0 * u;
    for l in items { for q in l.prices { if q.said != "" { price_size = least(price_size, (cell - pad * 1.1) / q.w); } } }
    price_size = most_of(price_size, 3.4 * u);
    let art_w = if type_of(art) == "()" { 0.0 } else { least(h - pad * 2.0, w * 0.24) };
    let x_in = pad + if art_w > 0.0 { art_w + pad * 0.8 } else { 0.0 };
    let name_w = w - cell - x_in - pad * 0.7;
    let name_t = looks.name + #{ lead: 1.1, hang: true };
    let about_t = looks.about + #{ lead: 1.3 };
    let size = 8.0 * u;
    for l in items { while size > 3.6 * u && l.name.count(name_w / size, 3) > 3 { size *= 0.95; } }
    for i in (sheet - 1) * per..least(items.len, sheet * per) {
        let l = items[i];
        let n = i - (sheet - 1) * per;
        let x = left + (n % nx) * (w + p.cut_gap);
        let y = c.m + (n / nx) * (h + p.cut_gap);
        let dial = "items." + l.row + ".";
        let card = [rect(x, y, w, h).radius(least(p.cut_corner, least(w, h) / 2.0)).line(p.accent, 0.1).job("cut").named("Cut")];
        let edge = x + w - cell;
        card.push(line(edge, y + pad, edge, y + h - pad).line(blend(p.ground, p.ink, 0.45), 0.15).job("score").named("Hairline"));
        if art_w > 0.0 { card.push(art.into(x + pad, y + (h - art_w) / 2.0, art_w, art_w, "contain").job("engrave").named("Picture").edits(art_id)); }
        let most = p.about_lines.to_int();
        let list = [];
        loop {
            list = there([
                type_block(p, set_in(p, run_of(l.name.words), name_t, name_w, size, least(size, 3.6 * u), 3), name_t, x + x_in, name_w, dial + "name", 3.9 * u),
                if most < 1 { () } else { type_block(p, set_in(p, run_of(l.about.words), about_t, name_w, 4.0 * u, 3.2 * u, most), about_t, x + x_in, name_w, dial + "about", 3.4 * u) },
                type_block(p, set_in(p, l.tag, looks.tag, name_w, 3.0 * u, 2.2 * u, 1), looks.tag, x + x_in, name_w, dial + "tag", 0.0),
            ]);
            if tall(list) <= h - pad * 1.6 || most < 1 { break; }
            most -= 1;
        }
        let type = [];
        type.lay(list, y + (h - tall(list)) / 2.0);
        let prices = l.prices.filter(|q| q.said != "");
        let list = [];
        for q in prices { if list.len < 3 { list.push(type_block(p, set_in(p, q.said, price, cell - pad, price_size, 2.6 * u, if prices.len > 1 { 1 } else { 4 }), price, edge + pad * 0.5, cell - pad, dial + "price", price_size * 0.5)); } }
        type.lay(there(list), y + (h - tall(there(list))) / 2.0);
        out += card;
        for s in type { out.push(s.job("engrave")); }
    }
    out
}

// ---------- the quiet pattern behind

fn pattern(p, c) {
    if p.pattern == "none" { return []; }
    let a = p.strength / 100.0;
    // no more repeats than a drawing carries lightly
    let r = most_of(p.repeat, (c.w * c.h / if p.pattern == "scallops" { 380.0 } else if p.pattern == "dots" { 700.0 } else { 20000.0 }) ** 0.5);
    let color = blend(p.ground, p.accent, a);
    let all = [];
    if p.pattern == "stripes" || p.pattern == "check" {
        let n = (c.w / r).ceiling().to_int();
        let d = "";
        for i in 0..n { let x = i * r; let x2 = least(c.w, x + r / 2.0); d += "M" + x + " 0L" + x2 + " 0L" + x2 + " " + c.h + "L" + x + " " + c.h + "Z"; }
        all.push(path(d).fill(p.accent, a));
        if p.pattern == "check" {
            let d = "";
            for i in 0..(c.h / r).ceiling().to_int() { let y = i * r; let y2 = least(c.h, y + r / 2.0); d += "M0 " + y + "L" + c.w + " " + y + "L" + c.w + " " + y2 + "L0 " + y2 + "Z"; }
            all.push(path(d).fill(p.accent, a));
        }
    } else if p.pattern == "dots" {
        // two to a repeat, the second in the middle of four
        let k = r * 0.13;
        all += tiled([joined([circle(r * 0.25, r * 0.25, k), circle(r * 0.75, r * 0.75, k)]).fill(color)], r, r, c.w / r + 1.0, c.h / r + 1.0);
    } else {
        // three arches in each scale, every other row shifted by half
        let d = "";
        for q in [[0.0, 0.5], [r / 2.0, 1.0]] { for k in [0.5, 0.33, 0.16] {
            let y = q[1] * r; let from = q[0] + r / 2.0 - k * r;
            d += "M" + from + " " + y + "A" + k * r + " " + k * r + " 0 0 1 " + (from + 2.0 * k * r) + " " + y;
        } }
        all += tiled([path(d).line(color, c.hair * 2.2)], r, r, c.w / r + 2.0, c.h / r + 2.0).map(|s| s.move(-r / 2.0, 0));
    }
    [window(0, 0, c.w, c.h, all).named("Pattern").edits("pattern").job("skip")]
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
