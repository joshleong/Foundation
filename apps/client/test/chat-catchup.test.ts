import { test } from "node:test";
import assert from "node:assert/strict";
import { catchUpPlan, caughtUp, heard, mergeCaught, neverHeard, owedSince, pageCovers, singleFlight } from "../src/chat/catchUpLogic.ts";

const T = 1_800_000_000_000;

test("a reconnect asks for everything since before the drop, however long the drop was", () => {
  let h = heard(neverHeard, T, false); // the first hello: nothing owed
  assert.equal(owedSince(h), null);
  h = heard(h, T + 5_000, false); // the last message before the socket dropped
  h = heard(h, T + 5_000 + 4 * 60_000, true); // the hello of the reconnect, four minutes later
  assert.equal(owedSince(h), T + 5_000 - 10_000, "from before the drop, not from ten seconds before the hello");
  assert.equal(h.at, T + 5_000 + 4 * 60_000);
});

test("an event whose rev skips asks from the last one heard before it", () => {
  let h = heard(neverHeard, T, false);
  h = heard(h, T + 90_000, true);
  assert.equal(owedSince(h), T - 10_000);
});

test("what is owed stays owed until a catch-up from that time succeeds", () => {
  let h = heard(heard(neverHeard, T, false), T + 60_000, true);
  const asked = owedSince(h)!;
  // the fetch failed; another event, then a second drop: still from the first time
  h = heard(h, T + 61_000, false);
  h = heard(h, T + 200_000, true);
  assert.equal(owedSince(h), asked);
  // a catch-up that asked from a later time does not clear it
  assert.equal(owedSince(caughtUp(h, asked + 1)), asked);
  h = caughtUp(h, asked);
  assert.equal(owedSince(h), null);
  // and the next drop is measured from the last time heard, not from the old one
  h = heard(h, T + 300_000, true);
  assert.equal(owedSince(h), T + 200_000 - 10_000);
});

test("a second drop while a catch-up is in flight keeps the earlier time", () => {
  let h = heard(heard(neverHeard, T, false), T + 60_000, true);
  const first = owedSince(h)!;
  h = heard(h, T + 120_000, true); // dropped again before the first catch-up answered
  assert.equal(owedSince(h), first);
  h = caughtUp(h, first);
  assert.equal(owedSince(h), null);
});

test("an answer about one channel is never merged into another the person opened meanwhile", () => {
  assert.deepEqual(catchUpPlan("ch_a", "ch_a"), { merge: "ch_a", reload: null });
  // opened another while the list was out: that one is reloaded whole, the first is dropped
  assert.deepEqual(catchUpPlan("ch_a", "ch_b"), { merge: null, reload: "ch_b" });
  // nothing was open when it began, one is by now
  assert.deepEqual(catchUpPlan(null, "ch_b"), { merge: null, reload: "ch_b" });
  assert.deepEqual(catchUpPlan("ch_a", null), { merge: null, reload: null });
  assert.deepEqual(catchUpPlan(null, null), { merge: null, reload: null });
});

test("more than a page changed: the timeline is reloaded, not merged with a hole in it", () => {
  assert.equal(pageCovers({ after: false }), true);
  assert.equal(pageCovers({ after: true }), false);
});

const m = (seq: number, text = "") => ({ id: `m${seq}`, seq, text });
const seqs = (list: { seq: number }[]) => list.map((x) => x.seq);

test("what changed is merged only into the window the timeline holds", () => {
  // the newest page, complete to the foot: an edit inside it and new messages after it are taken
  const foot = { messages: [m(10), m(11), m(12)], before: true, after: false };
  const out = mergeCaught(foot, [m(4, "edited long ago"), m(11, "edited"), m(13), m(14)]);
  assert.deepEqual(seqs(out), [10, 11, 12, 13, 14], "an old message beyond an end that has more is left for its own page");
  assert.equal(out.find((x) => x.seq === 11)!.text, "edited");
  // loadOlder asks before the first held: had 4 been put in, 5..9 would never be fetched
  assert.equal(out[0].seq, 10);

  // a page around an old message (more after it): newer messages are left for loadNewer, which asks after the last held
  const around = { messages: [m(10), m(11), m(12)], before: true, after: true };
  assert.deepEqual(seqs(mergeCaught(around, [m(11, "edited"), m(40), m(41)])), [10, 11, 12]);

  // a channel held whole: everything is taken, either side
  const whole = { messages: [m(10), m(11)], before: false, after: false };
  assert.deepEqual(seqs(mergeCaught(whole, [m(3), m(12)])), [3, 10, 11, 12]);
  // nothing held yet
  assert.deepEqual(seqs(mergeCaught({ messages: [], before: false, after: false }, [m(1), m(2)])), [1, 2]);
  assert.deepEqual(seqs(mergeCaught({ messages: [], before: false, after: true }, [m(1)])), []);
});

test("catch-ups never overlap: a second ask while one runs is run once, after it", async () => {
  let running = 0;
  let most = 0;
  let runs = 0;
  let release: (() => void)[] = [];
  const go = singleFlight(async () => {
    running++;
    runs++;
    most = Math.max(most, running);
    await new Promise<void>((ok) => release.push(ok));
    running--;
  });
  const a = go();
  const b = go(); // a gap while the reconnect's catch-up is out
  const c = go();
  assert.equal(runs, 1);
  await Promise.resolve();
  release.shift()!();
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(runs, 2, "asked twice meanwhile, run once more");
  release.shift()!();
  await Promise.all([a, b, c]);
  assert.equal(most, 1);
  assert.equal(runs, 2);
  // and it runs again when asked later
  const d = go();
  await Promise.resolve();
  release.shift()!();
  await d;
  assert.equal(runs, 3);
});
