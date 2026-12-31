// A wine bottle for a label to wrap. The shapes are the common 750 ml ones, by their usual measures.

fn about() { #{
    name: "Wine bottle", version: 1, kind: "stand", shelf: "On a thing", by: "Foundation",
    about: "See the drawing as the label of a wine bottle: Bordeaux, Burgundy, flute or magnum, glass and capsule to choose.",
    mark: "M6.7 1.8h2.6v3.6c0 .9 1.7 1.6 1.7 3.4v4.4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8.8c0-1.8 1.7-2.5 1.7-3.4zM5 9.2h6M5 12h6",
    dials: [
        #{ id: "shape", name: "Bottle", kind: "choice", of: [
            #{ id: "bordeaux", name: "Bordeaux" }, #{ id: "burgundy", name: "Burgundy" }, #{ id: "flute", name: "Flute" }, #{ id: "magnum", name: "Magnum" }] },
        #{ id: "glass", name: "Glass", kind: "choice", of: [
            #{ id: "green", name: "Dark green" }, #{ id: "leaf", name: "Dead leaf" }, #{ id: "brown", name: "Amber" }, #{ id: "clear", name: "Clear" }] },
        #{ id: "wine", name: "Wine", kind: "color", value: "#d98a6a", when: #{ id: "glass", any: ["clear"] } },
        #{ id: "capsule", name: "Capsule", kind: "color", value: "#1f1d22" },
        #{ id: "foil", name: "Capsule in foil", kind: "toggle", value: true },
        #{ id: "lies", name: "The drawing", kind: "choice", under: "The label", of: [
            #{ id: "own", name: "At its own size" }, #{ id: "wide", name: "As wide as set" }], hint: "Its own size counts where the drawing is in millimetres" },
        #{ id: "width", name: "Width", kind: "number", min: 20, max: 330, value: 90, unit: "mm", under: "The label", when: #{ id: "lies", any: ["wide"] } },
        #{ id: "up", name: "From the foot", kind: "number", min: 0, max: 140, value: 28, unit: "mm", under: "The label" },
        #{ id: "gloss", name: "Gloss", kind: "number", min: 0, max: 100, value: 10, unit: "%", under: "The label" },
    ],
    looks: [
        #{ name: "Burgundy, red wax", set: #{ shape: "burgundy", glass: "leaf", capsule: "#8d2b26", foil: false } },
        #{ name: "Rosé", set: #{ glass: "clear", capsule: "#e9e2d6", foil: false } },
        #{ name: "Riesling", set: #{ shape: "flute", glass: "brown", capsule: "#b99550" } },
    ],
} }

fn stand(p) {
    // body radius, height, where the shoulder starts and ends, neck radius, and how the shoulder falls
    let s = switch p.shape {
        "burgundy" => #{ r: 40.5, h: 296, low: 150, high: 228, fall: 1.0 },
        "flute" => #{ r: 37.5, h: 330, low: 158, high: 272, fall: 1.0 },
        "magnum" => #{ r: 53.0, h: 352, low: 222, high: 268, fall: 0.55 },
        _ => #{ r: 37.8, h: 300, low: 190, high: 226, fall: 0.5 },
    };
    let neck = 14.4;
    let turned = [[0, 6], [s.r * 0.55, 3], [s.r - 6, 0], [s.r - 2, 1.4], [s.r - 0.4, 4.5], [s.r, 9]];
    turned.push([s.r, s.low]);
    for k in 1..=24 {
        let t = k / 24.0;
        // round out of the body, then into the neck
        let e = t ** (1.0 / (0.45 + s.fall)) ;
        let c = (1.0 + (e * 3.14159265).cos()) / 2.0;
        turned.push([neck + (s.r - neck) * c, s.low + (s.high - s.low) * t]);
    }
    let top = s.h * 1.0;
    turned.push([neck - 0.4, top - 22]);
    turned.push([neck - 0.4, top - 20]);
    let clear = p.glass == "clear";
    let parts = [];
    parts.push(#{ kind: "turned", profile: turned, rough: 0.07, coat: 1.0, metal: 0.0,
        color: switch p.glass { "leaf" => "#2f3216", "brown" => "#4a2410", "clear" => "#dfe8e4", _ => "#14211a" },
        clear: if clear { 0.72 } else { 0.0 } });
    if clear {
        let inside = [[0, 9]];
        for q in turned { if q[1] > 8 && q[1] < s.high + 14 { inside.push([q[0] - 2.4, q[1]]); } }
        inside.push([0, s.high + 14]);
        parts.push(#{ kind: "turned", profile: inside, color: p.wine, rough: 0.15, clear: 0.12 });
    }
    // the capsule: over the lip, down the neck
    let from = top - 58;
    parts.push(#{ kind: "turned", color: p.capsule, rough: if p.foil { 0.3 } else { 0.55 }, metal: if p.foil { 0.75 } else { 0.0 }, coat: if p.foil { 0.0 } else { 0.5 },
        profile: [[neck + 0.7, from], [neck + 0.8, top - 20], [neck + 2.2, top - 17], [neck + 2.2, top - 5], [neck + 0.8, top - 1.4], [neck - 1.5, top], [0, top]] });
    let sides = p.h / p.w;
    let w = if p.lies == "wide" { p.width } else if p.mm { p.w } else { s.r * 2.3 };
    let most = 6.2 * s.r;
    if w > most { w = most; }
    let h = w * sides;
    // it stays on the straight of the body
    let room = s.low - 10.0 - p.up;
    if h > room { h = room; w = h / sides; }
    #{ parts: parts, eye: #{ turn: 18, tilt: 6 }, face: #{ on: 0, w: w, h: h, up: p.up + 4.0, turn: 0, rough: 1.0 - p.gloss * 0.008, metal: 0 } }
}
