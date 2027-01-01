//! Outlines: read, written, joined, cut, grown, rounded. An outline goes in and comes out as an SVG path; what comes out
//! is only absolute M L C Q Z, which is what a drawing keeps (packages/protocol/src/vectors.ts).

use kurbo::{Affine, BezPath, Cap, CubicBez, Join, ParamCurve, ParamCurveArclen, PathEl, PathSeg, Point, Rect, Shape as _, Stroke, StrokeOpts, Vec2};
use linesweeper::{BinaryOp, FillRule};

pub fn read(d: &str) -> Result<BezPath, String> {
    if d.trim().is_empty() {
        return Ok(BezPath::new());
    }
    BezPath::from_svg(d).map_err(|e| format!("that outline can't be read: {e}"))
}

fn say(out: &mut String, v: f64) {
    let r = (v * 1000.0).round() / 1000.0;
    // no "-0"
    let r = if r == 0.0 { 0.0 } else { r };
    out.push_str(&r.to_string());
}

pub fn write(p: &BezPath) -> String {
    let mut out = String::new();
    let mut put = |c: char, pts: &[Point]| {
        out.push(c);
        for (i, p) in pts.iter().enumerate() {
            if i > 0 {
                out.push(' ');
            }
            say(&mut out, p.x);
            out.push(' ');
            say(&mut out, p.y);
        }
    };
    for el in p.elements() {
        match *el {
            PathEl::MoveTo(a) => put('M', &[a]),
            PathEl::LineTo(a) => put('L', &[a]),
            PathEl::QuadTo(a, b) => put('Q', &[a, b]),
            PathEl::CurveTo(a, b, c) => put('C', &[a, b, c]),
            PathEl::ClosePath => put('Z', &[]),
        }
    }
    out
}

/// The box round an outline; nothing for an empty one.
pub fn bounds(p: &BezPath) -> Option<Rect> {
    (!p.elements().is_empty()).then(|| p.bounding_box())
}

/// The closed loops of an outline: an open one is closed, as a fill closes it, and a lone point is dropped.
fn loops(p: &BezPath) -> BezPath {
    let mut out = BezPath::new();
    let mut now: Vec<PathEl> = Vec::new();
    let mut flush = |now: &mut Vec<PathEl>| {
        if now.len() > 2 {
            for el in now.iter() {
                out.push(*el);
            }
            if !matches!(now.last(), Some(PathEl::ClosePath)) {
                out.push(PathEl::ClosePath);
            }
        }
        now.clear();
    };
    for el in p.elements() {
        if matches!(el, PathEl::MoveTo(_)) {
            flush(&mut now);
        }
        now.push(*el);
        if matches!(el, PathEl::ClosePath) {
            flush(&mut now);
        }
    }
    flush(&mut now);
    out
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Join2 {
    Unite,
    Cut,
    Common,
    Apart,
}

fn sweep(a: &BezPath, b: &BezPath, rule: FillRule, op: BinaryOp) -> Result<BezPath, String> {
    let got = linesweeper::binary_op(a, b, rule, op).map_err(|e| format!("those outlines can't be joined: {e:?}"))?;
    let mut out = BezPath::new();
    for c in got.contours() {
        out.extend(c.path.iter());
    }
    Ok(out)
}

/// An outline with no loop over another, so what is inside is inside by either rule.
pub fn plain(p: &BezPath, evenodd: bool) -> Result<BezPath, String> {
    let p = loops(p);
    if p.elements().is_empty() {
        return Ok(p);
    }
    sweep(&p, &BezPath::new(), if evenodd { FillRule::EvenOdd } else { FillRule::NonZero }, BinaryOp::Union)
}

/// Two outlines as one. Each is given with how it is filled; what comes out is read with the even-odd rule.
pub fn combine(a: (&BezPath, bool), b: (&BezPath, bool), how: Join2) -> Result<BezPath, String> {
    let (p, q) = (plain(a.0, a.1)?, plain(b.0, b.1)?);
    let op = match how {
        Join2::Unite => BinaryOp::Union,
        Join2::Cut => BinaryOp::Difference,
        Join2::Common => BinaryOp::Intersection,
        Join2::Apart => BinaryOp::Xor,
    };
    sweep(&p, &q, FillRule::EvenOdd, op)
}

/// The outline of a line drawn along a path.
pub fn stroked(p: &BezPath, width: f64, cap: Cap, join: Join, dash: &[f64]) -> Result<BezPath, String> {
    if width <= 0.0 {
        return Ok(BezPath::new());
    }
    let mut style = Stroke::new(width).with_caps(cap).with_join(join).with_miter_limit(4.0);
    if dash.iter().any(|d| *d > 0.0) {
        style = style.with_dashes(0.0, dash.iter().copied());
    }
    plain(&kurbo::stroke(p.iter(), &style, &StrokeOpts::default(), (width / 200.0).clamp(0.002, 0.1)), false)
}

/// An outline moved outward by `by`, or inward where it is less than nothing.
pub fn grown(p: &BezPath, evenodd: bool, by: f64, round: bool) -> Result<BezPath, String> {
    let own = plain(p, evenodd)?;
    if by == 0.0 {
        return Ok(own);
    }
    let edge = stroked(&own, by.abs() * 2.0, Cap::Butt, if round { Join::Round } else { Join::Miter }, &[])?;
    combine((&own, true), (&edge, true), if by > 0.0 { Join2::Unite } else { Join2::Cut })
}

/// Fewer points, the line staying within `off` of where it was.
pub fn simpler(p: &BezPath, off: f64) -> BezPath {
    let mut out = BezPath::new();
    for part in parts(p) {
        let closed = matches!(part.elements().last(), Some(PathEl::ClosePath));
        let done = kurbo::simplify::simplify_bezpath(part.iter(), off.max(1e-3), &kurbo::simplify::SimplifyOptions::default());
        out.extend(done.iter());
        if closed && !matches!(done.elements().last(), Some(PathEl::ClosePath)) {
            out.push(PathEl::ClosePath);
        }
    }
    out
}

/// An outline's loops, each a path of its own.
pub fn parts(p: &BezPath) -> Vec<BezPath> {
    let mut out: Vec<BezPath> = Vec::new();
    for el in p.elements() {
        if matches!(el, PathEl::MoveTo(_)) || out.is_empty() {
            out.push(BezPath::new());
        }
        out.last_mut().expect("just pushed").push(*el);
    }
    out.retain(|p| p.elements().len() > 1);
    out
}

/// Corners rounded with radius `r`. `only` names corners as (loop, point) in the order the outline goes through them;
/// without it every corner is. A corner next to a short side takes what the side has room for.
pub fn rounded(p: &BezPath, r: f64, only: Option<&[(usize, usize)]>) -> BezPath {
    if r <= 0.0 {
        return p.clone();
    }
    let mut out = BezPath::new();
    for (l, part) in parts(p).iter().enumerate() {
        let closed = matches!(part.elements().last(), Some(PathEl::ClosePath));
        let mut segs: Vec<PathSeg> = part.segments().filter(|s| s.arclen(1e-3) > 1e-6).collect();
        // the editor numbers a loop's points from its start: segment k leaves point k
        let n = segs.len();
        if n == 0 {
            continue;
        }
        let lens: Vec<f64> = segs.iter().map(|s| s.arclen(1e-3)).collect();
        let mut trims = vec![(0.0, 0.0); n];
        let mut bends: Vec<Option<(Vec2, Vec2)>> = vec![None; n];
        for k in 0..n {
            if k == 0 && !closed {
                continue;
            }
            if only.is_some_and(|o| !o.contains(&(l, k))) {
                continue;
            }
            let before = (k + n - 1) % n;
            let (a, b) = (heading(&segs[before], true), heading(&segs[k], false));
            let turn = a.cross(b).atan2(a.dot(b)).abs();
            if turn < 0.05 {
                continue;
            }
            let back = (r * (turn / 2.0).tan().min(20.0)).min(lens[before] * 0.5).min(lens[k] * 0.5);
            trims[before].1 = back;
            trims[k].0 = back;
            bends[k] = Some((a, b));
        }
        for (k, s) in segs.iter_mut().enumerate() {
            let (a, b) = trims[k];
            if a > 0.0 || b > 0.0 {
                let t0 = if a > 0.0 { s.inv_arclen(a, 1e-3) } else { 0.0 };
                let t1 = if b > 0.0 { s.inv_arclen(lens[k] - b, 1e-3) } else { 1.0 };
                *s = s.subsegment(t0..t1.max(t0));
            }
        }
        out.move_to(segs[0].start());
        for k in 0..n {
            push(&mut out, &segs[k]);
            let next = (k + 1) % n;
            if (next != 0 || closed) && bends[next].is_some() {
                let (from, to) = (segs[k].end(), segs[next].start());
                let (a, b) = bends[next].expect("just looked");
                // a circle's own handles for the turn
                let turn = a.cross(b).atan2(a.dot(b)).abs();
                let reach = trims[k].1 / (turn / 2.0).tan().max(1e-6) * (4.0 / 3.0) * (turn / 4.0).tan();
                out.push(PathEl::CurveTo(from + a * reach, to - b * reach, to));
            }
        }
        if closed {
            out.close_path();
        }
    }
    out
}

fn push(out: &mut BezPath, s: &PathSeg) {
    match *s {
        PathSeg::Line(l) => out.line_to(l.p1),
        PathSeg::Quad(q) => out.quad_to(q.p1, q.p2),
        PathSeg::Cubic(c) => out.curve_to(c.p1, c.p2, c.p3),
    }
}

/// Which way a segment goes at its start or its end.
fn heading(s: &PathSeg, end: bool) -> Vec2 {
    let c: CubicBez = s.to_cubic();
    let ways = if end { [c.p3 - c.p2, c.p3 - c.p1, c.p3 - c.p0] } else { [c.p1 - c.p0, c.p2 - c.p0, c.p3 - c.p0] };
    ways.into_iter().find(|v| v.hypot() > 1e-6).map(|v| v.normalize()).unwrap_or(Vec2::new(1.0, 0.0))
}

/// A line through points that turns gently at each (Catmull-Rom, as curves).
pub fn through(points: &[Point], closed: bool) -> BezPath {
    let mut out = BezPath::new();
    let n = points.len();
    let Some(first) = points.first() else { return out };
    out.move_to(*first);
    let at = |i: isize| -> Point {
        if closed {
            points[i.rem_euclid(n as isize) as usize]
        } else {
            points[i.clamp(0, n as isize - 1) as usize]
        }
    };
    let legs = if closed { n } else { n - 1 };
    for i in 0..legs as isize {
        let (a, b, c, d) = (at(i - 1), at(i), at(i + 1), at(i + 2));
        out.curve_to(b + (c - a) / 6.0, c - (d - b) / 6.0, c);
    }
    if closed {
        out.close_path();
    }
    out
}

pub fn moved(p: &BezPath, m: Affine) -> BezPath {
    m * p.clone()
}

/// Whether a point is in an outline.
pub fn holds(p: &BezPath, evenodd: bool, at: Point) -> bool {
    let w = p.winding(at);
    if evenodd {
        w % 2 != 0
    } else {
        w != 0
    }
}

/// Every place along an outline `step` apart, with which way it goes there.
pub fn along(p: &BezPath, step: f64) -> Vec<(Point, f64)> {
    let mut out = Vec::new();
    let step = step.max(0.05);
    for part in parts(p) {
        let segs: Vec<PathSeg> = part.segments().collect();
        let long: f64 = segs.iter().map(|s| s.arclen(1e-2)).sum();
        // a whole number of steps, so a closed line meets itself
        let n = (long / step).round().max(1.0);
        let each = long / n;
        let mut want = 0.0;
        let mut gone = 0.0;
        for s in &segs {
            let l = s.arclen(1e-2);
            while want <= gone + l + 1e-6 && out.len() < 20_000 {
                let t = s.inv_arclen((want - gone).clamp(0.0, l), 1e-2);
                let c = s.to_cubic();
                let u = 1.0 - t;
                let v = (c.p1 - c.p0) * (3.0 * u * u) + (c.p2 - c.p1) * (6.0 * u * t) + (c.p3 - c.p2) * (3.0 * t * t);
                let v = if v.hypot() < 1e-9 { heading(s, t > 0.5) } else { v };
                out.push((s.eval(t), v.y.atan2(v.x).to_degrees()));
                want += each;
            }
            gone += l;
        }
        if matches!(part.elements().last(), Some(PathEl::ClosePath)) && n > 1.0 {
            out.pop();
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f64, y: f64, w: f64, h: f64) -> BezPath {
        Rect::new(x, y, x + w, y + h).to_path(0.1)
    }
    fn area(p: &BezPath) -> f64 {
        // loops come out wound so holes take away
        plain(p, true).unwrap().area().abs()
    }

    #[test]
    fn two_squares_join_cut_and_meet() {
        let (a, b) = (rect(0.0, 0.0, 10.0, 10.0), rect(5.0, 5.0, 10.0, 10.0));
        let size = |how| area(&combine((&a, false), (&b, false), how).unwrap());
        assert!((size(Join2::Unite) - 175.0).abs() < 0.01);
        assert!((size(Join2::Cut) - 75.0).abs() < 0.01);
        assert!((size(Join2::Common) - 25.0).abs() < 0.01);
        assert!((size(Join2::Apart) - 150.0).abs() < 0.01);
    }

    #[test]
    fn a_circle_stays_curves_when_it_is_cut() {
        let ring = kurbo::Circle::new((0.0, 0.0), 10.0).to_path(0.01);
        let got = combine((&ring, false), (&rect(0.0, -20.0, 20.0, 40.0), false), Join2::Cut).unwrap();
        assert!((area(&got) - std::f64::consts::PI * 50.0).abs() < 0.1);
        assert!(got.elements().iter().any(|e| matches!(e, PathEl::CurveTo(..))), "a cut circle is not a polygon");
        assert!(got.elements().len() < 24, "{} elements", got.elements().len());
    }

    #[test]
    fn growing_and_shrinking() {
        let a = rect(0.0, 0.0, 10.0, 10.0);
        assert!((area(&grown(&a, false, 1.0, false).unwrap()) - 144.0).abs() < 0.05);
        assert!((area(&grown(&a, false, -1.0, false).unwrap()) - 64.0).abs() < 0.05);
        assert!((area(&grown(&a, false, 1.0, true).unwrap()) - (140.0 + std::f64::consts::PI)).abs() < 0.05);
        assert!(area(&grown(&a, false, -6.0, false).unwrap()) < 0.05, "shrunk past its middle, it is gone");
    }

    #[test]
    fn corners_round_by_name() {
        let a = rect(0.0, 0.0, 10.0, 10.0);
        let cut = 1.0 - std::f64::consts::PI / 4.0;
        assert!((area(&rounded(&a, 2.0, None)) - (100.0 - 4.0 * 4.0 * cut)).abs() < 0.02);
        assert!((area(&rounded(&a, 2.0, Some(&[(0, 1)]))) - (100.0 - 4.0 * cut)).abs() < 0.02);
        // more than the sides have: a circle, not a knot
        assert!((area(&rounded(&a, 50.0, None)) - std::f64::consts::PI * 25.0).abs() < 0.1);
    }

    #[test]
    fn what_is_written_is_what_a_drawing_keeps() {
        let d = write(&read("m10 10h20v20h-20zM0 0a5 5 0 0 1 10 0").unwrap());
        assert!(d.chars().all(|c| "MLCQZ0123456789 .-".contains(c)), "{d}");
        assert_eq!(write(&read("M1 2L3 4").unwrap()), "M1 2L3 4");
        assert!(read("not a path").is_err());
    }
}
