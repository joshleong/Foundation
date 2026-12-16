// Disposable Rust server only. Enable dev login, allow @normal.dev, grant reviewer@normal.dev
// admin and run CHATFORM_PORT=<port> node apps/chatserver/tests/review-grid.mjs.
// Exercises real import, ACLs, uploads, private channels, Council and Yjs, with synthetic files.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import { prepareReviewGrid } from "../../../scripts/review-grid.mjs";

const base = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555);
async function call(path, session, body, expected = 200) {
  const response = await fetch(base + path, {
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: { ...(session && { authorization: "Bearer " + session }), ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, expected, path + " returned " + response.status);
  if (path.startsWith("/files/") && response.ok) return response;
  return response.json();
}

const config = await call("/auth/config");
assert.ok(config.devLogin && !config.hosted && config.server === "chatform-rust", "Use a disposable loopback server.");
const tag = randomUUID().slice(0, 10);
const signIn = (name, email) => call("/auth/dev", null, { name, email, bearer: true });
const owner = await signIn("Reviewer", "reviewer@normal.dev");
const other = await signIn("Observer", "observer-" + tag + "@normal.dev");
assert.equal(owner.user.role, "admin");
assert.notEqual(other.user.role, "admin");
const { session } = owner;

const dir = await realpath(await mkdtemp(join(tmpdir(), "review-grid-")));
const picture = join(dir, "fixture image.png");
const part = join(dir, "fixture.stl");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const model = Buffer.from("solid fixture\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid fixture\n");
await writeFile(picture, png);
await writeFile(part, model);
const spec = {
  id: "review-" + tag, name: "Sample review", channel: "lab-" + tag,
  brief: "## Fixture check\n\nCompare the plate against its drawing.",
  rows: [["Check", "Evidence", "Owner"], ["Orientation", "Compare the model and drawing", "Kai"], ["Labels", "Confirm the revision", "Ada"]],
  files: [part, picture],
  agents: [{ name: "Kai", role: "builder", agent: "claude" }, { name: "Ada", role: "reviewer", agent: "api:openai" }],
};
const prepare = (patch = {}) => prepareReviewGrid({ base, session, spec: { ...spec, ...patch } });
for (const id of ["company", "chat", "foundation-plan-grid", "this-computer", "bad?id"]) {
  await assert.rejects(prepare({ id }), /non-reserved/);
}
await assert.rejects(prepareReviewGrid({ base: base + "/another", session, spec }), /loopback/);
await assert.rejects(prepare({ agents: [{ ...spec.agents[0], name: "Sage" }] }), /helpers/);
await assert.rejects(prepare({ files: ["relative.png"] }), /absolute/);
await assert.rejects(prepare({ files: [join(dir, "test.js")] }), /image, model/);
await assert.rejects(prepareReviewGrid({ base, session: other.session, spec }), /administrator/);
const existing = await call("/api/boards", session, { name: "Other work", request_id: "other-" + tag });
await assert.rejects(prepare({ id: existing.id }), /HTTP 409/);
const taken = "taken-" + tag;
await call("/api/chat/channels", session, { kind: "private", name: taken, request_id: taken });
await assert.rejects(prepare({ channel: taken }), /original private/);
assert.ok(!(await call("/api/boards", session)).boards.some(b => b.id === spec.id));

// Disconnect after one Council seat, with real files already on the server. Retrying
// must recover the original channel, uploads and seats without duplicating them.
const network = globalThis.fetch;
let assigned = 0;
try {
  globalThis.fetch = (url, options) => {
    if (url.endsWith("/agents") && options?.method === "POST" && ++assigned === 2) throw new Error("fixture interruption");
    return network(url, options);
  };
  await assert.rejects(prepare(), /fixture interruption/);
} finally {
  globalThis.fetch = network;
}
const result = await prepare();
const { board, section, portal, agents, channel, fileIds } = result;
assert.equal(board, spec.id);
const path = "/api/boards/" + board;
const read = async () => {
  const { update } = await call(path + "/export", session);
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(update, "base64"));
  return doc;
};
const doc = await read();
assert.equal(doc.getMap("sections").size, 3);
assert.equal(doc.getMap("sections").get(section).c0, 1);
const objects = [...doc.getMap("objects").values()];
assert.equal(objects.length, 7);
assert.equal(objects.find(o => o.id === portal).panel, "huddle");
assert.equal(objects.find(o => o.transcriptOf === portal).sectionId, section);
assert.equal(objects.find(o => o.panel === "chat").channel, channel);
assert.equal(doc.getMap("noteText").get(objects.find(o => o.kind === "note").id).toString(), spec.brief);
const cells = doc.getMap("cells").get(objects.find(o => o.kind === "table").id);
assert.ok(cells instanceof Y.Map);
assert.equal(cells.get("2,1"), "Kai");
assert.equal(objects.find(o => o.panel === "file").fileId, fileIds[0]);
assert.equal(objects.find(o => o.kind === "media").src, "/files/" + fileIds[1]);
for (const [i, bytes] of [model, png].entries()) {
  const response = await call("/files/" + fileIds[i], session);
  assert.equal(response.headers.get("content-type"), i ? "image/png" : "model/stl");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  await call("/files/" + fileIds[i], other.session, null, 404);
}
const roster = doc.getMap("agents").get(section);
assert.equal(roster.length, spec.agents.length);
assert.deepEqual(agents, roster.map(s => ({ name: s.alias, role: s.role, place: section, seatId: s.id })));
assert.ok(roster.every((s, i) => s.by === owner.user.id && s.key === spec.agents[i].agent));
assert.deepEqual(await call(path + "/members", session), { restricted: true, members: [owner.user.email] });
const room = (await call("/api/chat/channels/" + channel, session)).channel;
assert.equal(room.kind, "private");
assert.equal(room.lastSeq, 0);
assert.deepEqual(room.members.map(p => p.id), [owner.user.id]);
await call("/api/chat/channels/" + channel, other.session, null, 404);
await call(path + "/export", other.session, null, 404);
await call("/api/huddles/" + portal + "?board=" + board, session);
await assert.rejects(prepare({ brief: "Changed brief" }), /manifest has changed/);
assert.deepEqual(await prepare(), result);
assert.deepEqual(Y.encodeStateVector(await read()), Y.encodeStateVector(doc), "rerun did not edit the Grid");
// A fixture whose ACL changed is never silently narrowed or used to continue a review.
await call(path + "/members", session, { request_id: "acl-" + tag, add: ["extra-" + tag + "@normal.dev"] });
await assert.rejects(prepare(), /restricted to the requesting member/);
console.log("Review Grid passed: private access, linked cards and files, Council, recovery, rerun, collisions and ACL drift.");
