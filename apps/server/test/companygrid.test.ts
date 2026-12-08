/**
 * The Form Industries grid, remade (2026-12-08; companygrid.ts, the `remake_company_grid` tool).
 *
 *  - only the Form Industries grid is remade, only by an admin's own press, and only with confirm: true: an
 *    agent's call, a member's call and a call on another grid are refused, and nothing changes;
 *  - the grid as it stood is kept whole as a new grid first (its sections, cards, cells and note words), and the
 *    grids that were inside it go with the copy;
 *  - what is laid: PartForm as its own page wired out to a parts table and to BomForm, design flowing in from
 *    Vision, the Data Room fed, and a section kept for FactoryForm's twin;
 *  - the same request_id answers with the first call's result and makes no second copy.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-cgrid-"));
process.env.FOUNDATION_STARTER_DIR = "";
process.env.FOUNDATION_ADMIN_EMAILS = "ada@formindustries.com";

after(async () => {
  const { closeBoards } = await import("../src/boards.ts");
  closeBoards();
});

test("the Form Industries grid is remade by an admin's own confirmed press, and the grid as it was is kept", async () => {
  const { createBoardRow, getBoard, listBoards, editBoard, setBoardParent } = await import("../src/boards.ts");
  const { upsertUser } = await import("../src/auth.ts");
  const { runTool } = await import("../src/tools.ts");
  const { seedCompanyBoard } = await import("../src/seed.ts");
  const { boardMaps, appendSection, TABLE_PORT } = await import("@foundation/protocol");
  const { TWIN_SECTION } = await import("../src/factorytwin.ts");

  seedCompanyBoard();
  const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
  const kai = upsertUser("kai@formindustries.com", "Kai");
  assert.equal(ada.role, "admin");
  assert.equal(kai.role, "member");

  // something of a person's own on the old grid, and a grid inside it
  editBoard("company", "test", (doc) => {
    const sec = appendSection(doc, "Ada's corner");
    const m = boardMaps(doc);
    m.objects.set("tbl_mine", { id: "tbl_mine", kind: "table", sectionId: sec.id, name: "Mine", x: 0, y: 0, float: false, bornAt: 1, cols: 2, rows: 2 } as never);
    m.cells.set("tbl_mine:0:0", "kept" as never);
  });
  const child = createBoardRow("Inside it");
  assert.deepEqual(setBoardParent(child, "company"), { ok: true });
  const before = boardMaps(getBoard("company").doc);
  const was = { sections: before.sections.size, objects: before.objects.size, links: before.links.size };
  const boards = () => listBoards().length;
  const n0 = boards();

  const admin = { boardId: "company", actor: "Ada Lovelace", userId: ada.id, person: true };
  const same = () => {
    const m = boardMaps(getBoard("company").doc);
    assert.deepEqual({ sections: m.sections.size, objects: m.objects.size, links: m.links.size }, was);
    assert.equal(boards(), n0);
  };

  // refused: an agent (even as the admin), a member, another grid, and no confirm
  await assert.rejects(runTool({ ...admin, person: false }, "remake_company_grid", { confirm: true }), /person's own press/);
  await assert.rejects(runTool({ ...admin, userId: kai.id, actor: "Kai" }, "remake_company_grid", { confirm: true }), /Only an admin/);
  await assert.rejects(runTool({ ...admin, boardId: child }, "remake_company_grid", { confirm: true }), /Only the Form Industries grid/);
  assert.match(String(await runTool(admin, "remake_company_grid", { confirm: false })), /not remade/);
  same();

  const out = (await runTool(admin, "remake_company_grid", { confirm: true, request_id: "r1" })) as { kept: { id: string; name: string }; sections: number; cards: number; wires: number };

  // the grid as it was: a new grid, whole, with the grid that was inside it
  assert.match(out.kept.name, /^Form Industries, before \d{4}-\d{2}-\d{2}$/);
  assert.equal(boards(), n0 + 1);
  const kept = boardMaps(getBoard(out.kept.id).doc);
  assert.deepEqual({ sections: kept.sections.size, objects: kept.objects.size, links: kept.links.size }, was);
  assert.ok(kept.objects.has("tbl_mine"));
  assert.equal(kept.cells.get("tbl_mine:0:0"), "kept");
  assert.equal(listBoards().find((b) => b.id === child)?.parent, out.kept.id);

  // the grid as it is now
  const m = boardMaps(getBoard("company").doc);
  assert.equal(m.objects.has("tbl_mine"), false);
  assert.equal(m.cells.size, 0);
  const names = [...m.sections.values()].map((s) => s.name);
  for (const want of ["PartForm", "Parts and BOM", TWIN_SECTION, "Design and programmes"]) assert.ok(names.includes(want), `a section ${want}`);
  const objs = [...m.objects.values()] as unknown as Array<Record<string, unknown> & { id: string; ports?: Array<{ id: string; name: string }> }>;
  const partform = objs.find((o) => o.kind === "panel" && o.panel !== "connector" && /partform/i.test(String(o.name)))!;
  assert.ok(partform, "PartForm is its own page, not a connector card");
  assert.match(String(partform.url), /^https?:\/\//);
  const parts = objs.find((o) => o.kind === "table" && o.name === "Registered parts")!;
  const by = (c: string) => objs.find((o) => o.connector === c)!;
  const links = [...m.links.values()];
  const wired = (from: { id: string }, to: { id: string }) => links.some((l) => l.from.panel === from.id && l.to.panel === to.id);
  assert.ok(links.some((l) => l.from.panel === partform.id && l.to.panel === parts.id && l.to.port === TABLE_PORT), "PartForm's parts list fills the table");
  assert.ok(wired(partform, by("bomform")));
  assert.ok(wired(by("vision"), partform));
  assert.ok(wired(by("creation"), by("vision")));
  assert.ok(wired(by("bomform"), by("dataroom")));
  // every wire ends on cards and ports that are there
  for (const l of links) {
    const a = m.objects.get(l.from.panel) as unknown as { ports?: Array<{ id: string }> };
    const b = m.objects.get(l.to.panel) as unknown as { kind: string; ports?: Array<{ id: string }> };
    assert.ok(a && b, "both ends stand");
    assert.ok(a.ports?.some((p) => p.id === l.from.port), "the wire leaves a real port");
    assert.ok(b.kind === "table" ? l.to.port === TABLE_PORT : b.ports?.some((p) => p.id === l.to.port), "the wire lands on a real port");
  }
  assert.deepEqual({ sections: out.sections, cards: out.cards, wires: out.wires }, { sections: m.sections.size, cards: m.objects.size, wires: m.links.size });

  // the same request again: the first answer, and no second copy
  const again = await runTool(admin, "remake_company_grid", { confirm: true, request_id: "r1" });
  assert.deepEqual(again, out);
  assert.equal(boards(), n0 + 1);
});
