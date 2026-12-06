/**
 * Foundation's avatars (2026-11-17): the uploader on the Character studio's left, what is wired into it, and
 * the upload to main's starter set. "Main" here is a bare git repository in a temp folder with a checkout of
 * it standing in for the server's own (FOUNDATION_AVATARS_REPO).
 *
 *  - the studio gets a column on the left with the uploader hosted in it, wired from each Characters section;
 *  - a character card has an output; a section brings every character card in it, a card brings itself;
 *  - wired, finished and approved is an avatar; pending waits; a wire taken off archives what only it
 *    brought, and wired back approves it again; the first reading changes nobody's approval;
 *  - an upload commits the set to main when it changed (only those characters' files change), says "same"
 *    when it didn't, and refuses an empty set or a server that isn't a checkout;
 *  - a timer runs when it's due; a set main dropped is withdrawn on an install, and brought back.
 *
 * And (2026-12-05) this server's avatars: the roster's finished, approved characters, wired or not, on every
 * connected Foundation with no ship; the three facts said apart; two uploaders that can't take each other's
 * avatars off this server or out of the app; a history whose actor is the session's; a New avatar that spends
 * nothing; and, on a real server, who may wire, approve, ship or start one.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as Y from "yjs";

const tmp = mkdtempSync(join(tmpdir(), "foundation-avatars-"));
process.env.FOUNDATION_DATA_DIR = join(tmp, "data");
process.env.FOUNDATION_STARTER_DIR = "";

// a stand-in Meshy that counts every request: nothing in this file may reach it
let meshyHits = 0;
const meshy = createHttpServer((req, res) => {
  meshyHits++;
  res.writeHead(500).end();
});
await new Promise<void>((r) => meshy.listen(0, "127.0.0.1", () => r()));
const MESHY = `http://127.0.0.1:${(meshy.address() as { port: number }).port}`;
process.env.MESHY_API_BASE = MESHY;
process.env.MESHY_API_KEY = "msy-test-key";

// main: a bare repository with a starter set of one character, and a checkout of it for the server
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim();
const origin = join(tmp, "origin.git");
const checkout = join(tmp, "checkout");
git(tmp, "init", "--quiet", "--bare", "--initial-branch=main", origin);
git(tmp, "clone", "--quiet", origin, checkout);
git(checkout, "config", "user.name", "Test");
git(checkout, "config", "user.email", "test@example.com");
git(checkout, "checkout", "--quiet", "-b", "main");
mkdirSync(join(checkout, "apps/server/starter/characters"), { recursive: true });
writeFileSync(join(checkout, "apps/server/starter/characters/old-front.jpg"), "an old picture");
writeFileSync(join(checkout, "apps/server/starter/characters/manifest.json"), JSON.stringify({ version: 1, characters: [{ name: "Old", set: "anime", form: "mesh", identity: "", height: 1.6, files: { front: { file: "old-front.jpg", mime: "image/jpeg" } } }] }));
git(checkout, "add", "-A");
git(checkout, "commit", "--quiet", "-m", "a starter set");
git(checkout, "push", "--quiet", "origin", "main");
process.env.FOUNDATION_AVATARS_REPO = checkout;

const { closeBoards, editBoard, getBoard } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { run } = await import("../src/db.ts");
const { storeFile } = await import("../src/files.ts");
const chars = await import("../src/characters.ts");
const av = await import("../src/avatars.ts");
const changes = await import("../src/avatarchanges.ts");
const { actorScope } = await import("../src/audit.ts");
const { boardMaps, characterChoosable, entryStanding, uid, CHARACTER_OUT, SECTION_PORT, UPLOADER_IN } = await import("@foundation/protocol");
type PanelDoc = import("@foundation/protocol").PanelDoc;
type CharacterState = import("@foundation/protocol").CharacterState;
type UploaderState = import("@foundation/protocol").UploaderState;

after(() => {
  av.stopAvatars();
  closeBoards();
  meshy.close();
  child?.stdin?.end();
  child?.kill();
});

const ada = upsertUser("ada@formindustries.com", "Ada");
run("update users set role = 'member' where id = ?", ada.id);
let BOARD = "";
const m = () => boardMaps(getBoard(BOARD).doc);
const sectionNamed = (name: string) => [...m().sections.values()].find((s) => s.name === name)!;
let UP = "";
const up = () => m().uploaders.get(UP) as UploaderState;
const states = () => Object.fromEntries(up().entries.map((e) => [e.name, entryStanding(e)]));
const mainManifest = () => JSON.parse(git(checkout, "show", "origin/main:apps/server/starter/characters/manifest.json")) as { characters: Array<{ name: string; files: Record<string, { file: string; source?: string }> }> };

/** a finished mesh avatar in a section: its sheet, its still and its .mavatar in the archive */
async function finished(name: string, section: string, approve = true): Promise<{ panelId: string; id: string }> {
  const made = chars.createCharacter(BOARD, { name: "Ada", id: ada.id, human: true }, { name, set: "anime", form: "mesh", identity: `${name}, someone.`, section });
  const front = await storeFile(Buffer.from(`${name} sheet`), { name: `${name} sheet.png`, mime: "image/png", boardId: BOARD, userId: ada.id });
  const mav = await storeFile(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from(name)]), { name: `${name}.mavatar`, mime: "application/zip", boardId: BOARD, userId: ada.id });
  const c = structuredClone(m().characters.get(made.panelId)!) as CharacterState;
  c.files = { front: front.id, thumb: front.id, mavatar: mav.id };
  c.ready = true;
  run("update characters set state = ? where panel_id = ?", JSON.stringify(c), made.panelId);
  editBoard(BOARD, "characters", (doc) => boardMaps(doc).characters.set(made.panelId, c));
  if (approve) chars.setApproval(BOARD, made.panelId, "approved", ada);
  return { panelId: made.panelId, id: made.id };
}

test("the studio gets Foundation avatars on its left: the uploader hosted there, wired from each set's Characters", () => {
  BOARD = chars.openStudio(ada).id;
  const sec = sectionNamed(av.AVATARS_SECTION);
  assert.equal(sec.c0, 0);
  assert.equal(sectionNamed("Inspiration · Anime").c0, 1, "every section moved one to the right");
  assert.equal(sectionNamed("Characters · Anime").r0, sec.r0, "beside the characters");
  const card = m().objects.get(sec.host!) as PanelDoc;
  assert.equal(card.panel, "uploader");
  UP = card.id;
  const port = card.ports.find((p) => p.name === UPLOADER_IN)!;
  const wires = [...m().links.values()].filter((l) => l.to.panel === UP);
  assert.deepEqual(wires.map((l) => m().sections.get(l.from.panel)?.name).sort(), ["Characters · Abstract", "Characters · Animals", "Characters · Anime"]);
  assert.ok(wires.every((l) => l.from.port === SECTION_PORT && l.to.port === port.id));
  // laid once
  chars.upgradeStudio(BOARD);
  assert.equal([...m().objects.values()].filter((o) => o.kind === "panel" && o.panel === "uploader").length, 1);
  av.reconcile(BOARD);
  assert.deepEqual(up().inMain, ["mesh:anime:old"], "what main has, read from origin");
  // what an upload would take out of main shows before anyone presses: Old is in main and nowhere here
  assert.deepEqual(up().entries.map((e) => [e.name, entryStanding(e), e.why]), [["Old", "removed", "in main, but not on this Foundation"]]);
  assert.match(up().target ?? "", /main$/);
});

let aoi = { panelId: "", id: "" };
let hana = { panelId: "", id: "" };
let kiko = { panelId: "", id: "" };

test("a wired section brings its character cards: finished and approved is an avatar, pending waits", async () => {
  aoi = await finished("Aoi", "Characters · Anime");
  hana = await finished("Hana", "Characters · Anime", false);
  const card = m().objects.get(aoi.panelId) as PanelDoc;
  assert.equal(card.ports.find((p) => p.dir === "out")?.name, CHARACTER_OUT, "a character card has an output");
  av.reconcile(BOARD);
  assert.deepEqual(states(), { Aoi: "avatar", Hana: "waiting", Old: "removed" });
  assert.match(up().entries.find((e) => e.name === "Hana")!.why!, /approve/);
  assert.equal(up().entries[0].via, "Characters · Anime");
  // a card wired on its own, from a section that isn't wired
  kiko = await finished("Kiko", "Pipeline · Anime");
  av.reconcile(BOARD);
  assert.equal(states().Kiko, undefined);
  const out = (m().objects.get(kiko.panelId) as PanelDoc).ports[0];
  const port = (m().objects.get(UP) as PanelDoc).ports[0];
  editBoard(BOARD, "test", (doc) => boardMaps(doc).links.set("lnk_kiko", { id: "lnk_kiko", from: { panel: kiko.panelId, port: out.id }, to: { panel: UP, port: port.id } }));
  av.reconcile(BOARD);
  assert.equal(states().Kiko, "avatar");
  assert.equal(up().entries.find((e) => e.name === "Kiko")!.via, "its card");
});

test("a wire taken off archives what only it brought; wired back, it's an avatar again", () => {
  editBoard(BOARD, "test", (doc) => boardMaps(doc).links.delete("lnk_kiko"));
  av.reconcile(BOARD);
  av.reconcile(BOARD); // the approval it wrote comes round again and changes nothing more
  assert.equal(states().Kiko, undefined, "never in main: nothing to show as leaving");
  assert.equal(chars.characterById(kiko.id)!.approval, "archived");
  assert.equal(chars.roster().characters.find((c) => c.id === kiko.id)!.approval, "archived");
  const out = (m().objects.get(kiko.panelId) as PanelDoc).ports[0];
  const port = (m().objects.get(UP) as PanelDoc).ports[0];
  editBoard(BOARD, "test", (doc) => boardMaps(doc).links.set("lnk_kiko", { id: "lnk_kiko", from: { panel: kiko.panelId, port: out.id }, to: { panel: UP, port: port.id } }));
  av.reconcile(BOARD);
  assert.equal(chars.characterById(kiko.id)!.approval, "approved");
  assert.equal(states().Kiko, "avatar");
  // a character a person archived isn't brought back by a wire: it waits for their approval
  chars.setApproval(BOARD, aoi.panelId, "archived", ada);
  av.reconcile(BOARD);
  assert.equal(states().Aoi, "waiting");
  chars.setApproval(BOARD, aoi.panelId, "approved", ada);
  av.reconcile(BOARD);
});

test("an upload commits the avatars to main when they changed, and says so when they didn't", async () => {
  const before = git(checkout, "rev-parse", "origin/main");
  const r = await av.uploadAvatars(BOARD, UP, "Ada", "manual").started;
  assert.equal(r.outcome, "pushed", r.text);
  git(checkout, "fetch", "--quiet", "origin");
  assert.notEqual(git(checkout, "rev-parse", "origin/main"), before);
  const set = mainManifest();
  assert.deepEqual(set.characters.map((c) => c.name).sort(), ["Aoi", "Kiko"], "the avatars, not the one waiting, and Old is gone");
  assert.deepEqual(r.added?.sort(), ["Aoi", "Kiko"]);
  assert.deepEqual(r.removed, ["Old"]);
  const aoiFiles = set.characters.find((c) => c.name === "Aoi")!.files;
  assert.equal(aoiFiles.front.file, aoiFiles.thumb.file, "one picture that plays two roles is one file");
  assert.ok(aoiFiles.mavatar.source, "each file says which archive file it came from");
  assert.ok(git(checkout, "show", `origin/main:apps/server/starter/characters/${aoiFiles.mavatar.file}`).endsWith("Aoi"), "its .mavatar, byte for byte");
  assert.match(git(checkout, "log", "-1", "--format=%B", "origin/main"), /\+Aoi, Kiko.*−Old/s);
  assert.equal(up().last?.outcome, "pushed");
  assert.equal(up().running, undefined);
  assert.deepEqual([...up().inMain].sort(), ["mesh:anime:aoi", "mesh:anime:kiko"]);

  // the same set again: nothing to commit
  const again = await av.uploadAvatars(BOARD, UP, "Ada", "manual").started;
  assert.equal(again.outcome, "same");

  // one leaves: shown as leaving until the upload takes it out of main, and only its files change
  editBoard(BOARD, "test", (doc) => boardMaps(doc).links.delete("lnk_kiko"));
  av.reconcile(BOARD);
  assert.equal(states().Kiko, "removed");
  const second = git(checkout, "rev-parse", "origin/main");
  const third = await av.uploadAvatars(BOARD, UP, "Ada", "manual").started;
  assert.equal(third.outcome, "pushed");
  assert.deepEqual(third.removed, ["Kiko"]);
  git(checkout, "fetch", "--quiet", "origin");
  const changed = git(checkout, "diff", "--name-only", second, "origin/main", "--", "apps/server/starter/characters").split("\n");
  assert.ok(!changed.some((f) => /aoi-/.test(f)), "Aoi's files weren't touched");
  assert.equal(states().Kiko, undefined, "gone from main, gone from the card");
});

test("an upload of nothing, one under way, or from a server that isn't a checkout is refused", async () => {
  editBoard(BOARD, "test", (doc) => {
    for (const [id, l] of boardMaps(doc).links.entries()) if (l.to.panel === UP) boardMaps(doc).links.delete(id);
  });
  av.reconcile(BOARD);
  assert.throws(() => av.uploadAvatars(BOARD, UP, "Ada", "manual"), /Nothing is wired in/);
  assert.equal(chars.characterById(aoi.id)!.approval, "archived");
  // back as it was
  const port = (m().objects.get(UP) as PanelDoc).ports[0];
  editBoard(BOARD, "test", (doc) => boardMaps(doc).links.set("lnk_anime", { id: "lnk_anime", from: { panel: sectionNamed("Characters · Anime").id, port: SECTION_PORT }, to: { panel: UP, port: port.id } }));
  av.reconcile(BOARD);
  assert.equal(chars.characterById(aoi.id)!.approval, "approved");
  const first = av.uploadAvatars(BOARD, UP, "Ada", "manual");
  assert.throws(() => av.uploadAvatars(BOARD, UP, "Ada", "manual"), /already under way/);
  await first.started;

  process.env.FOUNDATION_AVATARS_REPO = join(tmp, "data");
  av.forgetRepo();
  try {
    assert.throws(() => av.uploadAvatars(BOARD, UP, "Ada", "manual"), /started from a checkout/);
    assert.throws(() => av.setTimer(BOARD, UP, 3_600_000, ada), /started from a checkout/);
    av.reconcile(BOARD);
    assert.match(up().cannot ?? "", /checkout/);
  } finally {
    process.env.FOUNDATION_AVATARS_REPO = checkout;
    av.forgetRepo();
    av.reconcile(BOARD);
  }
});

test("a timer uploads when it's due, and moves on by its interval", async () => {
  assert.throws(() => av.setTimer(BOARD, UP, 1234, ada), /a timer is one of/);
  const st = av.setTimer(BOARD, UP, 3_600_000, ada);
  assert.equal(st.every, 3_600_000);
  assert.equal(st.everyBy, "Ada");
  assert.equal(av.tick(Date.now()).length, 0, "not due yet");
  const later = Date.now() + 3_600_001;
  const runs = av.tick(later);
  assert.equal(runs.length, 1);
  const r = await runs[0];
  assert.equal(r.how, "timer");
  assert.ok(r.outcome === "same" || r.outcome === "pushed", r.text);
  assert.equal(up().nextAt, later + 3_600_000);
  av.setTimer(BOARD, UP, 0, ada);
  assert.equal(up().every, undefined);
  assert.equal(av.tick(later * 2).length, 0);
});

test("on an install: a character main took out is withdrawn (archived, kept), and one it brings back is approved", async () => {
  const dir = join(tmp, "starter");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "front.png"), "a picture");
  writeFileSync(join(dir, "clips.glb"), "glTF clips");
  const one = (name: string) => ({ name, set: "animals", form: "model", identity: "", height: 0.5, files: { front: { file: "front.png", mime: "image/png" }, clips: { file: "clips.glb", mime: "model/gltf-binary" } } });
  const write = (names: string[]) => writeFileSync(join(dir, "manifest.json"), JSON.stringify({ version: 1, characters: names.map(one) }));
  process.env.FOUNDATION_STARTER_DIR = dir;
  try {
    write(["Bao", "Dumpling"]);
    assert.equal(await chars.bringInStarter(), 2);
    const dumpling = chars.roster().characters.find((c) => c.name === "Dumpling")!;
    assert.equal(dumpling.approval, undefined, "the starter set arrives approved");
    write(["Bao"]);
    await chars.bringInStarter();
    assert.equal(chars.characterById(dumpling.id)!.approval, "archived");
    assert.ok(chars.roster().characters.some((c) => c.id === dumpling.id), "kept, with its card");
    write(["Bao", "Dumpling"]);
    await chars.bringInStarter();
    assert.equal(chars.characterById(dumpling.id)!.approval, "approved");
    assert.equal(chars.roster().characters.filter((c) => c.name === "Dumpling").length, 1, "not brought in twice");
    // a character only this install has is never withdrawn by a set that doesn't name it
    assert.equal(chars.characterById(hana.id)!.approval, "pending");
  } finally {
    process.env.FOUNDATION_STARTER_DIR = "";
  }
  assert.ok(existsSync(join(checkout, ".git")));
  assert.ok(readFileSync(join(dir, "manifest.json"), "utf8"));
  void uid;
});

// ---------- this server's avatars (2026-12-05) ----------

const entry = (name: string) => up().entries.find((e) => e.name === name);
const portOf = (panel: string) => (m().objects.get(panel) as PanelDoc).ports[0].id;
const wire = (id: string, from: string, fromPort: string, to: string) => editBoard(BOARD, "test", (doc) => boardMaps(doc).links.set(id, { id, from: { panel: from, port: fromPort }, to: { panel: to, port: portOf(to) } }));
const unwire = (id: string) => editBoard(BOARD, "test", (doc) => boardMaps(doc).links.delete(id));
const settled = () => new Promise((r) => setTimeout(r, 300));

test("this server's avatars are the roster's: finished and approved, wired or not, with no ship; the card says approved, on this server and shipped apart", async () => {
  await settled();
  av.reconcile(BOARD);
  const offered = chars.roster().characters.filter(characterChoosable);
  assert.equal(up().server.count, offered.length, "the count is what GET /api/characters offers to wear");
  const aoiNow = entry("Aoi")!;
  assert.deepEqual([aoiNow.wired, aoiNow.approval, aoiNow.ready, aoiNow.onServer, aoiNow.shipped], [true, "approved", true, true, true]);
  const hanaNow = entry("Hana")!;
  assert.deepEqual([hanaNow.approval, hanaNow.ready, hanaNow.onServer], ["pending", true, false]);
  assert.equal(hanaNow.why, "approve it");
  // the starter set's two arrived approved in a section no wire brings: on this server all the same, and said so
  assert.deepEqual(up().server.unwired.map((u) => u.name).sort(), ["Bao", "Dumpling"]);
  assert.ok(offered.some((c) => c.name === "Bao"), "and offered to wear, with nothing shipped");
});

test("New avatar: a card in a set's wired Characters section, waiting for its stages; nothing is spent, and nothing is on this server yet", async () => {
  const before = changes.recentChanges().length;
  const made = chars.createCharacter(BOARD, { name: "Ada", id: ada.id, human: true }, { name: "Nova", set: "Anime", form: "mesh" });
  av.reconcile(BOARD);
  const nova = entry("Nova")!;
  assert.equal(nova.via, "Characters · Anime", "already wired in, by its section");
  assert.deepEqual([nova.wired, nova.onServer, nova.ready, nova.approval, nova.why], [true, false, false, "pending", "finish its stages"]);
  assert.equal(nova.panel, made.panelId);
  assert.equal(changes.recentChanges().length, before, "no change to this server's set");
  assert.equal(meshyHits, 0, "the stand-in Meshy heard nothing");
});

test("two uploaders: a wire off on one archives only what no other brings; a ship is this server's whole set, whichever is pressed", async () => {
  const anime = sectionNamed("Characters · Anime").id;
  const UP2 = "pnl_second_uploader";
  editBoard(BOARD, "test", (doc) => {
    const bm = boardMaps(doc);
    const card = bm.objects.get(UP) as PanelDoc;
    bm.sections.set("sec_second", { id: "sec_second", name: "Second uploader", c0: 9, c1: 9, r0: 0, r1: 0, host: UP2 });
    bm.objects.set(UP2, { ...card, id: UP2, sectionId: "sec_second", ports: [{ id: "port_second", name: UPLOADER_IN, dir: "in", type: card.ports[0].type }] });
  });
  wire("lnk_second", anime, SECTION_PORT, UP2);
  av.reconcile(BOARD);
  const second = () => m().uploaders.get(UP2) as UploaderState;
  assert.equal(second().entries.find((e) => e.name === "Aoi")?.onServer, true);
  // the first card's wire off: the second still brings Aoi, so it stays on this server
  unwire("lnk_anime");
  av.reconcile(BOARD);
  av.reconcile(BOARD);
  assert.equal(chars.characterById(aoi.id)!.approval, "approved", "not this wire's alone");
  assert.equal(entry("Aoi"), undefined, "the first card no longer shows it");
  // the second's wire off too: now it was only that wire's
  unwire("lnk_second");
  av.reconcile(BOARD);
  assert.equal(chars.characterById(aoi.id)!.approval, "archived");
  wire("lnk_second", anime, SECTION_PORT, UP2);
  av.reconcile(BOARD);
  assert.equal(chars.characterById(aoi.id)!.approval, "approved", "the card that archived it brings it back");
  wire("lnk_anime", anime, SECTION_PORT, UP);
  av.reconcile(BOARD);

  // shipped from the second card, it is the whole server's set: Bao and Dumpling, wired into neither, go too
  const server = [...av.serverAvatars().avatars.values()].map((c) => c.name).sort();
  const r = await actorScope.run({ kind: "person", id: ada.id, name: "Ada" }, () => av.uploadAvatars(BOARD, UP2, "Ada", "manual").started);
  assert.equal(r.outcome, "pushed", r.text);
  assert.deepEqual(mainManifest().characters.map((c) => c.name).sort(), server);
  assert.deepEqual(r.removed ?? [], [], "nothing either card brings was taken out");
  // and the first card, pressed now, has nothing to add or take away
  assert.equal((await av.uploadAvatars(BOARD, UP, "Ada", "manual").started).outcome, "same");
  av.reconcile(BOARD);
  assert.equal(up().entries.filter((e) => !e.wired).length, 0, "nothing leaving");
  const shipped = changes.recentChanges().find((c) => c.what === "shipped")!;
  assert.deepEqual([shipped.by, shipped.byKind], ["Ada", "person"]);
  assert.match(shipped.name, /\+.*Bao/);
  editBoard(BOARD, "test", (doc) => {
    const bm = boardMaps(doc);
    bm.links.delete("lnk_second");
    bm.objects.delete(UP2);
    bm.sections.delete("sec_second");
  });
  av.reconcile(BOARD);
});

test("an uploader is its board and its id: one with the same id on another grid that still brings a character keeps it on when this one's wire comes off; their timers are their own", async () => {
  const { createBoardRow } = await import("../src/boards.ts");
  const { one } = await import("../src/db.ts");
  const { appendSection } = await import("@foundation/protocol");
  const other = createBoardRow("Another studio");
  const card = m().objects.get(UP) as PanelDoc;
  const aoiState = structuredClone(m().characters.get(aoi.panelId)!) as CharacterState;
  // the other grid: Aoi's card wired into an uploader whose card has the same id as this studio's
  editBoard(other, "test", (doc) => {
    const bm = boardMaps(doc);
    const sec = appendSection(doc, "Elsewhere");
    const aoiCard = { ...(m().objects.get(aoi.panelId) as PanelDoc), id: "pnl_aoi_elsewhere", sectionId: sec.id };
    bm.objects.set(aoiCard.id, aoiCard);
    bm.characters.set(aoiCard.id, aoiState);
    bm.objects.set(UP, { ...card, sectionId: sec.id });
    bm.links.set("lnk_elsewhere", { id: "lnk_elsewhere", from: { panel: aoiCard.id, port: aoiCard.ports.find((p) => p.dir === "out")!.id }, to: { panel: UP, port: card.ports[0].id } });
  });
  av.reconcile(other);
  assert.equal((boardMaps(getBoard(other).doc).uploaders.get(UP) as UploaderState).entries.find((e) => e.name === "Aoi")?.wired, true, "the other grid's uploader brings Aoi");
  // this studio's wire off: the other grid's uploader still brings Aoi, so it stays on this server
  unwire("lnk_anime");
  av.reconcile(BOARD);
  av.reconcile(BOARD);
  assert.equal(chars.characterById(aoi.id)!.approval, "approved", "another uploader brings it, whatever its card's id");
  wire("lnk_anime", sectionNamed("Characters · Anime").id, SECTION_PORT, UP);
  av.reconcile(BOARD);
  // a timer on each: turning one off leaves the other's
  av.setTimer(other, UP, 3_600_000, ada);
  av.setTimer(BOARD, UP, 3_600_000, ada);
  av.setTimer(BOARD, UP, 0, ada);
  assert.ok(one("select 1 from avatar_timers where board_id = ? and panel_id = ?", other, UP), "the other grid's timer is still set");
  av.setTimer(other, UP, 0, ada);
  editBoard(other, "test", (doc) => {
    boardMaps(doc).links.delete("lnk_elsewhere");
    boardMaps(doc).objects.delete(UP);
  });
  av.reconcile(other);
  await settled();
  av.reconcile(BOARD);
});

test("history: who put what on this server or took it off is the session's; a timer's ship is the system's; the card shows the newest", async () => {
  // a person's request takes the wire off (its own write, in its session's scope)
  actorScope.run({ kind: "person", id: ada.id, name: "Ada" }, () => editBoard(BOARD, "system", (doc) => boardMaps(doc).links.delete("lnk_anime")));
  av.reconcile(BOARD);
  const off = changes.recentChanges().find((c) => c.character === aoi.id)!;
  assert.deepEqual([off.what, off.by, off.byKind], ["archived", "Ada", "person"]);
  assert.match(off.detail ?? "", /wire/);
  // a subsystem's write names nobody: the system
  wire("lnk_anime", sectionNamed("Characters · Anime").id, SECTION_PORT, UP);
  av.reconcile(BOARD);
  const back = changes.recentChanges()[0];
  assert.deepEqual([back.what, back.name, back.by, back.byKind], ["back", "Aoi", "the system", "system"]);
  // a person's word on a card, by their session
  const dumpling = chars.roster().characters.find((c) => c.name === "Dumpling")!;
  chars.setApproval(dumpling.boardId, dumpling.panelId, "archived", ada);
  assert.deepEqual(((c) => [c.what, c.name, c.by])(changes.recentChanges()[0]), ["archived", "Dumpling", "Ada"]);
  // a timer's ship (it takes Dumpling out of the app) is the system's, and says whose timer
  av.setTimer(BOARD, UP, 3_600_000, ada);
  const runs = av.tick(Date.now() + 3_600_001);
  assert.equal((await runs[0]).outcome, "pushed");
  av.setTimer(BOARD, UP, 0, ada);
  const ship = changes.recentChanges().find((c) => c.what === "shipped")!;
  assert.deepEqual([ship.by, ship.byKind, ship.name], ["the system", "system", "−Dumpling"]);
  assert.match(ship.detail ?? "", /timer Ada set/);
  await settled();
  av.reconcile(BOARD);
  assert.deepEqual(up().history, changes.recentChanges(), "the card shows the newest, newest first");
  assert.ok(up().history.length <= 20);
});

test("reading this server's avatars, the roster or an uploader that is up to date writes no board", async () => {
  await settled();
  av.reconcile(BOARD);
  let writes = 0;
  const count = () => writes++;
  const doc = getBoard(BOARD).doc;
  doc.on("update", count);
  try {
    av.reconcile(BOARD);
    chars.roster();
    av.serverAvatars();
    changes.recentChanges();
    assert.equal(writes, 0);
  } finally {
    doc.off("update", count);
  }
});

// ---------- on a real server: who may wire, approve, ship or start a new avatar ----------

const serverDir = resolve(import.meta.dirname, "..");
let child: ChildProcess | undefined;
let base = "";
let home = "";
const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createNetServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
async function call(method: string, path: string, who: { cookie?: string; bearer?: string } = {}, body?: unknown) {
  const headers: Record<string, string> = {};
  if (who.cookie) Object.assign(headers, { cookie: who.cookie, origin: "http://localhost:1430" });
  if (who.bearer) headers.authorization = `Bearer ${who.bearer}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, text, json };
}
const signIn = async (email: string) => {
  const res = await fetch(`${base}/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, name: email.split("@")[0] }) });
  assert.equal(res.status, 200, await res.text());
  return res.headers.get("set-cookie")!.split(";")[0];
};
const dbNow = <T>(sql: string, ...args: Array<string | number>) => {
  const d = new DatabaseSync(join(home, "data", "foundation.db"), { readOnly: true });
  try {
    return d.prepare(sql).all(...args) as T[];
  } finally {
    d.close();
  }
};
function stored(board: string) {
  const doc = new Y.Doc();
  for (const r of dbNow<{ update_blob: Uint8Array }>("select update_blob from board_updates where board_id = ? order by seq", board)) Y.applyUpdate(doc, r.update_blob);
  return boardMaps(doc);
}
async function until<T>(what: string, f: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const v = f();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`waited for ${what}`);
}

test("on a real server: a viewer can't start, approve, ship or wire; an agent can add a character but not approve, ship, set the timer or write history; New avatar spends nothing", async () => {
  home = mkdtempSync(join(tmpdir(), "foundation-avatars-server-"));
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOUNDATION_|SLACK_|ANTHROPIC_|GOOGLE_|GITHUB_|MESHY_|T3)/.test(k)) env[k] = v;
  Object.assign(env, {
    FOUNDATION_PORT: String(port),
    FOUNDATION_ROOT: home,
    FOUNDATION_EXIT_WITH_PARENT: "1",
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_AVATARS_REPO: "",
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    ANTHROPIC_API_KEY: "",
    T3_CLI: join(home, "no-t3"),
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "boss@example.test",
    MESHY_API_BASE: MESHY,
    MESHY_API_KEY: "msy-test-key",
  });
  let said = "";
  child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stdout!.on("data", (d) => (said += d));
  child.stderr!.on("data", (d) => (said += d));
  base = `http://127.0.0.1:${port}`;
  let up_ = false;
  for (let i = 0; i < 1200 && child.exitCode === null && !up_; i++) {
    try {
      up_ = (await fetch(`${base}/api/health`)).ok;
    } catch {
      /* not listening yet */
    }
    if (!up_) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(up_, said);
  const hits = meshyHits;

  const person = { cookie: await signIn("ada@example.test") };
  const boss = { cookie: await signIn("boss@example.test") };
  const viewer = { cookie: await signIn("vic@example.test") };
  const studio = (await call("POST", "/api/characters/studio", person)).json.id as string;
  assert.ok(studio);
  const vicId = (await call("GET", "/api/me", viewer)).json.user.id;
  assert.equal((await call("POST", `/api/boards/${studio}/people`, boss, { userId: vicId, role: "viewer" })).status, 200);
  const agent = { bearer: (await call("POST", "/api/agent/token", person)).json.token as string };
  assert.ok(agent.bearer);
  const uploader = await until("the uploader", () => [...stored(studio).objects.values()].find((o) => o.kind === "panel" && o.panel === "uploader"));
  const at = (rest: string) => `/api/boards/${studio}/uploaders/${uploader.id}${rest}`;

  // a person's New avatar: a card in a wired Characters section, on the uploader as waiting; nothing reaches Meshy
  const made = await call("POST", `/api/boards/${studio}/characters`, person, { name: "Nova", form: "mesh", set: "Anime" });
  assert.equal(made.status, 200, made.text);
  const nova = made.json.character.panelId as string;
  const tile = await until("Nova on the uploader", () => (stored(studio).uploaders.get(uploader.id) as UploaderState | undefined)?.entries.find((e) => e.name === "Nova"));
  assert.deepEqual([tile.wired, tile.onServer, tile.why], [true, false, "finish its stages"]);

  // a viewer: no New avatar, no Approve, no ship, no timer, no wire
  const history = () => dbNow<{ n: number }>("select count(*) as n from avatar_changes")[0].n;
  const before = history();
  assert.equal((await call("POST", `/api/boards/${studio}/characters`, viewer, { name: "Nope", form: "mesh", set: "Anime" })).status, 403);
  assert.equal((await call("POST", `/api/boards/${studio}/characters/${nova}/approval`, viewer, { approval: "approved" })).status, 403);
  assert.equal((await call("POST", at("/upload"), viewer, {})).status, 403);
  assert.equal((await call("POST", at("/timer"), viewer, { every: 3_600_000 })).status, 403);
  const linksBefore = stored(studio).links.size;
  assert.notEqual((await call("POST", `/api/boards/${studio}/tools/connect`, viewer, { from_panel: nova, from_port: "character", to_panel: uploader.id, to_port: UPLOADER_IN })).status, 200);
  assert.equal(stored(studio).links.size, linksBefore);

  // an agent's bearer: it may add a character (that spends nothing), not approve, ship or set the timer
  assert.equal((await call("POST", `/api/boards/${studio}/tools/add_character`, agent, { name: "Wren's", form: "mesh", set: "Anime", identity: "a fox" })).status, 200);
  assert.equal((await call("POST", `/api/boards/${studio}/characters/${nova}/approval`, agent, { approval: "approved" })).status, 403);
  assert.equal((await call("POST", at("/upload"), agent, {})).status, 403);
  assert.equal((await call("POST", at("/timer"), agent, { every: 3_600_000 })).status, 403);
  // no door writes the history: nothing above changed this server's set, so nothing was written
  for (const path of ["/api/avatars/history", "/api/avatars/changes", `/api/boards/${studio}/uploaders/${uploader.id}/history`]) assert.equal((await call("POST", path, agent, { what: "added", name: "Forged", by: "Josh" })).status, 404);
  assert.equal(history(), before);

  // a person's ship reaches the route and is refused for what it is (this server can't ship)
  const ship = await call("POST", at("/upload"), person, {});
  assert.equal(ship.status, 409);
  assert.match(ship.json.error, /turned off/);
  assert.equal(meshyHits, hits, "nothing here reached Meshy");
});
