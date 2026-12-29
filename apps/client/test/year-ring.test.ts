/** The sign-in's ring against an almanac (login/yearRing.ts), and the figures a wait is drawn with (loadingFigure.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayOfYear, moonLit, moonName, moonPhase, sunHeight, yearDays } from "../src/login/yearRing.ts";
import { orderProfiles, type BrowserProfile } from "../src/login/browsers.ts";
import { loadingFigure } from "../src/components/loadingFigure.ts";

test("the moon is where an almanac has it, to within fifteen hours", () => {
  const near = (at: number, want: number) => {
    const off = Math.abs(((moonPhase(at) - want + 1.5) % 1) - 0.5) * 29.530588853 * 24;
    assert.ok(off < 15, `${new Date(at).toISOString()} is ${off.toFixed(1)} h off`);
  };
  near(Date.UTC(2026, 0, 18, 19, 52), 0);
  near(Date.UTC(2026, 2, 3, 11, 38), 0.5);
  near(Date.UTC(2026, 11, 24, 1, 28), 0.5);
  assert.equal(moonName(Date.UTC(2026, 11, 24, 1, 28)), "Full moon");
  assert.ok(moonLit(Date.UTC(2026, 11, 24, 1, 28)) > 0.98);
  assert.ok(moonLit(Date.UTC(2026, 0, 18, 19, 52)) < 0.02);
});

test("the year has all its days, once each, and today is one of them", () => {
  for (const [year, count] of [[2026, 365], [2028, 366]]) {
    const days = yearDays(new Date(year, 5, 1));
    assert.equal(days.length, count);
    assert.equal(new Set(days.map((d) => `${d.month}/${d.date}`)).size, count);
    for (const now of [new Date(year, 0, 1, 0, 1), new Date(year, 2, 29, 23, 59), new Date(year, 6, 4, 2), new Date(year, 11, 31, 23, 59)]) {
      const today = days[dayOfYear(now)];
      assert.deepEqual([today.month, today.date], [now.getMonth(), now.getDate()]);
    }
  }
});

test("the sun is lowest in December and highest in June", () => {
  const days = yearDays(new Date(2026, 0, 1));
  assert.equal([...days].sort((a, b) => b.sun - a.sun)[0].month, 5);
  assert.equal([...days].sort((a, b) => a.sun - b.sun)[0].month, 11);
  assert.ok(sunHeight(Date.UTC(2026, 5, 21)) > 0.99);
});

test("profiles: last used here first, then those with an account, most recent first", () => {
  const p = (dir: string, email: string, active: number): BrowserProfile => ({ browser: "chrome", browserName: "Chrome", dir, name: dir, email, active });
  const all = [p("guest", "", 99), p("home", "ada@example.com", 90), p("lab", "ada@example.org", 60), p("work", "ada@example.co", 80)];
  assert.deepEqual(orderProfiles(all, "chrome/lab").map((x) => x.dir), ["lab", "home", "work", "guest"]);
  assert.deepEqual(orderProfiles(all, "").map((x) => x.dir), ["home", "work", "lab", "guest"]);
  assert.equal(all[0].dir, "guest", "the list it was given is left as it was");
});

test("a wait's figure is its words': the same every time, and different from another's", () => {
  assert.deepEqual(loadingFigure("Opening the note…"), loadingFigure("Opening the note…"));
  const words = ["Opening the note…", "Opening the replay…", "Reading the model…", "Opening Foundation", "", "Reading bracket.step…"];
  assert.equal(new Set(words.map((w) => JSON.stringify(loadingFigure(w)))).size, words.length);
  for (const w of words) {
    const orbits = loadingFigure(w);
    assert.equal(new Set(orbits.map((o) => o.bead)).size, 3);
    assert.equal(orbits.filter((o) => o.dotted).length, 1);
    for (const o of orbits) assert.ok(o.flat >= 0.62 && o.flat <= 1 && o.seconds > 0 && o.from >= 0 && o.from <= 1);
  }
});
