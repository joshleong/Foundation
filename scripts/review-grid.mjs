// Prepare a restricted review on the shared Rust server. The caller supplies its existing
// admin session in memory. No sign-in, agent run, message, invitation or file deletion here.
import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, extname, isAbsolute, relative } from "node:path";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import { register } from "tsx/esm/api";
import { WebSocket } from "ws";
import * as Y from "yjs";
import * as sync from "y-protocols/sync";

// The protocol's TS type re-exports need transpiling. Keep the same Yjs instance as its helpers.
const unregister = register();
const { BOARD_SCHEMA, LOCAL_GRID_ID, PLAN_GRID, boardMaps, putNote, setTableCells } = await import("@foundation/protocol").finally(unregister);

const mimeTypes = new Map(Object.entries({
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  step: "model/step", stp: "model/step", igs: "model/iges", iges: "model/iges", obj: "model/obj",
  stl: "model/stl", glb: "model/gltf-binary", "3mf": "model/3mf", dxf: "application/dxf", pdf: "application/pdf",
}));
const sha = value => createHash("sha256").update(value).digest("hex");
const ensure = (ok, message) => { if (!ok) throw new Error(message); };
const text = (s, max) => typeof s === "string" && !!s.trim() && s.length <= max && !s.includes("\0");
const idOK = id => typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id);

function validate({ id, name, brief, rows, files, agents, channel }) {
  ensure(idOK(id) && !["company", "chat", "plan", "settings", "design", "today", "constructor", "prototype", PLAN_GRID.id, LOCAL_GRID_ID].includes(id.toLowerCase()), "Use a new, non-reserved Grid ID.");
  ensure(text(name, 80) && name === name.trim() && text(brief, 32_000), "Give the review a name and a brief.");
  ensure(typeof channel === "string" && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(channel) && !channel.endsWith("-") && channel !== "general", "Use a dedicated channel slug.");
  ensure(Array.isArray(rows) && rows.length >= 2 && rows.length <= 501 && Array.isArray(rows[0]) &&
    rows[0].length > 0 && rows[0].length <= 26 && rows[0].every(s => text(s, 200)) &&
    rows.every(row => Array.isArray(row) && row.length === rows[0].length && row.every(s => typeof s === "string" && s.length <= 4000)) &&
    Buffer.byteLength(JSON.stringify(rows)) <= 512_000, "Use a rectangular table with column headings.");
  ensure(Array.isArray(files) && files.length <= 32, "Supply up to 32 local references.");
  ensure(Array.isArray(agents) && agents.length > 0 && agents.length <= 6, "Choose one to six Council seats.");
  const aliases = new Set(["sage", "piper"]); // The live notes helpers own these names.
  for (const { name: alias, role, agent } of agents) {
    ensure(text(alias, 40) && /^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u.test(alias) && alias === alias.trim() &&
      !alias.includes("  ") && !aliases.has(alias.toLowerCase()), "Each seat needs a distinct alias. The meeting helpers already use Sage and Piper.");
    ensure(["lead", "reviewer", "challenger", "builder"].includes(role) && text(agent, 64), "Unknown Council role or provider.");
    aliases.add(alias.toLowerCase());
  }
}

// Read only explicitly selected local files. Never send or record a source path in a Grid.
async function reference(path) {
  ensure(typeof path === "string" && isAbsolute(path) && !/^[\\/]{2}/.test(path) && !path.slice(2).includes(":"), "Use absolute local reference paths.");
  const name = basename(path);
  const mime = mimeTypes.get(extname(name).slice(1).toLowerCase());
  ensure(mime && name.length <= 240 && !/[\x00-\x1f\x7f]/.test(name), "Expected an image, model or PDF.");
  const info = await lstat(path);
  ensure(info.isFile() && info.size && info.size <= 4 * 1024 * 1024 && relative(await realpath(path), path) === "",
    "References must be regular local files of at most 4 MiB. Links are not supported.");
  const bytes = await readFile(path);
  ensure(bytes.length === info.size, "A reference changed while it was being read.");
  return { name, mime, bytes, hash: sha(bytes) };
}

function client(base, session) {
  ensure(typeof base === "string" && /^(?:https:\/\/foundation-chatserver\.vercel\.app|http:\/\/(?:127\.0\.0\.1|localhost):[0-9]{1,5})\/?$/.test(base),
    "Use the Foundation shared server or a loopback test server.");
  ensure(typeof session === "string" && /^[\x21-\x7e]+$/.test(session), "An in-memory session is required.");
  const { origin } = new URL(base);
  const headers = { authorization: "Bearer " + session };
  const api = async (path, body, mime) => {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(30_000),
      headers: body ? { ...headers, "content-type": mime ?? "application/json" } : headers,
      body: mime ? body : body && JSON.stringify(body),
    });
    ensure(response.ok, `Review setup failed at ${path.split("?")[0]} (HTTP ${response.status}).`);
    return response.json();
  };
  // A sync step 1 after the update is an ordering barrier. The server handles messages
  // serially and sends step 2 after storing the preceding write. Verify by export below.
  const publish = (board, epoch, doc, update) => new Promise((resolve, reject) => {
    const socket = new WebSocket(origin.replace(/^http/, "ws") + `/sync/${board}?epoch=${encodeURIComponent(epoch)}`, {
      headers, followRedirects: false, handshakeTimeout: 15_000, maxPayload: 16 * 1024 * 1024,
    });
    const timer = setTimeout(() => socket.terminate(), 30_000);
    socket.on("error", () => reject(new Error("Grid synchronization failed.")));
    socket.on("close", () => {
      clearTimeout(timer);
      reject(new Error("Grid closed before confirming the review. Retry with the same manifest."));
    });
    socket.once("open", () => {
      for (const write of [e => sync.writeUpdate(e, update), e => sync.writeSyncStep1(e, doc)]) {
        const frame = encoding.createEncoder();
        encoding.writeVarUint(frame, 0);
        write(frame);
        socket.send(encoding.toUint8Array(frame));
      }
    });
    socket.on("message", data => {
      try {
        const frame = decoding.createDecoder(data);
        if (decoding.readVarUint(frame) === 0 && decoding.readVarUint(frame) === sync.messageYjsSyncStep2) {
          resolve();
          socket.close();
        }
      } catch {
        socket.terminate();
      }
    });
  });
  return { api, publish };
}

function checkChannel(c, spec, owner, purpose, expected) {
  ensure(c && c.name === spec.channel && c.kind === "private" && !c.archivedAt && c.createdBy === owner &&
    c.memberCount === 1 && c.members?.length === 1 && c.members[0].id === owner && c.me && c.purpose === purpose &&
    idOK(c.id) && (!expected || c.id === expected), "Channel is not the original private, requester-only review channel.");
  return c.id;
}

function shell(place, key, spec) {
  const doc = new Y.Doc();
  const { meta, sections, grid } = boardMaps(doc);
  meta.set("schema", BOARD_SCHEMA);
  meta.set("reviewTemplate", key);
  const columns = [10, 12, 12];
  const height = Math.max(1360, 600 + spec.rows.length * 64, 200 + Math.ceil(spec.files.length / 2) * 480);
  grid.set("tracks", { cols: [1040, 1220, 1220], rows: [height] });
  ["Brief and checks", "Design review", "Models and references"].forEach((name, c) => {
    const id = place[c];
    sections.set(id, { id, name, c0: c, c1: c, r0: 0, r1: 0, layout: { columns: columns[c] } });
  });
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
}

function fill(doc, spec, ids, [brief, room, references], channel, files) {
  const { objects, meta } = boardMaps(doc);
  let bornAt = Date.now();
  const card = (id, sectionId, name, c, r) => ({
    id, sectionId, name, bornAt: bornAt++, cell: { c, r }, x: 0, y: 0, float: false,
  });
  const panel = (id, section, name, c, r, panel, w, h, extra = {}) => objects.set(id,
    { ...card(id, section, name, c, r), kind: "panel", panel, w, h, ports: [], ...extra });
  panel(ids("pnl", "room"), room, spec.name, 0, 0, "huddle", 1100, 608);
  panel(ids("pnl", "transcript"), room, "Live transcript", 0, 7, "huddle", 540, 448, { transcriptOf: ids("pnl", "room") });
  panel(ids("pnl", "chat"), room, "Private conversation", 6, 7, "chat", 540, 448, { channel });
  putNote(doc, { ...card(ids("note", "brief"), brief, "Review brief", 0, 0), kind: "note", w: 904, h: 352, text: spec.brief });
  const table = ids("tbl", "checks");
  const cols = spec.rows[0].length;
  const weights = spec.rows[0].map((_, c) => Math.min(60, Math.max(14, ...spec.rows.map(row => row[c].length))));
  const total = weights.reduce((a, b) => a + b, 0);
  const colWidths = weights.map(w => 112 + Math.floor(Math.max(0, 864 - 112 * cols) * w / total));
  const rowHeights = spec.rows.map((row, r) => r ? Math.min(144, 20 + 18 * Math.max(2,
    ...row.map((v, c) => Math.ceil(v.length * 8 / colWidths[c])))) : 40);
  objects.set(table, { ...card(table, brief, "Review checklist", 0, 4), kind: "table", headerRow: true,
    rows: spec.rows.length, cols, colWidths, rowHeights });
  const cells = {};
  spec.rows.forEach((row, r) => row.forEach((value, c) => { cells[c + "," + r] = value; }));
  setTableCells(doc, table, cells);
  files.forEach((f, i) => {
    const c = (i % 2) * 6, r = Math.floor(i / 2) * 5;
    if (f.mime.startsWith("image/")) {
      const id = ids("med", i);
      objects.set(id, { ...card(id, references, f.name, c, r), kind: "media", media: "image",
        src: f.url, fit: "contain", muted: true, autoplay: false, w: 540, h: 448 });
    } else {
      panel(ids("pnl", i), references, f.name, c, r, "file", 540, 448, { fileId: f.id, mime: f.mime });
    }
  });
  meta.set("reviewReady", { channel, fileIds: files.map(f => f.id) });
}

/**
 * Build or resume a review. The id is the idempotency key. Repeating an unchanged
 * manifest returns the same IDs without rewriting the live Grid or replacing edits.
 * Rust grants all server admins access to restricted Grids. Only the requester is
 * listed explicitly, and only that person is admitted to the private channel.
 */
export async function prepareReviewGrid({ base, session, spec }) {
  const { api, publish } = client(base, session);
  spec = structuredClone(spec);
  validate(spec);
  const { id: board, name, brief, rows } = spec;
  const { user } = await api("/api/me");
  ensure(user.role === "admin" && user.id && user.email, "Only a shared server administrator can create a restricted review.");
  const caps = await api("/api/capabilities");
  ensure(caps.grids === "sync" && caps.gridHuddles === "live" && caps.gridCouncil === "roster" && caps.chat, "This server cannot host a shared review.");
  const catalog = await api("/api/agents/available");
  const seats = spec.agents.map(({ name, role, agent }) => ({ name, role, agent }));
  ensure(seats.every(a => catalog.agents.some(c => c.key === a.agent)), "A Council provider is unavailable on this server.");
  const sources = [];
  for (const path of spec.files) sources.push(await reference(path));
  const key = sha(JSON.stringify({ board, name, brief, rows, seats, owner: user.id, channel: spec.channel,
    sources: sources.map(({ name, hash }) => [name, hash]) }));
  const id = (kind, what) => kind + "_" + sha(`${key}:${kind}:${what}`).slice(0, 16);
  const places = [0, 1, 2].map(i => id("sec", i));
  const section = places[1], portal = id("pnl", "room");
  const purpose = `Design review for ${name} · Grid ${board}`;
  const path = "/api/boards/" + board;
  const request = "review-grid:v1:" + board;

  // ChatForm currently deduplicates private channels by slug, not by request ID.
  // Never reuse a similarly named conversation or invite another user implicitly.
  const { channels } = await api("/api/chat");
  const prior = channels.find(c => c.name === spec.channel);
  if (prior) checkChannel(prior, spec, user.id, purpose);
  const imported = await api("/api/boards/import", {
    id: board, name, kind: "grid", restricted: true, members: [user.email],
    update: shell(places, key, spec), request_id: request,
  });
  ensure(imported.id === board && (imported.existing || imported.restricted === true), "Grid import failed its access check.");
  ensure(!prior || imported.existing, "Choose an unused channel for a new review.");
  const restricted = async () => {
    const acl = await api(path + "/members");
    ensure(acl.restricted === true && acl.members?.length === 1 && acl.members[0] === user.email.toLowerCase(),
      "Review Grid must be restricted to the requesting member.");
  };
  const current = async () => {
    const exported = await api(path + "/export");
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Buffer.from(exported.update, "base64"));
    const { meta, sections } = boardMaps(doc);
    ensure(exported.id === board && exported.epoch && exported.epoch === meta.get("epoch") &&
      meta.get("reviewTemplate") === key && places.every(p => sections.get(p)?.id === p && !sections.get(p).archived),
      "The Grid or review manifest has changed. Use a new ID to start a separate review.");
    return doc;
  };
  await restricted();
  let doc = await current();
  const ready = boardMaps(doc).meta.get("reviewReady");
  ensure(!ready || (idOK(ready.channel) && prior?.id === ready.channel), "The original private channel is unavailable.");
  ensure(ready || !boardMaps(doc).objects.size, "The unfinished review already contains work. Nothing was overwritten.");
  const channel = checkChannel(prior ?? (await api("/api/chat/channels", {
    name: spec.channel, kind: "private", members: [], purpose, request_id: request + ":chat",
  })).channel, spec, user.id, purpose, ready?.channel);

  if (!ready) {
    const files = [];
    for (const f of sources) {
      await restricted();
      const query = new URLSearchParams({ board, name: f.name, request_id: request + ":file:" + files.length });
      const { file } = await api("/api/files?" + query, f.bytes, f.mime);
      ensure(idOK(file?.id) && file.board_id === board && file.uploaded_by === user.id && file.sha256 === f.hash &&
        file.mime === f.mime && file.size === f.bytes.length && file.url === "/files/" + file.id, "Unexpected upload receipt.");
      files.push(file);
    }
    for (const [i, { name: alias, role, agent }] of seats.entries()) {
      await api(path + "/agents", { place: section, agent, alias, role, request_id: request + ":seat:" + i });
    }
    await restricted();
    doc = await current();
    const { meta, objects } = boardMaps(doc);
    if (!meta.get("reviewReady")) {
      ensure(!objects.size, "The Grid changed while the review was being prepared.");
      const vector = Y.encodeStateVector(doc);
      doc.transact(() => fill(doc, spec, id, places, channel, files));
      await publish(board, meta.get("epoch"), doc, Y.encodeStateAsUpdate(doc, vector));
      doc = await current();
    }
  }

  await restricted();
  checkChannel((await api("/api/chat/channels/" + channel)).channel, spec, user.id, purpose, channel);
  const maps = boardMaps(doc);
  const receipt = maps.meta.get("reviewReady");
  const room = maps.objects.get(portal);
  ensure(receipt?.channel === channel && room?.panel === "huddle" && room.sectionId === section &&
    !room.transcriptOf && !room.home && !room.meeting?.private && maps.objects.get(id("pnl", "chat"))?.channel === channel,
    "The review room or its private channel link is missing.");
  const fileIds = receipt.fileIds;
  ensure(Array.isArray(fileIds) && fileIds.length === sources.length && fileIds.every((fid, i) =>
    idOK(fid) && (sources[i].mime.startsWith("image/") ? maps.objects.get(id("med", i))?.src === "/files/" + fid
      : maps.objects.get(id("pnl", i))?.fileId === fid)), "Review references have changed.");
  const agents = seats.map(({ name, role, agent }) => {
    const seat = maps.agents.get(section)?.find(a => a.alias === name);
    ensure(idOK(seat?.id) && seat.by === user.id && seat.role === role && seat.key === agent, "The Council roster has changed.");
    return { name, seatId: seat.id, place: section, role };
  });
  return { board, portal, section, agents, channel, fileIds };
}
