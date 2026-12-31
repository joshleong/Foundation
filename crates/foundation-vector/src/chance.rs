//! Chance that comes out the same every time: every random choice in a plugin comes from a number it is given, so a
//! drawing made again is the same drawing. And points spread over a repeat that meets itself at its edges.

/// A run of numbers from a seed (splitmix64).
#[derive(Clone, Debug)]
pub struct Dice(u64);

impl Dice {
    pub fn new(seed: i64) -> Dice {
        Dice((seed as u64).wrapping_mul(0x9e37_79b9_7f4a_7c15) ^ 0x5bf0_3635)
    }
    /// 0 up to 1
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    }
}

/// Smooth chance over the plane, -1 to 1.
pub fn noise(x: f64, y: f64, seed: i64) -> f64 {
    let grid = |i: f64, j: f64| Dice::new((i as i64).wrapping_mul(73_856_093) ^ (j as i64).wrapping_mul(19_349_663) ^ seed.wrapping_mul(83_492_791)).next() * 2.0 - 1.0;
    let ease = |t: f64| t * t * (3.0 - 2.0 * t);
    let (i, j) = (x.floor(), y.floor());
    let (u, v) = (ease(x - i), ease(y - j));
    let top = grid(i, j) * (1.0 - u) + grid(i + 1.0, j) * u;
    let low = grid(i, j + 1.0) * (1.0 - u) + grid(i + 1.0, j + 1.0) * u;
    top * (1.0 - v) + low * v
}

/// The short way from one place to another when the far edge is the near one.
fn way(d: f64, size: f64) -> f64 {
    if d > size / 2.0 {
        d - size
    } else if d < -size / 2.0 {
        d + size
    } else {
        d
    }
}

/// Room for each of `radii`, in order, on a repeat `w` by `h`: each goes where it clears every one before it by `gap`,
/// or is left out. `even` (0 to 1) is how hard each looks for the place that keeps the spacing even. Answers x, y and
/// which one it is.
pub fn packed(w: f64, h: f64, radii: &[f64], gap: f64, even: f64, dice: &mut Dice) -> Vec<(f64, f64, usize)> {
    let mut out: Vec<(f64, f64, usize)> = Vec::new();
    let most = radii.iter().copied().fold(0.0, f64::max);
    // a grid of cells no smaller than the furthest two can touch, so only the ones round a place are asked
    let reach = (most * 2.0 + gap).max(w.max(h) / 64.0).max(1e-6);
    let (nx, ny) = ((w / reach).floor().max(1.0) as usize, (h / reach).floor().max(1.0) as usize);
    let mut cells: Vec<Vec<usize>> = vec![Vec::new(); nx * ny];
    let tries = 12 + (even.clamp(0.0, 1.0) * 36.0) as usize;
    for (n, r) in radii.iter().enumerate() {
        let mut best: Option<(f64, f64, f64)> = None;
        for _ in 0..tries {
            let (x, y) = (dice.next() * w, dice.next() * h);
            let (cx, cy) = (((x / w * nx as f64) as usize).min(nx - 1), ((y / h * ny as f64) as usize).min(ny - 1));
            let mut clear = f64::INFINITY;
            let span = |c: usize, n: usize| -> Vec<usize> { if n < 3 { (0..n).collect() } else { vec![(c + n - 1) % n, c, (c + 1) % n] } };
            for j in span(cy, ny) {
                for i in span(cx, nx) {
                    for &k in &cells[j * nx + i] {
                        let (px, py, pn) = out[k];
                        clear = clear.min(way(px - x, w).hypot(way(py - y, h)) - r - radii[pn]);
                    }
                }
            }
            if clear < gap {
                continue;
            }
            // thrown: the first place that will do. even: the closest one that will do, so no gap is left behind
            if even <= 0.0 {
                best = Some((clear, x, y));
                break;
            }
            if best.is_none_or(|b| clear < b.0) {
                best = Some((clear, x, y));
            }
        }
        if let Some((_, x, y)) = best {
            let (cx, cy) = (((x / w * nx as f64) as usize).min(nx - 1), ((y / h * ny as f64) as usize).min(ny - 1));
            cells[cy * nx + cx].push(out.len());
            out.push((x, y, n));
        }
    }
    out
}

/// Which places to join: two are neighbours when no third lies in the circle drawn on the line between them, measured
/// round the repeat's edges. A net with no crossings. Answers the first, the second, and the way between them.
pub fn neighbours(at: &[(f64, f64)], w: f64, h: f64) -> Vec<(usize, usize, f64, f64)> {
    let mut out = Vec::new();
    for i in 0..at.len() {
        for j in i + 1..at.len() {
            let (dx, dy) = (way(at[j].0 - at[i].0, w), way(at[j].1 - at[i].1, h));
            let (mx, my, r2) = (at[i].0 + dx / 2.0, at[i].1 + dy / 2.0, (dx * dx + dy * dy) / 4.0);
            let clear = at.iter().enumerate().all(|(k, p)| {
                let (ex, ey) = (way(p.0 - mx, w), way(p.1 - my, h));
                k == i || k == j || ex * ex + ey * ey >= r2 - 1e-9
            });
            if clear {
                out.push((i, j, dx, dy));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_seed_is_the_same_run() {
        let run = |s| (0..5).map({ let mut d = Dice::new(s); move |_| d.next() }).collect::<Vec<_>>();
        assert_eq!(run(7), run(7));
        assert_ne!(run(7), run(8));
        assert!(run(7).iter().all(|v| (0.0..1.0).contains(v)));
    }

    #[test]
    fn packed_pieces_clear_each_other_round_the_edges_too() {
        let radii = vec![6.0; 200];
        let got = packed(100.0, 80.0, &radii, 1.0, 0.5, &mut Dice::new(3));
        assert!(got.len() > 25, "{} pieces", got.len());
        for (i, a) in got.iter().enumerate() {
            for b in &got[i + 1..] {
                assert!(way(a.0 - b.0, 100.0).hypot(way(a.1 - b.1, 80.0)) >= 13.0 - 1e-6);
            }
        }
    }

    #[test]
    fn a_net_has_no_crossing_through_a_third() {
        let got = neighbours(&[(10.0, 10.0), (20.0, 10.0), (30.0, 10.0)], 100.0, 100.0);
        assert!(got.iter().any(|g| (g.0, g.1) == (0, 1)) && !got.iter().any(|g| (g.0, g.1) == (0, 2) && g.2.abs() < 50.0));
    }
}
