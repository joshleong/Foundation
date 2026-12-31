// Repeat: the picked shapes again and again, in rows, round a ring or along a spiral.

fn about() { #{
    name: "Repeat", version: 1, kind: "change", shelf: "Shapes", by: "Foundation",
    about: "The picked shapes again and again: in rows and columns, round a ring, or along a spiral.",
    mark: "M2.5 2.5h3v3h-3zM10.5 2.5h3v3h-3zM2.5 10.5h3v3h-3zM10.5 10.5h3v3h-3z",
    dials: [
        #{ id: "how", name: "Lay out", kind: "choice", of: [#{ id: "rows", name: "Rows" }, #{ id: "ring", name: "Ring" }, #{ id: "spiral", name: "Spiral" }] },
        #{ id: "across", name: "Across", kind: "number", min: 1, max: 40, value: 4, when: #{ id: "how", any: ["rows"] } },
        #{ id: "down", name: "Down", kind: "number", min: 1, max: 40, value: 3, when: #{ id: "how", any: ["rows"] } },
        #{ id: "gap", name: "Space", kind: "number", min: -200, max: 400, value: 12, when: #{ id: "how", any: ["rows"] } },
        #{ id: "shift", name: "Shift every other row", kind: "number", min: 0, max: 100, value: 0, unit: "%", when: #{ id: "how", any: ["rows"] } },
        #{ id: "count", name: "How many", kind: "number", min: 2, max: 120, value: 12, when: #{ id: "how", any: ["ring", "spiral"] } },
        #{ id: "radius", name: "Radius", kind: "number", min: 0, max: 1000, value: 120, when: #{ id: "how", any: ["ring", "spiral"] } },
        #{ id: "turns", name: "Turns", kind: "number", min: 0.25, max: 8, step: 0.25, value: 2, when: #{ id: "how", any: ["spiral"] } },
        #{ id: "follow", name: "Turn with the ring", kind: "toggle", value: true, when: #{ id: "how", any: ["ring", "spiral"] } },
        #{ id: "fade", name: "Fade away", kind: "number", min: 0, max: 100, value: 0, unit: "%" },
    ],
} }

fn draw(p) {
    let one = p.picked.shape;
    let out = [];
    if p.how == "rows" {
        let total = p.across * p.down;
        for j in 0..p.down.to_int() {
            for i in 0..p.across.to_int() {
                let x = i * (p.picked.w + p.gap) + if j % 2 == 1 { (p.picked.w + p.gap) * p.shift / 100.0 } else { 0.0 };
                let gone = (j * p.across + i) / total;
                out.push(one.move(x, j * (p.picked.h + p.gap)).fade(1.0 - gone * p.fade / 100.0));
            }
        }
        return out;
    }
    let n = p.count.to_int();
    for k in 0..n {
        let part = k / p.count;
        let deg = 360.0 * part * if p.how == "spiral" { p.turns } else { 1.0 };
        let r = p.radius * if p.how == "spiral" { (k + 1) / p.count } else { 1.0 };
        let a = (deg - 90.0).to_radians();
        let at = one.move(r * a.cos() - p.picked.w / 2.0, r * a.sin() - p.picked.h / 2.0);
        if p.follow { at = at.turn(deg); }
        out.push(at.fade(1.0 - part * p.fade / 100.0));
    }
    out
}
