/**
 * An archived section is off its grid (protocol SectionDoc.archived, 2026-12-09): the server's tools find sections
 * through findSection, so none of them writes into an archived one, or finds it by name and adds to it unseen
 * (add_section makes a new section instead). Its cards stay in the document.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { appendSection, boardMaps, findSection } from "@foundation/protocol";

test("findSection skips an archived section, by id and by name; add_section's lookup then makes a new one", () => {
  const doc = new Y.Doc();
  const m = boardMaps(doc);
  m.sections.set("sec_a", { id: "sec_a", name: "Design", c0: 0, r0: 0, c1: 0, r1: 0, archived: true, archivedAt: 1 });
  m.sections.set("sec_b", { id: "sec_b", name: "Plans", c0: 0, r0: 0, c1: 0, r1: 0 });
  assert.equal(findSection(doc, "sec_a"), undefined);
  assert.equal(findSection(doc, "Design"), undefined);
  assert.equal(findSection(doc, "plans")?.id, "sec_b");
  // what add_section does (tools.ts): find, else append
  const sec = findSection(doc, "Design") ?? appendSection(doc, "Design");
  assert.notEqual(sec.id, "sec_a");
  assert.equal(m.sections.get("sec_a")?.archived, true, "the archived one is left as it was");
});
