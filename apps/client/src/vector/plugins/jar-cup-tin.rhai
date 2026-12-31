// The small round things a label or a print goes round: a jar, a paper cup, a tin, a can.

fn about() { #{
    name: "Jar, cup or tin", version: 1, kind: "stand", shelf: "On a thing", by: "Foundation",
    about: "See the drawing round a jar, a takeaway cup, a tea tin or a can, once at the front or all the way round.",
    mark: "M4.5 5h7v8a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1zM4 2.5h8V5H4zM4.5 8h7M4.5 11h7",
    dials: [
        #{ id: "thing", name: "Thing", kind: "choice", of: [#{ id: "jar", name: "Jar" }, #{ id: "cup", name: "Paper cup" }, #{ id: "tin", name: "Tea tin" }, #{ id: "can", name: "Can" }] },
        #{ id: "body", name: "Body", kind: "color", value: "#e9e4d8" },
        #{ id: "lid", name: "Lid", kind: "color", value: "#26252a" },
        #{ id: "round", name: "All the way round", kind: "toggle", value: false, under: "The drawing on it" },
        #{ id: "width", name: "Width", kind: "number", min: 10, max: 300, value: 0, unit: "mm", under: "The drawing on it", when: #{ id: "round", any: [false] }, hint: "At its least, the drawing's own size" },
        #{ id: "up", name: "Height on it", kind: "number", min: 0, max: 100, value: 45, unit: "%", under: "The drawing on it" },
        #{ id: "gloss", name: "Gloss", kind: "number", min: 0, max: 100, value: 20, unit: "%", under: "The drawing on it" },
    ],
    looks: [
        #{ name: "Takeaway cup", set: #{ thing: "cup", body: "#f3efe6", lid: "#ffffff" } },
        #{ name: "Black tin", set: #{ thing: "tin", body: "#2a2a2e", lid: "#2a2a2e" } },
        #{ name: "Can", set: #{ thing: "can", body: "#c9ccd0", lid: "#c9ccd0" } },
    ],
} }

fn stand(p) {
    // the wall's foot and top, and how wide each is
    let t = switch p.thing {
        "cup" => #{ foot: 28, top: 40, low: 4, high: 104 },
        "tin" => #{ foot: 38, top: 38, low: 2, high: 96 },
        "can" => #{ foot: 33, top: 33, low: 10, high: 108 },
        _ => #{ foot: 36, top: 36, low: 5, high: 82 },
    };
    let parts = [];
    let wall = #{ kind: "turned", color: p.body, rough: 0.7, metal: 0.0, coat: 0.0 };
    switch p.thing {
        "cup" => {
            wall.profile = [[0, 5], [27, 5], [28, 0], [28.4, 4], [40, 104], [41.4, 105.5], [41.4, 107.5], [40, 108.5]];
            parts.push(wall);
            parts.push(#{ kind: "turned", color: p.lid, rough: 0.35, coat: 0.3, profile: [[41.6, 103], [42.6, 104], [42.6, 109], [41, 111], [37, 112], [35.5, 119], [33, 120.5], [31, 119], [0, 118.5]] });
        }
        "tin" => {
            wall.rough = 0.38; wall.metal = 0.35;
            wall.profile = [[0, 0], [37, 0], [38, 1], [38, 96]];
            parts.push(wall);
            parts.push(#{ kind: "turned", color: p.lid, rough: 0.36, metal: 0.35, profile: [[38.7, 95], [38.9, 96], [38.9, 118], [38, 119.4], [36, 120], [0, 120]] });
        }
        "can" => {
            wall.rough = 0.28; wall.metal = 0.9;
            wall.profile = [[0, 6], [20, 5], [24, 0], [26, 0], [30, 5], [33, 11], [33, 107], [31, 113], [27, 118], [26.6, 120], [27.4, 121.5], [26.4, 122], [25, 119], [0, 118]];
            parts.push(wall);
        }
        _ => {
            wall.rough = 0.12; wall.coat = 1.0;
            wall.profile = [[0, 3], [32, 2], [35, 0], [36, 4], [36, 80], [34.5, 87], [31, 91], [31, 97]];
            parts.push(wall);
            parts.push(#{ kind: "turned", color: p.lid, rough: 0.4, coat: 0.3, profile: [[33.6, 93], [34, 93.6], [34, 107], [33, 108.4], [0, 108.8]] });
        }
    }
    let sides = p.h / p.w;
    let high = t.high - t.low;
    let mean = (t.foot + t.top) / 2.0;
    let w = if p.round { 6.28318 * t.foot } else if p.width > 10.0 { p.width } else if p.mm { p.w } else { mean * 1.5 };
    if w > 6.28318 * t.foot { w = 6.28318 * t.foot; }
    let h = w * sides;
    if h > high { h = high; if !p.round { w = h / sides; } }
    #{ parts: parts, eye: #{ turn: 20, tilt: 12 }, face: #{ on: 0, w: w, h: h, up: t.low + (high - h) * p.up / 100.0, turn: 0, rough: 1.0 - p.gloss * 0.008, metal: 0 } }
}
