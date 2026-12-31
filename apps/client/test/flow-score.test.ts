/** The light on a data line (shell/flowScore.ts): it leaves, stretches, closes up and arrives, with no kick anywhere. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { amountOf, flowAt, flowEase, loopOf, passOf, scoreOf } from "../src/shell/flowScore.ts";

const rows = (n: number) => Array.from({ length: n }, () => ["a"]);
const LONG = 700;

test("it starts and ends at rest: no kick at either end, and quickest in the middle", () => {
  const speed = (x: number) => (flowEase(x + 1e-4) - flowEase(x - 1e-4)) / 2e-4;
  assert.deepEqual([flowEase(0), flowEase(0.5), flowEase(1)], [0, 0.5, 1]);
  assert.ok(speed(0.001) < 0.01 && speed(0.999) < 0.01);
  for (let x = 0.05; x < 0.5; x += 0.05) assert.ok(speed(x) > speed(x - 0.04) && speed(1 - x) > speed(1 - x + 0.04));
});

test("the head leads, the tail follows, and both come home once a turn", () => {
  const s = scoreOf(rows(30));
  const loop = loopOf(s, LONG);
  let was = flowAt(s, 0, LONG);
  assert.deepEqual([was.tail, was.head, was.glow], [0, 0, 0]);
  for (let t = 0; t < loop - 0.02; t += 0.01) {
    const f = flowAt(s, t, LONG);
    assert.ok(f.tail <= f.head && f.head >= was.head && f.tail >= was.tail, `at ${t.toFixed(2)}`);
    assert.ok(f.head - was.head < LONG * 0.03, "it never jumps");
    was = f;
  }
  assert.deepEqual([was.tail, was.head, was.glow], [LONG, LONG, 0], "all of it has gone in");
  assert.deepEqual(flowAt(s, 1.25, LONG), flowAt(s, 1.25 + loop, LONG), "the same moment is the same picture");
});

test("its length is its speed: short as it leaves, longest halfway, short as it arrives", () => {
  const s = scoreOf(rows(30));
  const pass = passOf(LONG) * 1.24;
  const span = (x: number) => { const f = flowAt(s, x * pass, LONG); return f.head - f.tail; };
  assert.ok(span(0.5) > 3 * span(0.12) && span(0.5) > 3 * span(0.88));
});

test("the far end takes it in once, after the head is nearly home, and is still again before the next", () => {
  const s = scoreOf(rows(3));
  const loop = loopOf(s, LONG);
  const lit = Array.from({ length: 400 }, (_, i) => ({ t: (i / 400) * loop, l: flowAt(s, (i / 400) * loop, LONG).landing })).filter((x) => x.l > 0.02);
  assert.ok(lit[0].t > passOf(LONG) * 0.8 && lit.at(-1)!.t < loop - 0.1);
  assert.ok(Math.max(...lit.map((x) => x.l)) > 0.9 && Math.max(...lit.map((x) => x.l)) <= 1);
  assert.equal(lit.filter((x, i) => i > 0 && i < lit.length - 1 && x.l > lit[i - 1].l && x.l >= lit[i + 1].l).length, 1, "one swell");
});

test("a long line takes longer than a short one, not in proportion", () => {
  assert.ok(passOf(1200) > passOf(120) && passOf(1200) < 2 * passOf(120));
});

test("more is a longer light, and nothing known is drawn as the least", () => {
  assert.deepEqual([amountOf(rows(9)), amountOf(rows(10)), amountOf(rows(100))], [1, 2, 3]);
  assert.deepEqual([amountOf("one two"), amountOf({ a: 1 }), amountOf(0), amountOf(false)], [1, 1, 1, 1]);
  assert.deepEqual([amountOf(undefined), amountOf(null), amountOf(""), amountOf([])], [null, null, null, null]);
  const most = (value: unknown) => Math.max(...Array.from({ length: 200 }, (_, i) => { const f = flowAt(scoreOf(value), i / 50, LONG); return f.head - f.tail; }));
  assert.ok(most(rows(5)) < most(rows(50)) && most(rows(50)) < most(rows(500)));
  assert.equal(most(undefined), most(rows(5)));
});
