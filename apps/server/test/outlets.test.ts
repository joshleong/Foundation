/**
 * What a card could give, pulled out into a table (2026-11-30; outlets.ts, packages/protocol/src/outlets.ts).
 *
 *  - a system's answer is read as lists (top level, and one level down), named in words; CSV is RFC 4180 and a
 *    cell that would start a formula is defused;
 *  - a connector card offers each list its system answers; pulling one makes its port, a table and the wire, and
 *    the table then follows that list (not the main one); the same pull twice, or the same request_id, makes one;
 *  - an offline system offers nothing and says why; a viewer can't pull;
 *  - a page card offers nothing, and starts nothing, while its live page isn't open;
 *  - in the real browser found on this computer: the tables on a card's live page are read for the admin who
 *    has it open, refused to anyone else and to an agent without leave, pulled into a table, and read again on
 *    refresh. Skipped where there is no browser.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket, WebSocketServer } from "ws";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-outlets-"));
process.env.FOUNDATION_WORK_DIR = mkdtempSync(join(tmpdir(), "foundation-outlets-work-"));
process.env.FOUNDATION_STARTER_DIR = "";
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_BROWSER_HOME = "about:blank";

const { closeBoards, editBoard, getBoard, createBoardRow } = await import("../src/boards.ts");
const auth = await import("../src/auth.ts");
const { run: runSql } = await import("../src/db.ts");
const { runTool } = await import("../src/tools.ts");
const { feedConnectors, setConnectorReader, stopFlows } = await import("../src/flows.ts");
const { pageRecords } = await import("../src/outlets.ts");
const { tableRows } = await import("../src/machineio.ts");
const { handleUpgrade } = await import("../src/sockets.ts");
const hb = await import("../src/hostbrowser.ts");
const { appendSection, boardMaps, outletWords, pageOutletId, recordLists, toCsv, uid, TABLE_PORT } = await import("@foundation/protocol");
type PanelDoc = import("@foundation/protocol").PanelDoc;
type TableDoc = import("@foundation/protocol").TableDoc;
type Outlet = import("@foundation/protocol").Outlet;
type ConnectorState = import("../src/connectors.ts").ConnectorState;

const boss = auth.upsertUser("boss@formindustries.com", "Boss");
const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const board = createBoardRow("Outlets");
const person = { boardId: board, actor: "Ada Lovelace", userId: ada.id, person: true };
const m = () => boardMaps(getBoard(board).doc);
const rowsOf = (id: string) => tableRows(getBoard(board).doc, m().objects.get(id) as TableDoc);

// a stand-in BomForm: three lists, one of them one level down
let undocumented = [
  { partNumber: "05506-10254", name: "R32 compressor", vendor: "Mitsubishi", docStatus: "missing" },
  { partNumber: "05506-10311", name: "Expansion valve", vendor: null, docStatus: "requested" },
];
let offline = false;
let reads = 0;
setConnectorReader(async (id) => {
  reads++;
  if (offline) return { id, name: "BomForm", ok: false, url: "", summary: "offline — the Data Room answered 503", metrics: [], checkedAt: Date.now() } as ConnectorState;
  return {
    id,
    name: "BomForm",
    ok: true,
    url: "",
    summary: "2 cert programs",
    metrics: [],
    detail: {
      fetchedAt: "2026-11-30",
      counts: { reviews: 3 },
      certProjects: [
        { code: "UL-2271", agency: "UL", itemsOpen: 3 },
        { code: "FCC-15", agency: "FCC", itemsOpen: 0 },
      ],
      critical: { total: 9, undocumented },
      costs: [{ code: "A7", partCount: 276, missingPriceCount: 12 }],
      submissions: [],
    },
    checkedAt: Date.now(),
  } as ConnectorState;
});

const sec = editBoard(board, "test", (doc) => appendSection(doc, "Supply"));
const bom = { id: uid("pnl"), kind: "panel", panel: "connector", connector: "bomform", sectionId: sec.id, name: "BomForm", x: 0, y: 0, float: false, bornAt: 1, w: 440, h: 300, ports: [{ id: "p_in", name: "in", dir: "in", type: "json" }, { id: "p_out", name: "out", dir: "out", type: "json" }] } as unknown as PanelDoc;
const page = { id: uid("pnl"), kind: "panel", panel: "app", via: "browser", url: "http://127.0.0.1:1/", sectionId: sec.id, name: "Airform BOM", x: 0, y: 0, float: false, bornAt: 2, w: 720, h: 520, ports: [] } as unknown as PanelDoc;
editBoard(board, "test", (doc) => {
  boardMaps(doc).objects.set(bom.id, bom);
  boardMaps(doc).objects.set(page.id, page);
});

async function listen(s: Server): Promise<number> {
  for (let i = 0; i < 40; i++) {
    const port = 15100 + Math.floor(Math.random() * 20000);
    const ok = await new Promise<boolean>((done) => {
      s.once("error", () => done(false));
      s.listen(port, "127.0.0.1", () => done(true));
    });
    if (ok) return (s.address() as AddressInfo).port;
  }
  throw new Error("no free port");
}

let server: Server;
let site: Server;
let base = "";
let siteUrl = "";
let parts = [
  ["05506-10254", "Mitsubishi R32 Compressor", "$200.30", "50"],
  ["05506-10255", "Digital Expansion Valve", "$30", "40"],
  ["05506-10256", 'Copper Tubing, 3/8"', "$50.87", "10"],
];
before(async () => {
  const wss = new WebSocketServer({ noServer: true });
  server = createServer((_req, res) => res.writeHead(404).end());
  server.on("upgrade", (req, socket, head) => handleUpgrade(wss, req, socket, head));
  base = `ws://127.0.0.1:${await listen(server)}`;
  site = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (req.url?.startsWith("/cert")) return void res.end(CERT_PAGE);
    res.end(
      `<!doctype html><title>Registered parts</title><h1>Airform BOM</h1><h2>Registered parts</h2>
       <table><thead><tr><th>Part number</th><th>Name</th><th>Unit cost</th><th>Inventory</th></tr></thead><tbody>
       ${parts.map((r) => `<tr>${r.map((c) => `<td>${c.replace(/"/g, "&quot;")}</td>`).join("")}</tr>`).join("")}
       </tbody></table>
       <table style="display:none"><tr><th>a</th><th>b</th></tr><tr><td>hidden</td><td>x</td></tr></table>
       <table><tr><td>one column only</td></tr></table>`,
    );
  });
  siteUrl = `http://127.0.0.1:${await listen(site)}`;
});
after(async () => {
  await hb.stopHostBrowser();
  server?.close();
  site?.close();
  stopFlows();
  setConnectorReader(null);
  closeBoards();
});

test("a system's answer as lists: top level and one level down, named in words; a page's table by its columns", () => {
  const lists = recordLists({ counts: { a: 1 }, certProjects: [{ code: "UL", nested: { x: 1 }, tags: ["a"] }], critical: { total: 2, undocumented: [{ partNumber: "1" }] }, empty: [], names: ["a", "b"] });
  assert.deepEqual(lists.map((l) => l.id), ["certProjects", "critical.undocumented"]);
  assert.deepEqual(lists[0].rows, [{ code: "UL" }], "a cell holds a value, not an object or a list");
  assert.equal(outletWords("certProjects"), "Cert projects");
  assert.equal(outletWords("critical.undocumented"), "Critical · undocumented");
  assert.equal(outletWords("part_number"), "Part number");
  assert.equal(pageOutletId(["Part number", "Unit cost"]), "page:part-number_unit-cost");
  assert.equal(pageOutletId(["Part number", "Unit cost"]), pageOutletId(["part  NUMBER", "unit cost"]), "the same columns are the same outlet");
  assert.deepEqual(pageRecords({ title: "", columns: ["Qty", "Qty", ""], rows: [["1", "2", "3"]] }), { columns: ["Qty", "Qty 2", "col3"], rows: [{ Qty: "1", "Qty 2": "2", col3: "3" }] });
});

test("CSV: quoted where it must be, CRLF, and a cell that would start a formula is defused", () => {
  const csv = toCsv([
    { part: "05506-10254", name: 'Tubing, 3/8"', cost: 50.87, note: null },
    { part: "=HYPERLINK(\"http://x\")", name: "two\nlines", cost: -4, note: "+1" },
  ]);
  assert.equal(csv, 'part,name,cost,note\r\n05506-10254,"Tubing, 3/8""",50.87,\r\n"\'=HYPERLINK(""http://x"")","two\nlines",-4,\'+1\r\n');
  assert.equal(toCsv([{ a: 1, b: 2 }], ["b"]), "b\r\n2\r\n", "the columns asked for, in that order");
});

test("a connector offers each list its system answers; the first is what its out port already carries", async () => {
  const out = (await runTool(person, "card_outlets", { card: bom.id })) as { card: { kind: string }; outlets: Outlet[] };
  assert.equal(out.card.kind, "connector");
  assert.deepEqual(out.outlets.map((o) => [o.id, o.name, o.rows]), [
    ["certProjects", "Cert projects", 2],
    ["critical.undocumented", "Critical · undocumented", 2],
    ["costs", "Costs", 1],
  ]);
  assert.equal(out.outlets[0].port, "p_out");
  assert.equal(out.outlets[1].port, undefined);
  assert.deepEqual(out.outlets[1].columns, ["partNumber", "name", "vendor", "docStatus"]);
  assert.equal(out.outlets[1].sample[0].partNumber, "05506-10254");
  // looking wrote nothing
  assert.equal((m().objects.get(bom.id) as PanelDoc).ports.length, 2);
  assert.equal(m().links.size, 0);
});

test("pulling a list makes its port, a table and the wire; the table follows that list, and a second pull makes nothing new", async () => {
  const pulled = (await runTool(person, "pull_outlet", { card: bom.id, outlet: "critical.undocumented", request_id: "r1" })) as { table: string; link: string; port: string; section: string; rows: number; already?: boolean };
  assert.equal(pulled.rows, 2);
  const card = m().objects.get(bom.id) as PanelDoc;
  const port = card.ports.find((p) => p.id === pulled.port)!;
  assert.deepEqual([port.dir, port.outlet, port.name, port.type], ["out", "critical.undocumented", "Critical · undocumented", "data"]);
  const link = m().links.get(pulled.link)!;
  assert.deepEqual([link.from.panel, link.from.port, link.to.panel, link.to.port], [bom.id, port.id, pulled.table, TABLE_PORT]);
  // a card that doesn't fill its section: the table goes beside it, in the same section
  assert.equal(pulled.section, sec.id);
  assert.deepEqual(rowsOf(pulled.table), [
    ["partNumber", "name", "vendor", "docStatus"],
    ["05506-10254", "R32 compressor", "Mitsubishi", "missing"],
    ["05506-10311", "Expansion valve", "", "requested"],
  ]);
  assert.equal(m().flows.get(pulled.table)?.status, "ok");
  // the main port has no wire, so nothing was put on it
  assert.equal(card.outputs?.p_out, undefined);

  // the same request_id, and the same pull again: the one table
  const again = (await runTool(person, "pull_outlet", { card: bom.id, outlet: "critical.undocumented", request_id: "r1" })) as { table: string };
  assert.equal(again.table, pulled.table);
  const third = (await runTool(person, "pull_outlet", { card: bom.id, outlet: "critical.undocumented", request_id: "r2" })) as { table: string; already?: boolean };
  assert.deepEqual([third.table, third.already], [pulled.table, true]);
  assert.equal([...m().objects.values()].filter((o) => o.kind === "table").length, 1);

  // upstream changes flow while wired
  undocumented = [...undocumented, { partNumber: "05506-10400", name: "Brazed plate heat exchanger", vendor: "Alfa", docStatus: "missing" }];
  await feedConnectors(board, true);
  assert.equal(rowsOf(pulled.table).length, 4);

  // the main list too, on the port it always had
  const main = (await runTool(person, "pull_outlet", { card: bom.id, outlet: "certProjects" })) as { table: string; port: string };
  assert.equal(main.port, "p_out");
  assert.deepEqual(rowsOf(main.table)[1], ["UL-2271", "UL", "3"]);
  const listed = (await runTool(person, "card_outlets", { card: bom.id })) as { outlets: Outlet[] };
  assert.deepEqual(listed.outlets.map((o) => Boolean(o.port)), [true, true, false]);
});

test("an offline system offers nothing and says why; a list it doesn't have is named; a viewer can't pull", async () => {
  offline = true;
  const out = (await runTool(person, "card_outlets", { card: bom.id })) as { outlets: Outlet[]; why?: string };
  assert.deepEqual(out.outlets, []);
  assert.match(out.why ?? "", /BomForm is offline — the Data Room answered 503/);
  await assert.rejects(() => runTool(person, "pull_outlet", { card: bom.id, outlet: "costs" }), /offline/);
  offline = false;
  await assert.rejects(() => runTool(person, "pull_outlet", { card: bom.id, outlet: "nope" }), /no list “nope”.*certProjects/);
  await assert.rejects(() => runTool(person, "card_outlets", { card: "pnl_nope" }), /no app or connector card/);
  runSql("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, 'viewer', ?)", "v1", "v1@formindustries.com", "Vee", "#325bb4", Date.now());
  const before = m().links.size;
  await assert.rejects(() => runTool({ boardId: board, actor: "Vee", userId: "v1", person: true }, "pull_outlet", { card: bom.id, outlet: "costs" }), /View only|viewer|can't/i);
  await assert.rejects(() => runTool({ boardId: board, actor: "Vee", userId: "v1", person: true }, "refresh_outlets", { card: bom.id }), /View only|viewer|can't/i);
  assert.equal(m().links.size, before);
});

test("a page card whose live page isn't open offers nothing, says what to do, and starts no browser", async () => {
  const out = (await runTool(person, "card_outlets", { card: page.id })) as { card: { kind: string }; outlets: Outlet[]; why?: string };
  assert.equal(out.card.kind, "page");
  assert.deepEqual(out.outlets, []);
  assert.match(out.why ?? "", /Go live on the card first/);
  await assert.rejects(() => runTool({ boardId: board, actor: "Ada's agent", userId: ada.id }, "pull_outlet", { card: page.id, outlet: "page:x" }), /Go live/);
  assert.equal(hb.hostBrowserRunning(), false);
  reads = 0;
});

/** a stand-in for a certification page: no table, only fields, a list of programmes as cards, rules as a list, headed text */
const CERT_PAGE = `<!doctype html><title>Certification</title><nav><a href="/">Parts</a><a href="/cert">Certification</a></nav>
<h1>Certification</h1>
<dl><dt>Product</dt><dd>Airform PTHP</dd><dt>Lead</dt><dd>Kai</dd></dl>
<h2>Programmes</h2>
<div class="grid">
  <div class="cert-card"><h3>UL 60335-2-40</h3><p>Agency: UL</p><p>Stage: testing</p><p>Items: 14/20</p></div>
  <div class="cert-card"><h3>CSA C22.2</h3><p>Agency: CSA</p><p>Stage: submitted</p><p>Items: 9/9</p></div>
  <div class="cert-card"><h3>AHRI 210/240</h3><p>Agency: AHRI</p><p>Stage: planning</p><p>Items: 0/12</p></div>
</div>
<h2>Rules</h2>
<ul>
  <li>Every critical part has a datasheet before submission.</li>
  <li>Refrigerant charge is stated on the nameplate.</li>
  <li>A change to a listed part reopens its programme.</li>
</ul>
<h2>Notes</h2><p>Programmes are tracked from first test to listing.</p>`;

const found = hb.findBrowser();
type FakeReq = Parameters<typeof hb.requestHostBrowser>[0];
const cookieOf = (userId: string) => ({ headers: { cookie: `foundation_session=${auth.createSession(userId)}` }, url: "/api/host-browser", query: new URLSearchParams(), params: {} }) as unknown as FakeReq;

test("the real browser: the tables on a card's live page, for the admin who has it open; pulled, and read again", { skip: found ? false : "no Edge, Chrome or Chromium on this computer", timeout: 120_000 }, async () => {
  editBoard(board, "test", (doc) => boardMaps(doc).objects.set(page.id, { ...(boardMaps(doc).objects.get(page.id) as PanelDoc), url: `${siteUrl}/` }));
  const k = hb.requestHostBrowser(cookieOf(boss.id), hb.cardPageOf({ board, card: page.id, url: `${siteUrl}/` }));
  const ws = await new Promise<WebSocket>((done, no) => {
    const s = new WebSocket(`${base}/host/browser/${k.id}?key=${encodeURIComponent(k.key)}`);
    s.once("open", () => done(s));
    s.once("error", no);
  });
  const got: Array<Record<string, any>> = [];
  ws.on("message", (raw, binary) => !binary && got.push(JSON.parse(String(raw))));
  const until = async (ok: () => boolean, what: string, ms = 30_000) => {
    const t0 = Date.now();
    while (!ok()) {
      if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 40));
    }
  };
  const bossCtx = { boardId: board, actor: "Boss", userId: boss.id, person: true };
  try {
    await until(() => got.some((x) => x.t === "hello"), "hello");
    ws.send(JSON.stringify({ t: "size", w: 800, h: 500, dpr: 1 }));
    const tabs = () => got.filter((x) => x.t === "tabs").at(-1);
    await until(() => tabs()?.tabs.some((t: { title: string; loading: boolean }) => t.title === "Registered parts" && !t.loading), "the parts page");

    // someone who doesn't have the page open, and an agent without leave: a sentence, no rows
    const others = (await runTool(person, "card_outlets", { card: page.id })) as { outlets: Outlet[]; why?: string };
    assert.deepEqual(others.outlets, []);
    assert.match(others.why ?? "", /for the person who has it open/);
    const agent = (await runTool({ boardId: board, actor: "Boss's agent", userId: boss.id }, "card_outlets", { card: page.id })) as { outlets: Outlet[]; why?: string };
    assert.deepEqual(agent.outlets, []);
    assert.equal(agent.why, hb.NO_LEAVE);

    // the admin who has it open: the one shown table with two columns or more, named by the heading before it
    const out = (await runTool(bossCtx, "card_outlets", { card: page.id })) as { outlets: Outlet[] };
    assert.equal(out.outlets.length, 1);
    const o = out.outlets[0];
    assert.deepEqual([o.id, o.name, o.rows], ["page:part-number_name_unit-cost_inventory", "Registered parts", 3]);
    assert.deepEqual(o.columns, ["Part number", "Name", "Unit cost", "Inventory"]);
    assert.match(o.from, /Airform BOM's page “Registered parts”/);

    // pulled: the card fills no section here, so the table sits beside it; its rows are the page's
    const pulled = (await runTool(bossCtx, "pull_outlet", { card: page.id, outlet: o.id })) as { table: string; port: string };
    assert.deepEqual(rowsOf(pulled.table), [["Part number", "Name", "Unit cost", "Inventory"], ...parts]);
    assert.equal(m().flows.get(pulled.table)?.status, "ok");
    assert.equal((m().objects.get(page.id) as PanelDoc).ports.find((p) => p.id === pulled.port)?.outlet, o.id);

    // the page changes; nothing moves until someone refreshes
    parts = [...parts, ["05506-10257", "Brazed Plate Heat Exchanger", "$109.12", "0"]];
    ws.send(JSON.stringify({ t: "reload" }));
    await new Promise((r) => setTimeout(r, 1500));
    await until(() => tabs()?.tabs.some((t: { title: string; loading: boolean }) => t.title === "Registered parts" && !t.loading), "the page again");
    assert.equal(rowsOf(pulled.table).length, 4);
    const fresh = (await runTool(bossCtx, "refresh_outlets", { card: page.id })) as { refreshed: Array<{ rows: number }>; missing: string[] };
    assert.deepEqual([fresh.refreshed.map((r) => r.rows), fresh.missing], [[4], []]);
    assert.equal(rowsOf(pulled.table).length, 5);

    // with the person's leave, their agent may read it too
    ws.send(JSON.stringify({ t: "agents", allow: true }));
    await until(() => got.some((x) => x.t === "agents" && x.allow === true), "the leave");
    const withLeave = (await runTool({ boardId: board, actor: "Boss's agent", userId: boss.id }, "card_outlets", { card: page.id })) as { outlets: Outlet[] };
    assert.equal(withLeave.outlets[0]?.rows, 4);
    const notTheirs = (await runTool({ boardId: board, actor: "Ada's agent", userId: ada.id }, "card_outlets", { card: page.id })) as { outlets: Outlet[]; why?: string };
    assert.deepEqual(notTheirs.outlets, []);

    // a certification page has no table: its fields, its programmes (cards), its rules (a list) and its headed text are lists all the same
    ws.send(JSON.stringify({ t: "nav", url: `${siteUrl}/cert` }));
    await until(() => tabs()?.tabs.some((t: { title: string; loading: boolean }) => t.title === "Certification" && !t.loading), "the certification page");
    const cert = (await runTool(bossCtx, "card_outlets", { card: page.id })) as { outlets: Outlet[] };
    const byName = (n: string) => cert.outlets.find((x) => x.name === n);
    const fields = byName("Fields on “Certification”");
    assert.ok(fields, cert.outlets.map((x) => x.name).join(", "));
    assert.deepEqual(fields.columns, ["Section", "Field", "Value"]);
    assert.ok(fields.sample.some((r) => r.Field === "Product" && r.Value === "Airform PTHP"));
    const programmes = byName("Programmes");
    assert.ok(programmes);
    assert.deepEqual(programmes.columns, ["Title", "Agency", "Stage", "Items", "Text"]);
    assert.deepEqual(programmes.sample.map((r) => [r.Title, r.Agency, r.Stage]), [["UL 60335-2-40", "UL", "testing"], ["CSA C22.2", "CSA", "submitted"], ["AHRI 210/240", "AHRI", "planning"]]);
    const rules = byName("Rules");
    assert.ok(rules);
    assert.equal(rules.rows, 3);
    assert.match(rules.from, /list items under “Rules”/);
    const headed = byName("Headed text on “Certification”");
    assert.ok(headed);
    assert.ok(headed.sample.some((r) => r.Heading === "Rules" && /datasheet before submission/.test(String(r.Text))));
    // the parts page's ports stay its own; the rules go into a section of their own
    const pulledRules = (await runTool(bossCtx, "pull_outlet", { card: page.id, outlet: rules.id, section: "Certification" })) as { table: string };
    assert.deepEqual(rowsOf(pulledRules.table).slice(1).map((r) => r[0]), ["Every critical part has a datasheet before submission.", "Refrigerant charge is stated on the nameplate.", "A change to a listed part reopens its programme."]);
    const sec = [...m().sections.values()].find((x) => x.name === "Certification");
    assert.ok(sec);
    assert.equal((m().objects.get(pulledRules.table) as { sectionId?: string }).sectionId, sec.id);
  } finally {
    ws.close();
    const t0 = Date.now();
    while (hb.hostBrowserRunning() && Date.now() - t0 < 10_000) await new Promise((r) => setTimeout(r, 50));
  }
});
