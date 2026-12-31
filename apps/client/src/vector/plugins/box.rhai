// A carton: the drawing on its front.

fn about() { #{
    name: "Box", version: 1, kind: "stand", shelf: "On a thing", by: "Foundation",
    about: "See the drawing on the front of a box of any size.",
    mark: "M2.5 5.5h8v8h-8zM2.5 5.5l3-3h8l-3 3M13.5 2.5v8l-3 3",
    dials: [
        #{ id: "wide", name: "Width", kind: "number", min: 20, max: 600, value: 120, unit: "mm" },
        #{ id: "high", name: "Height", kind: "number", min: 20, max: 600, value: 180, unit: "mm" },
        #{ id: "deep", name: "Depth", kind: "number", min: 10, max: 600, value: 60, unit: "mm" },
        #{ id: "card", name: "Card", kind: "color", value: "#efece5" },
        #{ id: "whole", name: "Over the whole front", kind: "toggle", value: true, under: "The drawing on it" },
        #{ id: "share", name: "Size", kind: "number", min: 10, max: 100, value: 70, unit: "%", under: "The drawing on it", when: #{ id: "whole", any: [false] } },
        #{ id: "gloss", name: "Gloss", kind: "number", min: 0, max: 100, value: 20, unit: "%", under: "The drawing on it" },
    ],
    looks: [
        #{ name: "Tea", set: #{ wide: 85, high: 130, deep: 65 } },
        #{ name: "Shipping carton", set: #{ wide: 300, high: 200, deep: 220, card: "#a3855f", whole: false } },
    ],
} }

fn stand(p) {
    let sides = p.h / p.w;
    let k = if p.whole { 1.0 } else { p.share / 100.0 };
    let w = p.wide * k;
    let h = w * sides;
    if h > p.high * k { h = p.high * k; w = h / sides; }
    #{ parts: [#{ kind: "box", w: p.wide, h: p.high, d: p.deep, color: p.card, rough: 0.8 }], eye: #{ turn: 28, tilt: 14 },
       face: #{ on: 0, w: w, h: h, up: (p.high - h) / 2.0, turn: 0, rough: 1.0 - p.gloss * 0.008, metal: 0 } }
}
