/**
 * The floor keeps the grid at least MIN_PAPER wide. Opening the side pane by
 * hand beside a session on a narrow window keeps the pane (it was asked for)
 * and narrows the session instead, then closes search, then narrows the pane.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const win = { innerWidth: 1100, addEventListener() {}, removeEventListener() {} };
(globalThis as unknown as { window: typeof win }).window = win;

const { setUi, getUi, floorInsets, MIN_PAPER, WIDTHS } = await import("../src/state/ui");
const paper = () => win.innerWidth - floorInsets().left - floorInsets().right;

test("the pane opened by hand beside a session: the session narrows, the grid keeps its paper", () => {
  win.innerWidth = 1100;
  setUi({ pane: false, session: "s1", sessions: [{ id: "s1", kind: "agent", title: "x" }], sessionW: 460, paneW: 272, search: false });
  assert.ok(paper() >= MIN_PAPER);
  setUi({ pane: true });
  assert.equal(getUi().pane, true, "the pane opened");
  assert.ok(paper() >= MIN_PAPER, `paper ${paper()}`);
  assert.ok(getUi().sessionW < 460 && getUi().sessionW >= WIDTHS.session.min);
});

test("not enough even with the session at its narrowest: search closes, then the pane narrows", () => {
  win.innerWidth = 1000;
  setUi({ pane: false, session: "s1", sessions: [{ id: "s1", kind: "agent", title: "x" }], sessionW: 460, paneW: 272, search: true, searchW: 380 });
  setUi({ pane: true });
  assert.equal(getUi().pane, true);
  assert.equal(getUi().search, false);
  assert.equal(getUi().sessionW, WIDTHS.session.min);
  assert.ok(paper() >= MIN_PAPER - 1 || getUi().paneW === WIDTHS.pane.min, `paper ${paper()}, pane ${getUi().paneW}`);
});

test("on a wide window nothing narrows", () => {
  win.innerWidth = 1920;
  setUi({ pane: false, session: "s1", sessions: [{ id: "s1", kind: "agent", title: "x" }], sessionW: 460, paneW: 272, search: true, searchW: 380 });
  setUi({ pane: true });
  assert.equal(getUi().sessionW, 460);
  assert.equal(getUi().search, true);
  assert.equal(getUi().paneW, 272);
});

test("in ChatForm the session column takes no width: the floor's left is the rail, and the column's own on leaving", () => {
  win.innerWidth = 1920;
  setUi({ pane: true, paneW: 272, session: "s1", sessions: [{ id: "s1", kind: "agent", title: "x" }], sessionW: 460, search: false, inChat: false });
  assert.equal(floorInsets().left, 272 + 460);
  setUi({ inChat: true, chatRail: true });
  assert.equal(floorInsets().left, 52);
  assert.equal(getUi().session, "s1", "the session is kept");
  setUi({ chatRail: false });
  assert.equal(floorInsets().left, 272, "the menu opened by hand in ChatForm");
  setUi({ inChat: false });
  assert.equal(floorInsets().left, 272 + 460);
});

// ----- the top bar's tabs are spaces; a session is not one -----

const { noteSpaceOpen, closeSpaceTab, newSession, toggleSession } = await import("../src/state/ui");

test("opening a space gives it a tab once; closing the showing tab says which to show next; the last tab stays", () => {
  setUi({ spaces: [] });
  noteSpaceOpen("a");
  noteSpaceOpen("b");
  noteSpaceOpen("c");
  noteSpaceOpen("b");
  assert.deepEqual(getUi().spaces, ["a", "b", "c"]);
  assert.equal(closeSpaceTab("a", "b"), null); // not the showing one: nothing to switch to
  assert.deepEqual(getUi().spaces, ["b", "c"]);
  assert.equal(closeSpaceTab("c", "c"), "b");
  assert.equal(closeSpaceTab("b", "b"), null);
  assert.deepEqual(getUi().spaces, ["b"]);
});

test("a session never makes a tab; the bottom bar's button puts it away and brings it back", () => {
  setUi({ spaces: ["b"], sessions: [], session: null });
  toggleSession(); // none yet: starts one
  const id = getUi().session;
  assert.ok(id);
  assert.deepEqual(getUi().spaces, ["b"]);
  toggleSession();
  assert.equal(getUi().session, null);
  toggleSession();
  assert.equal(getUi().session, id);
  newSession();
  assert.equal(getUi().sessions.length, 2);
  assert.deepEqual(getUi().spaces, ["b"]);
});

// ----- a phone (2026-12-07): panes are sheets over the paper, one at a time, and take no width -----

const { isRail, isSheets, sheetOpen, closeSheets, togglePane, paneWidth } = await import("../src/state/ui");

test("on a phone's width every pane is a sheet: no side inset, one open at a time, and the paper whole again when it closes", () => {
  win.innerWidth = 393;
  setUi({ size: "wide", inChat: false, pane: true, paneW: 272, session: null, search: false, agents: false, tool: null });
  setUi({ size: "compact" });
  assert.equal(isSheets(), true);
  assert.equal(sheetOpen(), false, "arriving on a phone's width, nothing is up");
  setUi({ pane: true });
  assert.deepEqual([floorInsets().left, floorInsets().right], [0, 0]);
  assert.equal(getUi().paneW, 272, "the menu's own width is kept for the desk");
  setUi({ agents: true });
  assert.deepEqual([getUi().pane, getUi().agents], [false, true], "the one just asked for shows");
  setUi({ tool: "terminal" });
  assert.deepEqual([getUi().agents, getUi().tool], [false, "terminal"]);
  setUi({ session: "s1", sessions: [{ id: "s1", kind: "agent", title: "x" }] });
  assert.deepEqual([getUi().tool, getUi().session], [null, "s1"]);
  setUi({ pane: true });
  assert.deepEqual([getUi().session, getUi().pane], [null, true]);
  assert.equal(sheetOpen(), true);
  closeSheets();
  assert.equal(sheetOpen(), false);
  assert.deepEqual([floorInsets().left, floorInsets().right], [0, 0]);
});

test("a phone's ChatForm has no rail: the menu is a sheet behind the top bar's button, and the desk's rail is back when the screen is wide", () => {
  setUi({ size: "medium", inChat: true, chatRail: true, pane: false });
  assert.equal(isRail(), false);
  assert.equal(paneWidth(), 0);
  setUi(togglePane());
  assert.equal(getUi().pane, true);
  assert.equal(floorInsets().left, 0);
  setUi(togglePane());
  assert.equal(getUi().pane, false);
  win.innerWidth = 1920;
  setUi({ size: "wide" });
  assert.equal(isRail(), true);
  assert.equal(floorInsets().left, 52);
  setUi({ inChat: false });
});
