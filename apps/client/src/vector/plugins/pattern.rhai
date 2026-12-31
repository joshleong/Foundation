// Pattern: a repeat of cloth that meets itself at its edges, laid over the sheet. Three layers, each scattered pieces,
// a lattice or lines. docs/plugins.md is what a script can reach.
//
// How it stays small: a piece is worked out once, put down only where the sheet shows it, and every piece of one ink
// goes in as one path. How it meets itself: places are measured round the repeat's edges, and a lattice's cells and a
// stripe's lines are a whole number to the repeat.

fn about() {
    let first = look("Lagoon leaves");
    let dials = [
        #{ id: "ground", name: "Ground", kind: "color", under: "Cloth" },
        #{ id: "inks", name: "Inks", kind: "colors", most: 6, under: "Cloth", hint: "Each layer prints in one of these, or in all of them." },
        #{ id: "colours", name: "Colourway", kind: "choice", of: [#{ id: "own", name: "The ones above" }] + COLOURWAYS.map(|c| #{ id: c[0], name: c[1] }), under: "Cloth", hint: "A ready set of ground and inks, in place of the ones above." },
        #{ id: "scale", name: "Scale", kind: "number", min: 10, max: 400, step: 5, unit: "%", under: "Cloth", hint: "The whole cloth larger or smaller, nothing in it moved." },
        #{ id: "seed", name: "Shuffle", kind: "seed", under: "Cloth" },
    ];
    for l in LAYERS { dials += layer_dials(l[0], l[1]); }
    dials += [
        #{ id: "wide", name: "Repeat, across", kind: "number", min: 60, max: 1200, step: 10, under: "Repeat" },
        #{ id: "tall", name: "Repeat, down", kind: "number", min: 60, max: 1200, step: 10, under: "Repeat" },
        #{ id: "vary", name: "Vary over", kind: "choice", of: [#{ id: "1", name: "One repeat" }, #{ id: "2", name: "2 × 2 repeats" }, #{ id: "3", name: "3 × 3 repeats" }], under: "Repeat", hint: "Scattered pieces differ from one repeat to the next, so no grid shows. The block of them is then the repeat." },
        #{ id: "lay", name: "Lay it", kind: "choice", of: [#{ id: "cover", name: "Over the whole sheet" }, #{ id: "count", name: "A number of repeats" }], under: "Repeat", hint: "A number of repeats sets the sheet's size: 1 by 1 is the repeat itself, to print from." },
        #{ id: "across", name: "Across", kind: "number", min: 1, max: 12, under: "Repeat", when: #{ id: "lay", any: ["count"] } },
        #{ id: "down", name: "Down", kind: "number", min: 1, max: 12, under: "Repeat", when: #{ id: "lay", any: ["count"] } },
        #{ id: "seam", name: "Mark the seam", kind: "toggle", under: "Repeat", hint: "A line round one repeat. Turn it off before it is printed." },
    ];
    // a new one starts as the first look
    for i in 0..dials.len() { let id = dials[i].id; if id in first { dials[i].value = first[id]; } }
    #{
        name: "Pattern", version: 1, kind: "make", shelf: "Patterns", by: "Foundation",
        about: "Cloth that repeats: leaves and flowers scattered, crests in rows, kumiko and wave lattices, stripes and dots, or your own art, in up to three layers.",
        mark: "M4 1.5C6.5 3 6.5 5 4 6.5C1.5 5 1.5 3 4 1.5ZM12 1.5C14.5 3 14.5 5 12 6.5C9.5 5 9.5 3 12 1.5ZM8 5.5C10.5 7 10.5 9 8 10.5C5.5 9 5.5 7 8 5.5ZM4 9.5C6.5 11 6.5 13 4 14.5C1.5 13 1.5 11 4 9.5ZM12 9.5C14.5 11 14.5 13 12 14.5C9.5 13 9.5 11 12 9.5Z",
        size: #{ w: 900, h: 900 },
        dials: dials,
        looks: LOOKS.map(|l| #{ name: l[0], set: look(l[0]) }),
    }
}

const LAYERS = [["a", "Bottom layer"], ["b", "Middle layer"], ["c", "Top layer"]];
const PLACED = ["scatter", "grid", "drop", "diamond", "linked"];
const KUMIKO = ["mitsukude", "asanoha", "goma", "yae", "kikko"];
const RULED = ["stripes", "checks", "waves", "dots", "polka"];

/// One layer's dials. What a layer is decides all the rest, so each hangs on that alone.
fn layer_dials(k, under) {
    let lattice = KUMIKO + ["shippo", "seigaiha"];
    let some = PLACED + lattice + RULED;
    let loose = PLACED.filter(|x| x != "linked");
    let inks = [1, 2, 3, 4, 5, 6].map(|n| #{ id: `${n}`, name: `Ink ${n}` });
    let out = [
        #{ id: "kind", name: "What it is", kind: "choice", of: [
            #{ id: "off", name: "Nothing" },
            #{ id: "scatter", name: "Pieces, scattered" }, #{ id: "grid", name: "Pieces, in a grid" }, #{ id: "drop", name: "Pieces, half drop" },
            #{ id: "diamond", name: "Pieces, in diamonds" }, #{ id: "linked", name: "Pieces, tip to tip" },
            #{ id: "asanoha", name: "Lattice, asanoha (hemp leaf)" }, #{ id: "goma", name: "Lattice, goma (sesame)" }, #{ id: "yae", name: "Lattice, yae-asanoha" },
            #{ id: "kikko", name: "Lattice, kikkō (tortoiseshell)" }, #{ id: "mitsukude", name: "Lattice, mitsukude (triangles)" },
            #{ id: "shippo", name: "Lattice, shippō (seven treasures)" }, #{ id: "seigaiha", name: "Lattice, seigaiha (waves)" },
            #{ id: "stripes", name: "Lines, stripes" }, #{ id: "checks", name: "Lines, checks" }, #{ id: "waves", name: "Lines, waves" }, #{ id: "dots", name: "Lines, dots in rows" }, #{ id: "polka", name: "Lines, polka dots" },
        ] },
        #{ id: "pick", name: "Pieces", kind: "picks", of: PIECES.map(|m| #{ id: m[0], name: m[1] }), any: PLACED },
        #{ id: "art", name: "Your art", kind: "art", any: PLACED, hint: "Shapes or a picture from the board, used in place of the pieces." },
        #{ id: "art_too", name: "Your art with the pieces", kind: "toggle", any: PLACED },
        #{ id: "art_ink", name: "Your art in the inks", kind: "toggle", any: PLACED, hint: "Its silhouette in the layer's ink, rather than its own colours. A picture keeps its own." },
        #{ id: "size", name: "Size", kind: "number", min: 10, max: 400, step: 1, any: some, hint: "How tall a piece is, how wide a cell is, or how far one line is from the next." },
        #{ id: "variety", name: "Size variety", kind: "number", min: 0, max: 100, unit: "%", any: PLACED },
        #{ id: "dense", name: "How many", kind: "number", min: 0, max: 100, unit: "%", any: ["scatter"] },
        #{ id: "even", name: "Evenness", kind: "number", min: 0, max: 100, unit: "%", any: ["scatter"], hint: "Low: as if thrown. High: close and evenly spaced." },
        #{ id: "space", name: "Space between", kind: "number", min: -60, max: 200, unit: "%", any: PLACED, hint: "A share of the size. Below nothing, pieces lie over each other." },
        #{ id: "loose", name: "Out of line", kind: "number", min: 0, max: 100, unit: "%", any: ["grid", "drop", "diamond"] },
        #{ id: "plump", name: "Plumpness", kind: "number", min: 20, max: 200, unit: "%", any: ["linked"] },
        #{ id: "up", name: "Which way up", kind: "choice", of: [#{ id: "upright", name: "Upright" }, #{ id: "sway", name: "Swaying" }, #{ id: "flip", name: "Up or down" }, #{ id: "quarter", name: "Quarter turns" }, #{ id: "any", name: "Any way" }], any: loose },
        #{ id: "outline", name: "Drawn as a line", kind: "number", min: 0, max: 20, step: 0.5, any: PLACED, hint: "How thick. At nothing, pieces are filled." },
        #{ id: "halo", name: "Clear round each", kind: "number", min: 0, max: 20, step: 0.5, any: PLACED, hint: "A rim of the ground that parts a piece from what is under it." },
        #{ id: "second", name: "Second colour", kind: "choice", of: [#{ id: "none", name: "None: small parts cut out" }, #{ id: "parts", name: "On the small parts" }, #{ id: "cut", name: "Cut paper: part of each piece" }], any: PLACED, hint: "Small parts are a leaf's veins, a flower's heart, a cup's bands." },
        #{ id: "second_ink", name: "Second colour's ink", kind: "choice", of: inks + [#{ id: "ground", name: "The ground" }], any: PLACED + lattice, hint: "For a lattice, what it is filled in with." },
        #{ id: "line", name: "Line", kind: "number", min: 0, max: 20, step: 0.5, any: lattice },
        #{ id: "frame", name: "The frame", kind: "toggle", any: KUMIKO, hint: "The triangles the lattice is set in." },
        #{ id: "rings", name: "Rings", kind: "number", min: 1, max: 7, any: ["seigaiha"] },
        #{ id: "filled", name: "Filled in", kind: "toggle", any: lattice },
        #{ id: "broad", name: "How broad", kind: "number", min: 2, max: 98, unit: "%", any: RULED, hint: "A share of the size." },
        #{ id: "way", name: "Which way", kind: "choice", of: [#{ id: "down", name: "Down" }, #{ id: "across", name: "Across" }, #{ id: "slant", name: "Slanting" }], any: ["stripes", "waves"] },
        #{ id: "bend", name: "Height of a wave", kind: "number", min: 0, max: 100, unit: "%", any: ["waves"] },
        #{ id: "long", name: "Length of a wave", kind: "number", min: 20, max: 600, step: 5, any: ["waves"] },
        #{ id: "hand", name: "By hand", kind: "number", min: 0, max: 100, unit: "%", any: ["stripes", "checks", "waves"], hint: "Edges that waver, as if cut or painted." },
        #{ id: "ink", name: "Inks", kind: "picks", of: inks + [#{ id: "ground", name: "The ground" }], any: some, hint: "Which of the cloth's inks it prints in. With none picked, all of them." },
        #{ id: "strength", name: "Strength", kind: "number", min: 5, max: 100, unit: "%", any: some },
        #{ id: "mix", name: "Mix with what is under", kind: "choice", of: [#{ id: "normal", name: "Cover it" }, #{ id: "multiply", name: "Multiply" }, #{ id: "screen", name: "Screen" }, #{ id: "overlay", name: "Overlay" }, #{ id: "darken", name: "Darken" }, #{ id: "lighten", name: "Lighten" }, #{ id: "soft-light", name: "Soft light" }, #{ id: "difference", name: "Difference" }], any: some },
        #{ id: "seed", name: "Shuffle this layer", kind: "seed", any: PLACED + ["stripes", "checks", "waves"] },
    ];
    for i in 0..out.len() {
        let d = out[i];
        d.id = k + "_" + d.id;
        d.under = under;
        if "any" in d { d.when = #{ id: k + "_kind", any: d.remove("any") }; }
        out[i] = d;
    }
    out
}

// ---------------------------------------------------------------- colours and looks
/// id, name, ground, inks
const COLOURWAYS = [
    ["lagoon", "Lagoon", "#10383f", ["#2f8f83", "#8cc7a4", "#f2e3c0", "#ef8354"]],
    ["indigo", "Indigo", "#1f2f56", ["#f1ece0", "#8fa6cc", "#5673a8"]],
    ["reef", "Reef", "#f6ecd9", ["#e4572e", "#1b7f8c", "#f3a712", "#163a4a"]],
    ["matcha", "Matcha", "#eef0df", ["#6d8b4e", "#33502f", "#c6d29a", "#d98e73"]],
    ["persimmon", "Persimmon", "#d9572b", ["#fbe9d0", "#7c1f1d", "#f4a259"]],
    ["ink", "Ink on paper", "#f7f4ec", ["#201e19", "#77736a", "#b8b2a4"]],
    ["night", "Night garden", "#17171f", ["#c9485b", "#e8b04b", "#5a8f7b", "#efe6d8"]],
    ["sand", "Sand", "#e7d8bf", ["#a8693d", "#5d4030", "#fbf5e9", "#7d8f82"]],
    ["plum", "Plum", "#46203c", ["#eba9a0", "#c65c78", "#f6ddc3"]],
    ["sky", "Sky", "#bcd9e2", ["#fdfaf2", "#2c5d7c", "#ef7b5a"]],
];

/// name, ground, inks, the repeat, and what each layer has that LAYER hasn't
const LOOKS = [
    ["Lagoon leaves", "#0e3440", ["#1f7a74", "#58ab8e", "#f7e6c4", "#ef7f4d"], #{ w: 480, h: 480 },
        #{ kind: "scatter", pick: ["monstera", "palm"], size: 200, variety: 22, dense: 100, space: -24, ink: ["1", "2"], even: 90, seed: 3 },
        #{ kind: "scatter", pick: ["blade"], size: 70, dense: 34, space: 60, ink: ["3"], seed: 2 },
        #{ kind: "scatter", pick: ["hibiscus"], size: 138, variety: 18, dense: 70, space: 34, ink: ["4"], second: "parts", second_ink: "3", seed: 5 }],
    ["Red and cream", "#b3261e", ["#f8ead2"], #{ w: 380, h: 420 },
        #{ kind: "scatter", pick: ["fern", "sprig"], size: 120, variety: 20, dense: 70, space: 6, seed: 7 },
        #{ kind: "drop", pick: ["hibiscus"], size: 168, space: 16, up: "any", halo: 7 }],
    ["Night garden", "#16181f", ["#d95d6a", "#e8b04b", "#f3ead9", "#4f8a72"], #{ w: 420, h: 420 },
        #{ kind: "scatter", pick: ["sprig", "fern"], size: 120, dense: 90, space: -6, ink: ["4"] },
        #{ kind: "scatter", pick: ["daisy", "tulip", "six"], size: 92, variety: 35, dense: 95, space: 8, up: "sway", ink: ["1", "2", "3"], second: "parts", second_ink: "ground", seed: 4 }],
    ["Asanoha indigo", "#1f2f56", ["#f1ece0", "#f1ece0", "#33477a"], #{ w: 300, h: 260 },
        #{ kind: "asanoha", size: 100, line: 2.5, ink: ["1"], filled: true, second_ink: "3" }],
    ["Seigaiha", "#f5efe0", ["#1d4b73", "#6fa8bd"], #{ w: 360, h: 360 },
        #{ kind: "seigaiha", size: 120, line: 3.5, rings: 5, ink: ["1"], filled: true, second_ink: "2" }],
    ["Shippo gold", "#7b2230", ["#e3b45c", "#f3dcae"], #{ w: 300, h: 300 },
        #{ kind: "shippo", size: 100, line: 0, filled: true, second_ink: "1" },
        #{ kind: "grid", pick: ["spark"], size: 46, variety: 0, space: 118, up: "upright", ink: ["2"] }],
    ["Cut paper", "#f4ecdc", ["#1c4e80", "#e4572e", "#f2a71b", "#2a7f62", "#f0b7a4"], #{ w: 460, h: 460 },
        #{ kind: "scatter", pick: ["block", "half", "quarter", "arch", "bean", "lens"], size: 118, variety: 35, dense: 100, space: 3, even: 95, up: "quarter", ink: ["1", "2", "3", "4"], second: "cut", second_ink: "5", seed: 6 }],
    ["Pebble beach", "#d9d2c3", ["#f8f5ec", "#8e8f88", "#5c6462", "#b9a68a", "#33393a"], #{ w: 420, h: 420 },
        #{ kind: "scatter", pick: ["pebble"], size: 74, variety: 75, dense: 100, space: 5, even: 100, ink: [] }],
    ["Stripes and dots", "#fbf3e3", ["#2a6f97", "#e4572e"], #{ w: 384, h: 320 },
        #{ kind: "stripes", size: 64, broad: 62, hand: 30, ink: ["1", "2"] },
        #{ kind: "grid", pick: ["pebble"], size: 23, variety: 12, space: 178, loose: 5, ink: ["ground"] }],
    ["Linked petals", "#f3d9b1", ["#1f5f5b", "#d1495b", "#edae49"], #{ w: 420, h: 420 },
        #{ kind: "linked", pick: ["lens"], size: 78, variety: 0, space: 8, plump: 58, ink: [] }],
    ["Crest field", "#3b1f3f", ["#e7c9a0"], #{ w: 460, h: 640 },
        #{ kind: "diamond", pick: ["wreath", "commas", "diamonds", "fan"], size: 84, variety: 0, space: 32, up: "upright" },
        #{ kind: "goma", size: 44, line: 1, frame: false, strength: 22 }],
    ["Terrazzo", "#efe8dd", ["#c96f4a", "#2f4b4f", "#d9a441", "#8fa39a", "#b9aea0"], #{ w: 460, h: 460 },
        #{ kind: "scatter", pick: ["chip"], size: 12, variety: 60, dense: 45, space: 60, ink: ["2", "5"], seed: 9 },
        #{ kind: "scatter", pick: ["chip"], size: 68, variety: 85, dense: 100, space: 8, even: 90, ink: [], halo: 4 }],
    ["Tea things", "#e9eedd", ["#3d5a45", "#b5562f", "#f6f1e4"], #{ w: 420, h: 420 },
        #{ kind: "stripes", size: 14, broad: 44, ink: ["3"] },
        #{ kind: "drop", pick: ["bowl", "pot", "cup", "gourd"], size: 104, variety: 0, space: 30, up: "upright", ink: ["1", "2"], second: "parts", second_ink: "3" }],
    ["Tide", "#12466b", ["#2f7fa3", "#f4e9d2", "#f08a5d"], #{ w: 420, h: 420 },
        #{ kind: "waves", size: 35, broad: 34, bend: 34, long: 140, way: "across", ink: ["1"] },
        #{ kind: "scatter", pick: ["fish", "shell", "starfish"], size: 96, variety: 25, dense: 80, space: 22, up: "any", ink: ["2", "3"], second: "none", seed: 8 }],
];

/// a layer before anything is set on it
const LAYER = #{
    kind: "off", pick: ["leaf"], art_too: false, art_ink: false, size: 100, variety: 20, dense: 70, even: 60, space: 5, loose: 0, plump: 100,
    up: "any", outline: 0, halo: 0, second: "none", second_ink: "2", line: 3, frame: true, rings: 4, filled: false, broad: 50, way: "down",
    bend: 50, long: 120, hand: 0, ink: ["1"], strength: 100, mix: "normal", seed: 1,
};
/// a look by its name, as every dial's value: one look leaves nothing of another behind
fn look(name) {
    let l = LOOKS.find(|x| x[0] == name);
    let set = #{ ground: l[1], inks: l[2], colours: "own", scale: 100, seed: 1, wide: l[3].w, tall: l[3].h, vary: "1", lay: "cover", across: 2, down: 2, seam: false };
    if "vary" in l[3] { set.vary = l[3].vary; }
    for i in 0..3 {
        let own = LAYER;
        if i + 4 < l.len() { own += l[i + 4]; }
        for id in own.keys() { set[LAYERS[i][0] + "_" + id] = own[id]; }
    }
    set
}

// ---------------------------------------------------------------- the pieces
// Each is drawn about 0,0 and stands 100 tall, its tips at the top and the foot, so linked pieces touch.
// id, name, the room it takes (the share of its size that is the radius of a circle round it), and the most characters
// its outline comes to (the test holds these), which is how a full sheet is kept under what one outline holds.
const PIECES = [
    ["circle", "Circle", 0.5, 300], ["half", "Half circle", 0.4, 150], ["quarter", "Quarter", 0.42, 100], ["block", "Block", 0.52, 100],
    ["triangle", "Triangle", 0.4, 100], ["arch", "Arch", 0.45, 500], ["pebble", "Pebble", 0.44, 350], ["chip", "Chip", 0.36, 100],
    ["bean", "Bean", 0.42, 200], ["moon", "Moon", 0.4, 300], ["lens", "Lens", 0.36, 300], ["drop", "Drop", 0.36, 200],
    ["diamond", "Diamond", 0.36, 100], ["star", "Star", 0.42, 200], ["spark", "Spark", 0.34, 200], ["ring", "Ring", 0.5, 500], ["cross", "Cross", 0.42, 200],
    ["blade", "Blade", 0.3, 250], ["leaf", "Broad leaf", 0.36, 1250], ["bamboo", "Bamboo", 0.42, 1600], ["palm", "Palm frond", 0.42, 3800],
    ["monstera", "Split leaf", 0.44, 1700], ["fern", "Fern", 0.36, 3000], ["sprig", "Sprig", 0.36, 1500],
    ["five", "Five petals", 0.46, 2200], ["six", "Six petals", 0.46, 3000], ["seven", "Seven petals", 0.46, 3950], ["eight", "Eight petals", 0.46, 1550],
    ["hibiscus", "Hibiscus", 0.48, 4950], ["plumeria", "Plumeria", 0.47, 1600], ["daisy", "Daisy", 0.48, 3350], ["tulip", "Tulip", 0.38, 1050], ["lotus", "Lotus", 0.44, 1900],
    ["wreath", "Ring of petals", 0.5, 2400], ["commas", "Three commas", 0.5, 1150], ["diamonds", "Diamonds", 0.42, 450], ["fan", "Fan", 0.44, 2000], ["linked", "Linked circles", 0.48, 2500],
    ["bowl", "Tea bowl", 0.44, 350], ["cup", "Cup", 0.42, 350], ["pot", "Teapot", 0.46, 850], ["vase", "Vase", 0.36, 500], ["gourd", "Gourd", 0.36, 650],
    ["wave", "Wave", 0.44, 550], ["shell", "Shell", 0.44, 1200], ["fish", "Fish", 0.36, 1000], ["snail", "Spiral", 0.46, 2200], ["starfish", "Starfish", 0.42, 3300],
];

/// a petal or a leaf from 0,0 up to `long`, `wide` to each side, its belly at `at` of the way
fn petal(long, wide, at) {
    let y = -long * at;
    let up = -long * (at + (1.0 - at) * 0.38);
    let tip = -long * (1.0 - (1.0 - at) * 0.36);
    path(`M0 0C${wide * 0.55} ${y * 0.4} ${wide} ${y * 0.68} ${wide} ${y}C${wide} ${up} ${wide * 0.6} ${tip} 0 ${-long}C${-wide * 0.6} ${tip} ${-wide} ${up} ${-wide} ${y}C${-wide} ${y * 0.68} ${-wide * 0.55} ${y * 0.4} 0 0Z`)
}
/// a narrow leaf in half the points, for a frond of twenty
fn leaflet(long, wide) { path(`M0 0C${wide * 1.5} ${-long * 0.3} ${wide * 1.3} ${-long * 0.6} 0 ${-long}C${-wide * 1.3} ${-long * 0.6} ${-wide * 1.5} ${-long * 0.3} 0 0Z`) }
/// many outlines as one, whichever way round each was drawn
fn one(list) { joined(list.map(|s| s.grow(0))).grow(0) }
/// one shape again round 0,0, as one outline
fn spun(form, n) {
    let list = [];
    for i in 0..n { list.push(form.turn(360.0 * i / n, 0, 0)); }
    joined(list).grow(0)
}
/// a line with a round end, as an outline: a stem, a vein
fn stem(points, w) { smooth(points, false).line("#000000", w).round().drawn() }

/// a ring of points, each pushed in or out by chance: a pebble is never a circle
fn worn(seed, n, rough, flat) {
    let d = dice(seed);
    let out = [];
    for i in 0..n {
        let a = (i + d.roll(-0.22, 0.22)) * 6.2831853 / n;
        let r = 50.0 * (1.0 - rough * d.roll());
        out.push([r * a.cos() * flat, r * a.sin()]);
    }
    out
}

/// One piece: `body`, and `more`, its small parts (veins, a flower's heart), which are cut out of it or laid on in a
/// second ink. Some have several cuts, so a field of them isn't one stamp.
fn piece(id, cut) {
    switch id {
        // shapes
        "circle" => #{ body: circle(0, 0, 50) },
        "half" => #{ body: path("M0 -50A50 50 0 0 1 0 50Z") },
        "quarter" => #{ body: path("M-42 42L-42 -42A84 84 0 0 1 42 42Z") },
        "block" => #{ body: rect(-44, -44, 88, 88) },
        "triangle" => #{ body: path("M0 -50L50 36L-50 36Z") },
        "arch" => #{ body: path("M-42 50V-8A42 42 0 0 1 42 -8V50H25V-8A25 25 0 0 0 -25 -8V50ZM-13 50V-8A13 13 0 0 1 13 -8V50Z") },
        "pebble" => #{ body: smooth(worn(11 + cut * 7, 7, 0.26, 0.86), true) },
        "chip" => #{ body: poly(worn(3 + cut * 13, 4 + cut % 2, 0.55, 0.8), true) },
        "bean" => #{ body: path("M-6 -50C22 -54 38 -30 30 -8C26 4 26 10 31 22C40 44 12 58 -8 46C-30 33 -36 -44 -6 -50Z") },
        "moon" => #{ body: path("M16 -48A50 50 0 1 0 16 48A41 41 0 1 1 16 -48Z") },
        "lens" => #{ body: path("M0 -50A58 58 0 0 1 0 50A58 58 0 0 1 0 -50Z") },
        "drop" => #{ body: path("M0 -50C10 -22 32 -4 32 18A32 32 0 0 1 -32 18C-32 -4 -10 -22 0 -50Z") },
        "diamond" => #{ body: path("M0 -50L32 0L0 50L-32 0Z") },
        "star" => {
            let at = [];
            for i in 0..10 { let a = i * 0.62831853; let r = if i % 2 == 0 { 50.0 } else { 23.0 }; at.push([r * a.sin(), -r * a.cos()]); }
            #{ body: poly(at, true) }
        },
        "spark" => #{ body: path("M0 -50C4 -14 14 -4 50 0C14 4 4 14 0 50C-4 14 -14 4 -50 0C-14 -4 -4 -14 0 -50Z") },
        "ring" => #{ body: circle(0, 0, 50).cut(circle(0, 0, 27)) },
        "cross" => #{ body: path("M-16 -50H16V-16H50V16H16V50H-16V16H-50V-16H-16Z") },

        // leaves
        "blade" => #{ body: path("M0 50C-24 26 -24 -16 6 -50C22 -14 20 24 0 50Z"), more: path("M-0.6 40C-6 14 -4 -14 5 -36C-1 -12 0 14 1.4 40Z") },
        "leaf" => {
            let veins = [path("M-1.6 46C-2 14 -1 -14 0 -40C1 -14 2 14 1.6 46Z")];
            for i in 0..4 {
                let y = 26.0 - i * 15.0;
                let far = 26.0 - i * 3.6;
                veins.push(path(`M0 ${y}Q${far * 0.6} ${y - 6.0} ${far} ${y - 17.0}Q${far * 0.5} ${y - 9.0} 0 ${y - 4.0}Z`));
                veins.push(path(`M0 ${y - 4.0}Q${-far * 0.5} ${y - 9.0} ${-far} ${y - 17.0}Q${-far * 0.6} ${y - 6.0} 0 ${y}Z`));
            }
            #{ body: path("M0 50C-30 40 -42 14 -34 -10C-28 -30 -12 -40 0 -50C12 -40 28 -30 34 -10C42 14 30 40 0 50Z"), more: one(veins) }
        },
        "bamboo" => {
            let list = [];
            for l in [[-64.0, 44.0, -30.0], [-30.0, 58.0, -24.0], [6.0, 70.0, -20.0], [42.0, 56.0, -26.0], [78.0, 44.0, -33.0]] {
                list.push(petal(l[1], 6.4, 0.34).turn(l[0] + 180.0, 0, 0).move(0, l[2]));
            }
            list.push(stem([[5, -50], [2, -40], [0, -20]], 3));
            #{ body: one(list) }
        },
        "palm" => {
            let list = [stem([[-7, 50], [-4, 24], [0, -4], [3, -30]], 2.6), leaflet(24, 3.6).turn(8, 0, 0).move(3, -26)];
            for i in 0..9 {
                let t = i / 8.0;
                let long = 20.0 + 25.0 * (0.4 + t * 2.4).sin();
                let y = 26.0 - t * 54.0;
                let x = -4.0 + 7.0 * t;
                let lean = 84.0 - t * 52.0;
                list.push(leaflet(long, 3.7).turn(lean, 0, 0).move(x, y));
                list.push(leaflet(long, 3.7).turn(-lean + 6.0, 0, 0).move(x, y + 2.0));
            }
            #{ body: one(list) }
        },
        "monstera" => {
            let body = path("M0 34C-8 48 -30 46 -40 28C-52 6 -42 -20 -24 -34C-14 -42 -6 -45 0 -50C6 -45 14 -42 24 -34C42 -20 52 6 40 28C30 46 8 48 0 34Z");
            let slits = [];
            for s in [[30.0, 118.0, 11.0], [12.0, 94.0, 11.0], [-6.0, 72.0, 9.0], [-22.0, 52.0, 6.5]] {
                let form = path(`M0 -13C${s[2] * 0.35} -18 ${s[2] * 0.5} -40 ${s[2]} -62L${-s[2]} -62C${-s[2] * 0.5} -40 ${-s[2] * 0.35} -18 0 -13Z`);
                slits.push(form.turn(s[1], 0, 0).move(1, s[0]));
                slits.push(form.turn(-s[1], 0, 0).move(-1, s[0]));
            }
            #{ body: body.cut(one(slits)).unite(stem([[0, 50], [0.5, 42], [0, 30]], 3)), more: path("M-1.3 36L0 -40L1.3 36Z") }
        },
        "fern" => {
            let list = [stem([[0, 50], [1, 20], [0, -10], [0, -40]], 2.2), leaflet(13, 3).move(0, -37)];
            for i in 0..9 {
                let t = i / 8.0;
                let long = 33.0 * (1.0 - t * 0.78) * (0.72 + 0.28 * (t * 5.0 + 0.6).sin());
                let y = 34.0 - t * 74.0;
                list.push(leaflet(long, 3.4 - t * 1.2).turn(66, 0, 0).move(0, y));
                list.push(leaflet(long, 3.4 - t * 1.2).turn(-66, 0, 0).move(0, y + 2.6));
            }
            #{ body: one(list) }
        },
        "sprig" => {
            let list = [stem([[-3, 50], [2, 22], [-2, -6], [0, -28]], 2.4), petal(27, 7.5, 0.55).move(0, -23)];
            for l in [[1.0, 30.0, 58.0], [2.0, 20.0, -52.0], [-1.0, 2.0, 52.0], [-2.0, -8.0, -50.0]] {
                list.push(petal(28, 8, 0.6).turn(l[2], 0, 0).move(l[0], l[1]));
            }
            #{ body: one(list) }
        },

        // flowers
        "five" => #{ body: spun(circle(0, -28, 20.5), 5).unite(circle(0, 0, 18)), more: one([circle(0, 0, 6), spun(circle(0, -13, 2.2), 5), spun(rect(-0.8, -12, 1.6, 9), 5)]) },
        "six" => #{ body: spun(petal(50, 13.5, 0.55), 6), more: spun(petal(24, 2.2, 0.5).move(0, -6), 6).unite(circle(0, 0, 5)) },
        "seven" => #{ body: spun(path("M0 -4C16 -18 24 -36 12 -48C6 -51 3 -47 0 -44C-3 -47 -6 -51 -12 -48C-24 -36 -16 -18 0 -4Z").scale(0.86, 1, 0, 0), 7), more: spun(circle(0, -14, 2.4), 7).unite(circle(0, 0, 7)) },
        "eight" => #{ body: spun(path("M0 0C9 -20 14 -34 13 -44L5 -50L0 -46L-5 -50L-13 -44C-14 -34 -9 -20 0 0Z"), 8), more: circle(0, 0, 8) },
        "hibiscus" => {
            let form = smooth([[0, -3], [10, -16], [21, -31], [20.5, -42], [12, -44.5], [5, -50], [-4, -46], [-13, -48], [-22, -40], [-19, -27], [-9, -14]], true);
            let dots = [];
            for q in [[13, -30], [18, -28], [12, -35], [19, -34], [16, -39]] { dots.push(circle(q[0], q[1], 2.6)); }
            dots.push(path("M-2.6 1C2 -10 8 -22 15.4 -35L17.6 -34C13 -20 8 -8 2.6 2Z"));
            #{ body: spun(form, 5).unite(circle(0, 0, 9)), more: one(dots).unite(spun(petal(17, 3.2, 0.45), 5)) }
        },
        "plumeria" => #{
            body: spun(path("M-1 -2C-14 -10 -22 -28 -13 -42C-4 -54 16 -48 20 -33C22 -22 12 -10 3 -3Z").turn(6, 0, 0), 5),
            more: spun(path("M0 1C-5 -6 -5 -14 -1 -21C3 -14 4 -6 0 1Z"), 5),
        },
        "daisy" => #{ body: spun(petal(50, 5.2, 0.72), 13).unite(circle(0, 0, 14)), more: circle(0, 0, 10) },
        "tulip" => #{
            body: one([path("M0 6C-24 6 -26 -20 -20 -46C-14 -42 -10 -36 -8 -31C-6 -38 -3 -45 0 -50C3 -45 6 -38 8 -31C10 -36 14 -42 20 -46C26 -20 24 6 0 6Z"), stem([[0, 4], [0.6, 26], [-0.5, 49]], 3), path("M0 48C-20 42 -27 24 -25 2C-14 14 -3 26 0 48Z"), path("M0 48C17 44 23 30 23 12C12 21 3 32 0 48Z")]),
            more: path("M-8 -28C-5 -16 -5 -8 -6 0C-10 -8 -11 -18 -8 -28ZM8 -28C11 -18 10 -8 6 0C5 -8 5 -16 8 -28Z"),
        },
        "lotus" => {
            let list = [];
            for l in [[-84.0, 44.0], [84.0, 44.0], [-57.0, 54.0], [57.0, 54.0], [-29.0, 62.0], [29.0, 62.0]] {
                let form = petal(l[1], 12, 0.5).turn(l[0], 0, 0).move(0, 24);
                list.push(form);
            }
            // each petal in front parts the ones behind it by a thin line
            let front = petal(68, 14, 0.5).move(0, 24);
            let back = joined([one([list[4], list[5]])]).cut(front.grow(1.8));
            let mid = one([list[2], list[3]]).cut(one([list[4], list[5], front]).grow(1.8));
            let low = one([list[0], list[1]]).cut(one([list[2], list[3], list[4], list[5], front]).grow(1.8));
            #{ body: one([front, back, mid, low]), more: petal(40, 4, 0.5).move(0, 14) }
        },

        // crests: a ring or a turn of one form
        "wreath" => #{ body: one([circle(0, 0, 50).cut(circle(0, 0, 44)), spun(petal(39, 11.5, 0.6), 6)]), more: circle(0, 0, 5) },
        "commas" => {
            let form = path("M-17 -22C-17 -40 -7 -50 6 -49.6A50 50 0 0 1 41 28.7C45 10 40 -12 17 -22A17 17 0 0 1 -17 -22Z");
            #{ body: spun(form, 3) }
        },
        "diamonds" => {
            let form = path("M0 -50L40 0L0 50L-40 0Z");
            let small = form.scale(0.3, 0.3, 0, 0);
            #{ body: one([form.cut(form.scale(0.84, 0.84, 0, 0)), small.move(0, -20), small.move(0, 20), small.move(-16, 0), small.move(16, 0)]) }
        },
        "fan" => {
            let list = [];
            for i in 0..7 { list.push(path("M-1.2 0L-7.4 -80A80.4 80.4 0 0 1 7.4 -80L1.2 0Z").turn(-54.0 + i * 18.0, 0, 0).move(0, 40)); }
            #{ body: joined(list).cut(circle(0, 40, 30).cut(circle(0, 40, 26))).unite(circle(0, 40, 6)).scale(0.8, 0.98, 0, 0) }
        },
        "linked" => {
            let list = [];
            for i in 0..3 {
                let a = i * 2.0943951;
                list.push(circle(21.0 * a.sin(), -21.0 * a.cos(), 28).cut(circle(21.0 * a.sin(), -21.0 * a.cos(), 21.5)));
            }
            #{ body: one(list) }
        },

        // cups and vessels
        "bowl" => #{ body: path("M-50 -30C-50 6 -34 26 -16 29L-18 38H18L16 29C34 26 50 6 50 -30Z"), more: path("M-47.6 -12Q-24 -4 0 -12T47.6 -12L45 -4Q24 4 0 -4T-45 -4Z") },
        "cup" => #{ body: path("M-32 -44H32L27 38C26 46 20 50 12 50H-12C-20 50 -26 46 -27 38Z"), more: path("M-31 -26L31 -26L30.4 -18L-30.4 -18ZM-30 -12L30 -12L29.8 -9L-29.8 -9Z") },
        "pot" => #{
            body: one([path("M-24 -20C-38 -12 -42 18 -24 32H20C38 20 36 -12 20 -20Z"), rect(-13, -28, 22, 6), circle(-2, -31, 5), path("M28 12C38 8 40 -10 50 -16L44 -22C34 -16 32 -4 24 -4Z"), path("M-26 -14C-54 -22 -56 22 -28 20L-28 14C-46 14 -44 -12 -28 -7Z")]),
            more: path("M-34.6 -2H33.6L33.8 3H-35.4Z"),
        },
        "vase" => #{ body: path("M-13 -50H13C13 -42 8 -36 9 -28C11 -14 30 -8 30 14C30 32 20 42 15 50H-15C-20 42 -30 32 -30 14C-30 -8 -11 -14 -9 -28C-8 -36 -13 -42 -13 -50Z"), more: path("M-28.6 6H28.6L29.8 11H-29.8ZM-29.8 16H29.8L29 21H-29Z") },
        "gourd" => #{ body: path("M-5 -50H5C5 -44 4 -41 8 -37C20 -30 20 -14 11 -7C8 -4 9 -2 12 0C40 12 36 50 14 50H-14C-36 50 -40 12 -12 0C-9 -2 -8 -4 -11 -7C-20 -14 -20 -30 -8 -37C-4 -41 -5 -44 -5 -50Z"), more: path("M-12.4 -5C-5 -2 5 -2 12.4 -5L11 0C5 2 -5 2 -11 0Z") },

        // the sea
        "wave" => #{ body: path("M-50 38C-38 2 -20 -34 14 -36C38 -37 50 -18 48 -2C46 12 30 16 22 6C17 -1 22 -9 29 -7C24 -18 6 -14 4 4C2 24 24 34 50 38Z"), more: path("M-36 32C-24 4 -12 -18 8 -26C-6 -12 -14 8 -10 32ZM-3 32C-6 22 -5 14 -3 8C0 20 8 28 20 32Z") },
        "shell" => {
            let ribs = [];
            for i in 0..6 { ribs.push(path("M-0.5 -14L-1.7 -70L1.7 -70L0.5 -14Z").turn(-43.0 + i * 17.2, 0, 0).move(0, 40)); }
            // seven scallops round the foot, each as wide as its share of the turn
            let d = "M-8 40";
            for i in 0..8 {
                let a = (-60.0 + i * 17.2).to_radians();
                d += if i == 0 { "L" } else { "A12.6 12.6 0 0 1 " } + `${80.0 * a.sin()} ${40.0 - 80.0 * a.cos()}`;
            }
            #{ body: one([path(d + "L8 40Z"), path("M-17 50L-7 34H7L17 50Z")]).scale(0.74, 0.96, 0, 0), more: one(ribs).scale(0.74, 0.96, 0, 0) }
        },
        "fish" => #{ body: path("M0 -50C20 -34 24 -4 6 24C8 34 16 42 22 50C12 48 4 46 0 42C-4 46 -12 48 -22 50C-16 42 -8 34 -6 24C-24 -4 -20 -34 0 -50Z"), more: one([circle(-6, -33, 2.4), circle(6, -33, 2.4), path("M-15 -20Q0 -8 15 -20L15.4 -16Q0 -3 -15.4 -16ZM-14 -6Q0 5 14 -6L13 -2Q0 9 -13 -2ZM-10 8Q0 16 10 8L8.4 12Q0 19 -8.4 12Z")]) },
        "snail" => {
            let at = [];
            for i in 0..23 { let t = i / 22.0; let a = t * 15.2; let r = 4.0 + 40.0 * t; at.push([r * a.cos(), r * a.sin()]); }
            #{ body: stem(at, 8.5) }
        },
        "starfish" => {
            let holes = [];
            for i in 0..2 { holes.push(circle(0, -14.0 - i * 13.0, 2.8 - i * 0.6)); }
            #{ body: spun(path("M-10 -4C-9 -24 -7 -40 -4 -47Q0 -53 4 -47C7 -40 9 -24 10 -4L0 6Z"), 5).soften(5), more: spun(joined(holes), 5) }
        },
        _ => #{ body: circle(0, 0, 50) },
    }
}
/// how many cuts of a piece there are
fn cuts(id) { if id == "pebble" { 4 } else if id == "chip" { 6 } else { 1 } }

// ---------------------------------------------------------------- the cloth
// The most characters one path is given (a drawing refuses one over 400,000) and a whole layer (4,000,000 for a drawing).
const PATH_CHARS = 240000.0;
const LAYER_CHARS = 800000.0;

fn draw(p) {
    let k = p.scale / 100.0;
    let c = #{ w: p.wide * k, h: p.tall * k, vary: parse_int(p.vary), ground: p.ground, inks: p.inks };
    for way in COLOURWAYS { if way[0] == p.colours { c.ground = way[2]; c.inks = way[3]; } }
    if p.lay == "count" {
        c.sw = c.w * p.across.round();
        c.sh = c.h * p.down.round();
    } else {
        c.sw = p.w;
        c.sh = p.h;
        // a repeat holds at least a piece, so a small one on a large sheet is only so many times over
        let over = max(1.0, max(c.sw / (c.w * 20.0), c.sh / (c.h * 20.0)));
        for i in 0..3 {
            let own = LAYERS[i][0] + "_";
            let kind = p[own + "kind"];
            if !(kind in PLACED) { continue; }
            let chars = if type_of(p[own + "art"]) == "map" { 5000.0 } else { 0.0 };
            for m in PIECES { if m[0] in p[own + "pick"] { chars = max(chars, reckoned(m[3], #{ second: p[own + "second"] })); } }
            chars *= if kind == "linked" { 9.0 } else if kind == "scatter" { 1.0 } else { 2.0 } * if p[own + "halo"] > 0.0 { 2.0 } else { 1.0 };
            let block = c.w * c.h * c.vary * c.vary;
            let size = min(p[own + "size"] * k, largest(c));
            while (c.sw + size * over) * (c.sh + size * over) * chars / (block * over * over) > LAYER_CHARS && over < 100.0 { over *= 1.1; }
        }
        if over > 1.0 {
            say("The repeat is drawn larger than asked: a drawing holds no more of them. A smaller sheet or simpler pieces make room.");
            c.w *= over;
            c.h *= over;
            k *= over;
        }
    }
    let out = [rect(0, 0, c.sw, c.sh).fill(c.ground).named("Ground").edits("ground")];
    for i in 0..3 {
        // a layer's own dials, without its letter, with every length at the cloth's scale
        let l = #{ name: LAYERS[i][1] };
        let own = LAYERS[i][0] + "_";
        for id in p.keys() { if id.starts_with(own) { l[id.sub_string(2)] = p[id]; } }
        if l.kind == "off" { continue; }
        for id in ["size", "outline", "halo", "line", "long"] { l[id] *= k; }
        l.hues = if l.ink.len() == 0 { c.inks } else { l.ink.map(|x| ink(x, c)) };
        l.second_ink = ink(l.second_ink, c);
        l.seed = (l.seed * 7919 + p.seed * 104729 + i * 31).to_int();
        let made = if l.kind in PLACED { pieces(l, c) } else if l.kind in RULED { ruled(l, c) } else { lattice(l, c) };
        if made.len() == 0 { continue; }
        let g = group(l.name, made).edits(own + "kind");
        if l.strength < 100.0 { g = g.fade(l.strength / 100.0); }
        out.push(if l.mix == "normal" { g } else { g.mix(l.mix) });
    }
    if p.seam {
        let line = max(1.0, min(c.sw, c.sh) / 450.0);
        let show = ink_on(c.ground);
        // where the scatter varies, the block of repeats is the one that comes round
        let n = if p.a_kind in PLACED || p.b_kind in PLACED || p.c_kind in PLACED { c.vary } else { 1 };
        out.push(rect(0, 0, c.w * n, c.h * n).line(show, line * 1.5).dash(line * 6.0).inside().named("Seam").job("skip").edits("seam"));
    }
    let cloth = [window(0, 0, c.sw, c.sh, out).named("Cloth")];
    // only a number of repeats says how large the sheet is
    if p.lay == "count" { #{ shapes: cloth, w: c.sw, h: c.sh } } else { cloth }
}

/// an ink by its dial; past the last one they come round again
fn ink(which, c) { if which == "ground" { c.ground } else { c.inks[(parse_int(which) - 1) % c.inks.len()] } }

// ---------------------------------------------------------------- pieces
/// Everything a layer puts down, worked out once: for each piece picked its cuts, each `body` and `over` (what the
/// second ink prints), drawn 100 tall about 0,0.
fn kit(l) {
    let out = [];
    let given = type_of(l.art) == "map";
    let d = dice(l.seed + 5);
    if given {
        let a = l.art;
        let s = 100.0 / max(max(a.w, a.h), 0.001);
        let mine = if l.art_ink && type_of(a.outline) != "()" {
            let body = joined([a.outline.move(-a.w / 2.0, -a.h / 2.0).scale(s, s, 0, 0).simpler(0.15)]);
            #{ body: body, chars: reckoned(5000.0, l) } + if l.second == "cut" && l.outline == 0.0 { snips(body, d) } else { #{} }
        } else {
            #{ own: a.shape.move(-a.w / 2.0, -a.h / 2.0).scale(s, s, 0, 0), chars: 0.0 }
        };
        mine.room = 0.42 * min(1.0, 0.5 + 0.5 * min(a.w, a.h) / max(max(a.w, a.h), 0.001));
        out.push([mine]);
    }
    if given && !l.art_too { return out; }
    for m in PIECES {
        if !(m[0] in l.pick) { continue; }
        let all = [];
        for i in 0..cuts(m[0]) {
            let one = piece(m[0], i);
            // every outline the same way round, so two that lie over each other never make a hole
            let body = one.body.grow(0);
            let own = #{ room: m[2], chars: reckoned(m[3], l) };
            if "more" in one {
                if l.second == "parts" && l.outline == 0.0 { own.over = [joined([one.more.grow(0)])]; } else { body = body.cut(one.more); }
            }
            own.body = joined([body]);
            if l.second == "cut" && l.outline == 0.0 { own += snips(body, d); }
            all.push(own);
        }
        out.push(all);
    }
    out
}
/// An outline as scissors cut it, four ways; a piece takes one of them. `over` is the second colour's part, and `under`
/// the first's, which stops just under it: whole, its edge would show as a hair round the second.
fn snips(body, d) {
    let over = [];
    let under = [];
    for n in 0..4 {
        let bow = d.roll(-16.0, 16.0);
        let by = d.roll(-4.0, 22.0);
        let turn = n * 90.0 + d.roll(0.0, 90.0);
        // half the plane, its edge a little bowed
        let half = path(`M-120 0C-40 ${bow} 40 ${bow} 120 0L120 160L-120 160Z`);
        over.push(joined([body.common(half.move(0, by).turn(turn, 0, 0))]));
        under.push(joined([body.cut(half.move(0, by + 0.8).turn(turn, 0, 0))]));
    }
    #{ over: over, under: under }
}
/// the most characters a piece comes to: cut in two, its outline is there twice over, and the cut's own edge
fn reckoned(chars, l) { if l.second == "cut" { chars * 1.7 + 250.0 } else { chars * 1.0 } }

/// a piece much larger than the block it is spread over would only lie on itself, again and again
fn largest(c) { 1.5 * c.vary * min(c.w, c.h) }

fn pieces(l, c) {
    let set = kit(l);
    if set.len() == 0 { return []; }
    if l.size > largest(c) {
        say("The pieces are smaller than asked: they are far larger than the repeat.");
        l.size = largest(c);
    }
    let bw = c.w * c.vary;
    let bh = c.h * c.vary;
    let size = l.size;
    let kinds = set.len();
    let room = 0.0;
    let chars = 0.0;
    let own = false;
    for g in set {
        room += g[0].room / kinds;
        chars += g[0].chars / kinds;
        if "own" in g[0] { own = true; }
    }
    // how many of each piece the sheet shows, and so how many pieces a repeat may hold
    let shown = (c.sw + size) * (c.sh + size) / (bw * bh);
    let most = min(1200.0, LAYER_CHARS / (max(chars, 1.0) * shown));
    if l.halo > 0.0 { most /= 2.0; }
    // art in its own colours goes in shape by shape, and a drawing holds 4,000
    if own { most = min(most, 160.0 / shown); }
    most = max(1.0, most.floor());
    let d = dice(l.seed);
    let at = if l.kind == "scatter" { scattered(l, bw, bh, set, room, most, d) } else if l.kind == "linked" { linked(l, bw, bh, kinds, most, d) } else { ordered(l, bw, bh, kinds, most) };

    // where pieces lie over each other they go down in turns, or every second colour would lie on top of every piece
    let turns = if l.space < 0.0 && l.kind != "linked" { min(6, at.len()) } else { 1 };
    let inks = l.hues.len();
    let bins = [];
    let over = [];
    let whole = [];
    for i in 0..turns * inks { bins.push(#{ chars: 0.0, list: [] }); }
    for i in 0..turns { over.push(#{ chars: 0.0, list: [] }); whole.push([]); }
    for n in 0..at.len() {
        // where, how large, which of the kit, how it is turned, how plump, and its turn among the inks (-1: by chance)
        let q = at[n];
        let x0 = q[0];
        let y0 = q[1];
        let tall = q[2];
        let plump = q[5];
        let cutsof = set[q[3]];
        let one = cutsof[(d.roll() * cutsof.len()).to_int()];
        let deg = q[4] + switch if l.kind == "linked" { "upright" } else { l.up } {
            "sway" => d.roll(-26.0, 26.0),
            "flip" => if d.roll() < 0.5 { 180.0 } else { 0.0 },
            "quarter" => (d.roll() * 4.0).floor() * 90.0,
            "any" => d.roll() * 360.0,
            _ => 0.0,
        };
        // rolled whether it is used or not, so one dial never reshuffles another's choices
        let hue = d.roll();
        let snipped = d.roll();
        let t = n * turns / at.len();
        let bin = t * inks + if q[6] >= 0 { q[6] % inks } else { (hue * inks).to_int() };
        let s = tall / 100.0;
        let top = ();
        let body = ();
        if "own" in one { body = one.own.scale(s * plump, s, 0, 0).turn(deg, 0, 0); } else { body = if "under" in one { one.under[(snipped * 4.0).to_int()] } else { one.body }.scale(s * plump, s, 0, 0).turn(deg, 0, 0); }
        if "over" in one { top = one.over[(snipped * one.over.len()).to_int()].scale(s * plump, s, 0, 0).turn(deg, 0, 0); }
        // once for every repeat the sheet shows it in: over an edge it is there again at the other
        let reach = tall * 0.75 * max(1.0, plump) + l.outline;
        let i0 = ((-reach - x0) / bw).ceiling().to_int();
        let i1 = ((c.sw + reach - x0) / bw).floor().to_int();
        let j0 = ((-reach - y0) / bh).ceiling().to_int();
        let j1 = ((c.sh + reach - y0) / bh).floor().to_int();
        for j in j0..j1 + 1 {
            for i in i0..i1 + 1 {
                let x = x0 + i * bw;
                let y = y0 + j * bh;
                if "own" in one { whole[t].push(body.move(x, y)); continue; }
                bins[bin].list.push(body.move(x, y));
                bins[bin].chars += one.chars;
                if type_of(top) != "()" { over[t].list.push(top.move(x, y)); over[t].chars += one.chars; }
            }
        }
    }
    let out = [];
    for t in 0..turns {
        if l.halo > 0.0 {
            let rim = #{ chars: 0.0, list: [] };
            for i in 0..inks { rim.chars += bins[t * inks + i].chars; rim.list += bins[t * inks + i].list; }
            for one in together(rim) { out.push(one.fill(c.ground).line(c.ground, l.halo * 2.0 + l.outline).round().named("Clear round")); }
        }
        for i in 0..inks {
            for one in together(bins[t * inks + i]) {
                let color = l.hues[i % l.hues.len()];
                out.push(if l.outline > 0.0 { one.line(color, l.outline).round() } else { one.fill(color) }.named("Pieces"));
            }
        }
        for one in together(over[t]) { out.push(one.fill(l.second_ink).named(if l.second == "cut" { "Cut paper" } else { "Small parts" })); }
        out += whole[t];
    }
    out
}
/// many outlines as few paths, none longer than a drawing takes
fn together(bin) {
    let out = [];
    let n = bin.list.len();
    if n == 0 { return out; }
    let each = max(1, (n * PATH_CHARS / max(bin.chars, 1.0)).to_int());
    let i = 0;
    while i < n {
        let all = joined(bin.list.extract(i, each));
        // scissors that missed every piece leave nothing
        if all.w > 0.0 { out.push(all); }
        i += each;
    }
    out
}
fn fewer() { say("Fewer pieces than asked: a drawing holds no more. A larger size, a smaller sheet or simpler pieces make room."); }

/// Spread by chance, each clear of the rest, the largest first so the small ones fill in between.
fn scattered(l, bw, bh, set, room, most, d) {
    let gap = l.size * l.space / 100.0;
    let r = max(l.size * room + gap / 2.0, l.size * 0.1);
    let want = max(1.0, 1.15 * (0.06 + 0.94 * l.dense / 100.0) * bw * bh / (PI() * r * r));
    if want > most { fewer(); want = most; }
    let sizes = [];
    for i in 0..want.to_int() { sizes.push(l.size * max(0.15, 1.0 + (d.roll() * 2.0 - 1.0) * l.variety / 100.0)); }
    sizes.sort();
    sizes.reverse();
    let kinds = [];
    let radii = [];
    for s in sizes { let k = (d.roll() * set.len()).to_int(); kinds.push(k); radii.push(s * set[k][0].room); }
    packed(bw, bh, radii, gap, l.even / 100.0, l.seed).map(|q| [q[0], q[1], sizes[q[2]], kinds[q[2]], 0.0, 1.0, -1])
}

/// In rows: straight, every other column dropped half a step, or on the diagonal. The kinds take turns.
fn ordered(l, bw, bh, kinds, most) {
    let pitch = max(l.size * (1.0 + l.space / 100.0), l.size * 0.25);
    let across = 1.0;
    let down = 1.0;
    let by = [1, 1];
    if l.kind == "drop" { across = 0.9; by = [2, 1]; }
    if l.kind == "diamond" { across = 1.41421356; down = 0.70710678; by = [1, 2]; }
    if bw * bh / (pitch * pitch * across * down) > most { fewer(); pitch = (bw * bh / (most * across * down)).sqrt(); }
    // a whole number of turns to the repeat, where the repeat has room for it
    let whole = |long, step, by| {
        let all = if kinds % by == 0 { kinds } else { kinds * by };
        let n = (long / step / all).round().to_int() * all;
        if n > 0 && kinds < 5 { n } else { max(1, (long / step / by).round().to_int()) * by }
    };
    // on the diagonal a row is all of one kind, so only the rows need to come round
    let cols = if l.kind == "diamond" { max(1, (bw / pitch / across).round().to_int()) } else { whole.call(bw, pitch * across, by[0]) };
    let rows = whole.call(bh, pitch * down, by[1]);
    let d = dice(l.seed + 11);
    let out = [];
    for j in 0..rows {
        for i in 0..cols {
            let x = i + 0.5 + if l.kind == "diamond" && j % 2 == 1 { 0.5 } else { 0.0 } + d.roll(-0.5, 0.5) * l.loose / 100.0;
            let y = j + 0.5 + if l.kind == "drop" && i % 2 == 1 { 0.5 } else { 0.0 } + d.roll(-0.5, 0.5) * l.loose / 100.0;
            let size = l.size * max(0.15, 1.0 + (d.roll() * 2.0 - 1.0) * l.variety / 100.0);
            let nth = if l.kind == "diamond" { j } else { i + j };
            out.push([x * bw / cols, y * bh / rows, size, nth % kinds, 0.0, 1.0, nth]);
        }
    }
    out
}

/// Tip to tip: places spread evenly, and a piece stretched between every two that are neighbours. The net has no
/// crossings, so pieces meet at the places like petals.
fn linked(l, bw, bh, kinds, most, d) {
    let r = l.size * 0.43;
    let want = 1.4 * bw * bh / (PI() * r * r);
    // about two links to a place
    let hold = min(500.0, most / 2.0);
    if want > hold * 1.6 { fewer(); r *= (want / (hold * 1.6)).sqrt(); want = hold * 1.6; }
    let radii = [];
    for i in 0..max(3, want.to_int()) { radii.push(r); }
    let at = packed(bw, bh, radii, 0, 1, l.seed);
    let out = [];
    for n in neighbours(at, bw, bh) {
        let long = (n[2] * n[2] + n[3] * n[3]).sqrt();
        let size = long * clamp(1.0 - l.space / 100.0, 0.2, 1.3) * (1.0 - 0.6 * d.roll() * l.variety / 100.0);
        let deg = n[3].atan(n[2]).to_degrees() + if d.roll() < 0.5 { 90.0 } else { 270.0 };
        out.push([at[n[0]][0] + n[2] / 2.0, at[n[0]][1] + n[3] / 2.0, size, (d.roll() * kinds).to_int(), deg, l.plump / 100.0, -1]);
    }
    out
}

// ---------------------------------------------------------------- lattices and lines
/// The size a cell must have for a sheet of them to fit in a drawing: `chars` to a cell `tall` times as high as wide.
fn roomy(l, c, chars, tall) {
    let least = max(max(c.sw / 56.0, c.sh / (56.0 * tall)), (c.sw * c.sh * chars / (tall * LAYER_CHARS)).sqrt());
    if l.size >= least { return l.size; }
    say("The lattice is larger than asked: a drawing holds no more cells than this. A smaller sheet makes room.");
    least
}
/// One cell over the sheet and a cell beyond it on every side, as few paths.
fn laid(cell, w, h, c, chars) {
    let nx = min(60, (c.sw / w).ceiling().to_int() + 2);
    let ny = min(60, (c.sh / h).ceiling().to_int() + 2);
    let each = clamp((PATH_CHARS / (chars * nx)).floor(), 1, 60).to_int();
    let out = [];
    let j = 0;
    while j < ny {
        out += tiled([joined([cell]).move(-w, (j - 1) * h)], w, h, nx, min(each, ny - j));
        j += each;
    }
    out
}

fn lattice(l, c) { if l.kind == "shippo" { shippo(l, c) } else if l.kind == "seigaiha" { seigaiha(l, c) } else { kumiko(l, c) } }

/// Kumiko: a grid of triangles, and in each the thin pieces that make its figure.
fn kumiko(l, c) {
    let size = roomy(l, c, 420.0, 1.73);
    // the triangles that come nearest to even ones, of the few counts near the size asked for
    let fit = ();
    let n0 = max(1, (c.w / size).round().to_int());
    for n in [n0, n0 - 1, n0 + 1] {
        if n < 1 { continue; }
        let a = c.w / n;
        let pairs = max(1.0, (c.h / (a * 1.7320508)).round());
        let off = (c.h / pairs / (a * 1.7320508)).ln().abs() + if n == n0 { 0.0 } else { 0.03 };
        if type_of(fit) == "()" || off < fit.off { fit = #{ off: off, a: a, h: c.h / pairs / 2.0 }; }
    }
    let a = fit.a;
    let h = fit.h;
    // the four triangles a cell of the repeat holds, two rows of a pair
    let threes = [
        [[0.0, 0.0], [a, 0.0], [a / 2.0, h]], [[a, 0.0], [a * 1.5, h], [a / 2.0, h]],
        [[a / 2.0, h], [a * 1.5, h], [a, h * 2.0]], [[a * 1.5, h], [a * 2.0, h * 2.0], [a, h * 2.0]],
    ];
    let mid = |p, q| [(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0];
    let to = |p| `${p[0]} ${p[1]}`;
    let fine = "";
    let fill = "";
    for n in 0..4 {
        let t = threes[n];
        let m = [(t[0][0] + t[1][0] + t[2][0]) / 3.0, (t[0][1] + t[1][1] + t[2][1]) / 3.0];
        let e = [mid.call(t[0], t[1]), mid.call(t[1], t[2]), mid.call(t[2], t[0])];
        if l.kind == "asanoha" || l.kind == "yae" { fine += `M${to.call(t[0])}L${to.call(m)}L${to.call(t[1])}M${to.call(m)}L${to.call(t[2])}`; }
        if l.kind == "goma" || l.kind == "yae" { fine += `M${to.call(e[0])}L${to.call(e[1])}L${to.call(e[2])}Z`; }
        if l.kind == "kikko" { fine += `M${to.call(e[0])}L${to.call(m)}L${to.call(e[1])}M${to.call(m)}L${to.call(e[2])}`; }
        if (l.kind == "goma" || l.kind == "yae") && n % 2 == 0 { fill += `M${to.call(e[0])}L${to.call(e[1])}L${to.call(e[2])}Z`; }
        if l.kind == "mitsukude" && n % 2 == 0 { fill += `M${to.call(t[0])}L${to.call(t[1])}L${to.call(t[2])}Z`; }
    }
    for q in [[0.0, 0.0], [a / 2.0, h]] {
        let x = q[0];
        let y = q[1];
        // hemp leaf: one of its three ways of lozenge. tortoiseshell: a smaller shell in each
        if l.kind == "asanoha" { fill += `M${x} ${y}L${x + a / 2.0} ${y - h / 3.0}L${x + a} ${y}L${x + a / 2.0} ${y + h / 3.0}Z`; }
        if l.kind == "kikko" {
            let u = a * 0.27;
            let v = h * 0.18;
            fill += `M${x} ${y - v * 2.0}L${x + u} ${y - v}L${x + u} ${y + v}L${x} ${y + v * 2.0}L${x - u} ${y + v}L${x - u} ${y - v}Z`;
        }
    }
    let out = [];
    if l.filled { for s in laid(path(fill), a, h * 2.0, c, 160.0) { out.push(s.fill(l.second_ink).named("Filled")); } }
    if l.line == 0.0 { return out; }
    if l.frame || l.kind == "mitsukude" {
        // whole lines from edge to edge, so nothing shows where they cross
        let d = "";
        for j in -1..(c.sh / h).ceiling().to_int() + 2 { d += `M${-a} ${j * h}L${c.sw + a} ${j * h}`; }
        let rows = (c.sh / h).ceiling().to_int() + 1;
        let lean = a / 2.0;
        for i in -(rows / 2 + 2)..(c.sw / a).ceiling().to_int() + rows / 2 + 3 {
            let x = i * a;
            d += `M${x - lean} ${-h}L${x + rows * lean} ${rows * h}M${x + lean} ${-h}L${x - rows * lean} ${rows * h}`;
        }
        out.push(path(d).line(l.hues[0], l.line * if fine == "" { 1.0 } else { 1.4 }).named("Frame"));
    }
    if fine != "" { for s in laid(path(fine), a, h * 2.0, c, 320.0) { out.push(s.line(l.hues[1 % l.hues.len()], l.line).round().named("Lattice")); } }
    out
}

/// Seven treasures: circles, each a quarter over its four neighbours, so petals stand between them.
fn shippo(l, c) {
    let size = roomy(l, c, 330.0, 1.0);
    let a = c.w / max(1.0, (c.w / size).round());
    let b = c.h / max(1.0, (c.h / a).round());
    let rx = a * 0.70710678;
    let ry = b * 0.70710678;
    let out = [];
    if l.filled {
        let petals = path(`M${a / 2.0} ${-b / 2.0}A${rx} ${ry} 0 0 1 ${a / 2.0} ${b / 2.0}A${rx} ${ry} 0 0 1 ${a / 2.0} ${-b / 2.0}ZM${-a / 2.0} ${b / 2.0}A${rx} ${ry} 0 0 1 ${a / 2.0} ${b / 2.0}A${rx} ${ry} 0 0 1 ${-a / 2.0} ${b / 2.0}Z`);
        for s in laid(petals.move(a / 2.0, b / 2.0), a, b, c, 260.0) { out.push(s.fill(l.second_ink).named("Petals")); }
    }
    if l.line > 0.0 { for s in laid(ellipse(a / 2.0 - rx, b / 2.0 - ry, rx * 2.0, ry * 2.0), a, b, c, 200.0) { out.push(s.line(l.hues[0], l.line).named("Lattice")); } }
    out
}

/// How far round from its top a ring `r` of a scale is seen (the scale's own radius is 1): to where the scales in front,
/// one to each side and one below, begin.
fn seen(r) {
    let lo = 0.0;
    let hi = PI();
    for i in 0..26 {
        let t = (lo + hi) / 2.0;
        let x = r * t.sin();
        let y = -r * t.cos();
        let free = (x - 1.0) * (x - 1.0) + (y - 0.5) * (y - 0.5) >= 1.0 && x * x + (y - 1.0) * (y - 1.0) >= 1.0;
        if free { lo = t; } else { hi = t; }
    }
    lo
}
/// Blue sea waves: scales of rings, each row over the one behind. Only what is seen of a ring is drawn.
fn seigaiha(l, c) {
    let rings = l.rings.round();
    let each = 300.0 * rings * if l.filled { 2.0 } else { 1.0 };
    let size = roomy(l, c, each, 0.5);
    let big = c.w / max(1.0, (c.w / size).round()) / 2.0;
    let row = c.h / max(1.0, (c.h / big).round()) / 2.0;
    let flat = row * 2.0;
    let arc = |r, round| {
        let t = seen(r);
        let x = r * t.sin() * big;
        let y = -r * t.cos() * flat;
        let far = if t > 1.5707963 { 1 } else { 0 };
        if round { `${-x} ${y}A${r * big} ${r * flat} 0 ${far} 1 ${x} ${y}` } else { `${x} ${y}A${r * big} ${r * flat} 0 ${far} 0 ${-x} ${y}` }
    };
    let lines = "";
    let bands = "";
    let half = min(l.line / 2.0 / big, 0.4 / rings);
    for q in 1..rings.to_int() + 1 {
        let r = q / rings;
        lines += "M" + arc.call(r - half, true);
        if (rings.to_int() - q) % 2 == 1 || rings == 1.0 { continue; }
        // a band: out along one ring, back along the next, its ends following the scales in front
        let low = (q - 1) / rings;
        let right = "";
        let left = "";
        for n in 1..5 {
            let e = r + (low - r) * n / 5.0;
            let t = seen(e);
            right += `L${e * t.sin() * big} ${-e * t.cos() * flat}`;
            let e = low + (r - low) * n / 5.0;
            let t = seen(e);
            left += `L${-e * t.sin() * big} ${-e * t.cos() * flat}`;
        }
        bands += "M" + arc.call(r, true) + right + if low > 0.0 { "L" + arc.call(low, false) } else { "L0 0" } + left + "Z";
    }
    let out = [];
    for part in [[bands, l.filled, "Bands"], [lines, l.line > 0.0, "Lattice"]] {
        if !part[1] { continue; }
        let one = path(part[0]);
        for s in laid(joined([one, one.move(big, row)]), big * 2.0, row * 2.0, c, 300.0 * rings) {
            out.push(if part[2] == "Bands" { s.fill(l.second_ink) } else { s.line(l.hues[0], l.line) }.named(part[2]));
        }
    }
    out
}

fn ruled(l, c) {
    if l.kind == "dots" || l.kind == "polka" { return dots(l, c); }
    if l.kind != "checks" { return stripes(l, c, l.way, l.hues); }
    // gingham: two sets of stripes, each half seen through, dark where they cross
    let out = stripes(l, c, "down", [l.hues[0]]);
    l.seed += 1;
    out += stripes(l, c, "across", [l.hues[1 % l.hues.len()]]);
    out.map(|s| s.fade(0.55))
}

/// Stripes and waves, each a ribbon from past one edge of the sheet to past the other. `hues` are
/// their inks, in turn. A stripe is the same `n` further on, which is the repeat.
fn stripes(l, c, way, hues) {
    let turned = way == "across";
    let w = if turned { c.h } else { c.w };
    let h = if turned { c.w } else { c.h };
    let sw = if turned { c.sh } else { c.sw };
    let sh = if turned { c.sw } else { c.sh };
    let slant = way == "slant";
    let m = hues.len();
    let bend = if l.kind == "waves" { l.bend / 100.0 } else { 0.0 };
    let hand = l.hand / 100.0;
    let step = max(l.size, sw / 300.0) * if slant { 1.41421356 } else { 1.0 };
    let n = 0;
    let each = 0.0;
    let bends = max(1.0, (h / l.long).round());
    let sway = 1.0;
    let points = 0.0;
    loop {
        n = max(1.0, (w / step / m).round()) * m;
        each = w / n;
        // how often an edge wavers down a repeat, and the points that takes
        sway = max(1.0, (h / (each * 3.5)).round());
        points = max(if bend > 0.0 { bends * 8.0 } else { 0.0 }, if hand > 0.0 { (sway * 2.0 + 1.0) * 5.0 } else { 0.0 });
        if (sw / each + 3.0) * (sh / h * points + 5.0) * 100.0 < LAYER_CHARS || step > w * 2.0 { break; }
        step *= 1.3;
        say("The lines are further apart than asked: a drawing holds no more of them. A smaller sheet or less wavering makes room.");
    }
    let down = if slant { max(1.0, (h / step / m).round()) * m } else { 0.0 };
    let shear = down * each / h;
    let half = each * l.broad / 200.0;
    let waver = hand * min(l.broad, 100.0 - l.broad) / 100.0 * each * 0.28;
    let d = dice(l.seed);
    let turn = [];
    for i in 0..n.to_int() * 6 { turn.push(d.roll() * 6.2831853); }
    let edge = |s, id, y| {
        if waver == 0.0 { return 0.0; }
        let a = y * 6.2831853;
        waver * ((a * sway + turn[id]).sin() + 0.7 * (a * (sway + 1.0) + turn[id + 1]).sin() + 0.5 * (a * (sway * 2.0 + 1.0) + turn[id + 2]).sin()) * s
    };
    let bins = [];
    for i in 0..m { bins.push(#{ chars: 0.0, list: [] }); }
    let first = -1 - (bend * 2.0).ceiling().to_int();
    let last = (sw / each + sh * shear / each).ceiling().to_int() + 2 - first;
    for i in first..last {
        // a slanting stripe is another one's end a repeat down, so they all waver alike
        let id = if slant { 0 } else { ((i % n.to_int()) + n.to_int()) % n.to_int() * 6 };
        let from = 0;
        let to = 1;
        if points > 0.0 { from = -3; to = (sh / h * points).ceiling().to_int() + 3; }
        let a = [];
        let b = [];
        for s in from..to + 1 {
            let y = if points > 0.0 { s / points * h } else if s == 0 { -each } else { sh + each };
            let x = (i + 0.5) * each - y * shear + bend * each * (y / h * bends * 6.2831853).sin();
            let xa = x - half + edge.call(1.0, id, y / h);
            let xb = x + half + edge.call(1.0, id + 3, y / h);
            a.push(if turned { [y, xa] } else { [xa, y] });
            b.push(if turned { [y, xb] } else { [xb, y] });
        }
        b.reverse();
        let k = ((i % m) + m) % m;
        bins[k].list.push(if points > 0.0 { smooth(a + b, true) } else { poly(a + b, true) });
        bins[k].chars += a.len() * 100.0;
    }
    let out = [];
    for k in 0..m { for s in together(bins[k]) { out.push(s.fill(hues[k]).named("Lines")); } }
    out
}

/// Dots in rows, or each row half a step along. With every ink, the rows take turns.
fn dots(l, c) {
    let polka = l.kind == "polka";
    let size = roomy(l, c, 220.0, 1.0);
    let m = l.hues.len();
    // rows to a cell: a whole number of turns, and of pairs where every other one is shifted
    let rows = if polka && m % 2 == 1 { m * 2 } else { m };
    let w = c.w / max(1.0, (c.w / (size * if polka { 1.41421356 } else { 1.0 })).round());
    let h = c.h / max(1.0, (c.h / (size * rows * if polka { 0.70710678 } else { 1.0 })).round());
    let r = size * l.broad / 200.0;
    let out = [];
    for i in 0..m {
        let list = [];
        let j = i;
        while j < rows { list.push(circle(w * if polka && j % 2 == 1 { 1.0 } else { 0.5 }, h * (j + 0.5) / rows, r)); j += m; }
        for s in laid(joined(list), w, h, c, 220.0 * list.len()) { out.push(s.fill(l.hues[i % l.hues.len()]).named("Dots")); }
    }
    out
}
