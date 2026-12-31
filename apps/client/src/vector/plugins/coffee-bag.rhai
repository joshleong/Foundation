// A filled coffee bag for a label to lie on, or for the drawing to be printed over its whole front.

fn about() { #{
    name: "Coffee bag", version: 1, kind: "stand", shelf: "On a thing", by: "Foundation",
    about: "See the drawing on a filled bag, as a label or printed over the front. Turn it, drag what is on it, drop pictures on it.",
    mark: "M4.5 4.2h7l1 9.3h-9zM4.5 4.2l.6-1.9h5.8l.6 1.9M6 7.5h4v3.5H6z",
    dials: [
        #{ id: "size", name: "Bag", kind: "choice", of: [
            #{ id: "s100", name: "100 g" }, #{ id: "s250", name: "250 g" }, #{ id: "s340", name: "340 g / 12 oz" }, #{ id: "s1000", name: "1 kg" }], value: "s250" },
        #{ id: "paper", name: "Paper", kind: "choice", of: [
            #{ id: "kraft", name: "Kraft" }, #{ id: "white", name: "Matt white" }, #{ id: "black", name: "Matt black" },
            #{ id: "silver", name: "Foil" }, #{ id: "own", name: "A colour" }] },
        #{ id: "color", name: "Colour", kind: "color", value: "#2f4a3c", when: #{ id: "paper", any: ["own"] } },
        #{ id: "top", name: "Top", kind: "choice", of: [#{ id: "fold", name: "Folded" }, #{ id: "tie", name: "Folded, tin tie" }, #{ id: "open", name: "Open" }] },
        #{ id: "valve", name: "Valve", kind: "toggle", value: false },
        #{ id: "lies", name: "The drawing", kind: "choice", under: "The drawing on it", of: [
            #{ id: "own", name: "At its own size" }, #{ id: "wide", name: "As wide as set" }, #{ id: "whole", name: "Over the whole front" }],
            hint: "Its own size counts where the drawing is in millimetres" },
        #{ id: "width", name: "Width", kind: "number", min: 10, max: 300, value: 80, unit: "mm", under: "The drawing on it", when: #{ id: "lies", any: ["wide"] } },
        #{ id: "up", name: "Height on the bag", kind: "number", min: 0, max: 100, value: 46, unit: "%", under: "The drawing on it", when: #{ id: "lies", any: ["own", "wide"] } },
        #{ id: "gloss", name: "Gloss", kind: "number", min: 0, max: 100, value: 12, unit: "%", under: "The drawing on it" },
    ],
    looks: [
        #{ name: "White, tin tie", set: #{ paper: "white", top: "tie" } },
        #{ name: "Black", set: #{ paper: "black" } },
        #{ name: "Printed", set: #{ paper: "white", lies: "whole" } },
    ],
} }

fn stand(p) {
    let b = switch p.size {
        "s100" => #{ w: 85, h: 165, d: 52 },
        "s340" => #{ w: 122, h: 265, d: 76 },
        "s1000" => #{ w: 160, h: 345, d: 100 },
        _ => #{ w: 108, h: 235, d: 68 },
    };
    b.kind = "bag";
    b.top = if p.top == "open" { "open" } else { "fold" };
    b.tie = p.top == "tie";
    b.valve = p.valve;
    b.rough = 0.86; b.metal = 0.0;
    b.color = switch p.paper {
        "white" => "#efece5", "black" => "#26252a", "own" => p.color, "silver" => "#c4c6c8", _ => "#a3855f",
    };
    if p.paper == "silver" { b.rough = 0.32; b.metal = 0.85; }
    let sides = p.h / p.w;
    let w = switch p.lies { "whole" => b.w * 0.9, "wide" => p.width, _ => if p.mm { p.w } else { b.w * 0.72 } };
    // no larger than the front has room for
    w = min_of(w, b.w * 0.92);
    let h = w * sides;
    if h > b.h * 0.86 { h = b.h * 0.86; w = h / sides; }
    let up = if p.lies == "whole" { (b.h * 0.93 - h) / 2.0 } else { (b.h * 0.9 - h) * p.up / 100.0 };
    #{ parts: [b], eye: #{ turn: 24, tilt: 7 },
       face: #{ on: 0, w: w, h: h, up: up, turn: 0, rough: 1.0 - p.gloss * 0.008, metal: 0 } }
}

fn min_of(a, b) { if a < b { a } else { b } }
