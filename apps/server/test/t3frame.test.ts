/**
 * The door Foundation frames T3 through (t3frame.ts), against a stand-in T3 that refuses every frame as T3 0.1 does:
 *  - it listens on loopback only, and answers only a request that names it (no DNS rebinding);
 *  - X-Frame-Options goes and frame-ancestors names Foundation's pages instead of none; T3's other directives stay;
 *  - pages get the look's line; everything else passes as T3 sent it; T3 sees its own Host and a same-origin Origin;
 *  - a socket opens only for a page on the door's own origin, and then carries T3's bytes both ways.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import { connect } from "node:net";
import { framedHeaders, openT3Door, ownHost, type T3Door } from "../src/t3frame.ts";
import { T3_LOOK_MARK } from "../src/t3look.ts";

let t3: Server;
let door: T3Door;
let seen: IncomingHttpHeaders = {};
const held: Array<{ destroy(): void }> = [];
const ANCESTORS = ["http://localhost:1430", "http://localhost:31440"];

before(async () => {
  t3 = createServer((req, res) => {
    seen = req.headers;
    const refuse = { "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; frame-ancestors 'none'; img-src 'self' data:" };
    if (req.url === "/data.json") return void res.writeHead(200, { ...refuse, "content-type": "application/json" }).end('{"ok":true}');
    res.writeHead(200, { ...refuse, "content-type": "text/html; charset=utf-8", etag: '"abc"' }).end("<!doctype html><html><head><title>T3</title></head><body></body></html>");
  });
  // its socket: answers the handshake, then echoes
  t3.on("upgrade", (req, socket) => {
    seen = req.headers;
    held.push(socket);
    socket.write("HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n");
    socket.on("data", (b) => socket.write(b));
  });
  await new Promise<void>((r) => t3.listen(0, "127.0.0.1", r));
  door = await openT3Door(`http://127.0.0.1:${(t3.address() as { port: number }).port}`, () => ANCESTORS);
});
after(() => {
  door.close();
  t3.close();
  t3.closeAllConnections();
  for (const s of held) s.destroy();
});

const port = () => Number(new URL(door.base).port);
function get(path: string, host = `127.0.0.1:${port()}`, headers: Record<string, string> = {}): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((done, fail) => {
    const r = request({ host: "127.0.0.1", port: port(), path, headers: { host, ...headers } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    r.on("error", fail);
    r.end();
  });
}

test("the door is on loopback and answers only to its own name", async () => {
  assert.match(door.base, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal((await get("/", `evil.example:${port()}`)).status, 421);
  assert.equal((await get("/", "127.0.0.1:1")).status, 421);
  assert.equal((await get("/", `localhost:${port()}`)).status, 200);
  assert.equal(ownHost(`LOCALHOST:${port()}`, port()), true);
});

test("Foundation's pages may frame it; no one else; T3's other directives stay", async () => {
  const r = await get("/");
  assert.equal(r.headers["x-frame-options"], undefined);
  const csp = String(r.headers["content-security-policy"]);
  assert.match(csp, /frame-ancestors http:\/\/localhost:1430 http:\/\/localhost:31440$/);
  assert.doesNotMatch(csp, /'none'/);
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /img-src 'self' data:/);
  // nothing to name: none
  assert.equal(framedHeaders({ "x-frame-options": "DENY" }, [])["content-security-policy"], "frame-ancestors 'none'");
});

test("pages get the look's line; the rest passes as T3 sent it; T3 sees its own Host and Origin", async () => {
  const r = await get("/thread/1", undefined, { origin: `http://localhost:${port()}`, "accept-encoding": "gzip" });
  assert.ok(r.body.includes(T3_LOOK_MARK));
  assert.equal(r.headers.etag, undefined);
  assert.equal(Number(r.headers["content-length"]), Buffer.byteLength(r.body));
  assert.equal(seen.host, new URL(`http://127.0.0.1:${(t3.address() as { port: number }).port}`).host);
  assert.equal(seen.origin, `http://127.0.0.1:${(t3.address() as { port: number }).port}`);
  assert.equal(seen["accept-encoding"], "identity");
  const j = await get("/data.json", undefined, { origin: "http://evil.example" });
  assert.equal(j.body, '{"ok":true}');
  // another page's Origin is passed as it is, for T3 to judge
  assert.equal(seen.origin, "http://evil.example");
  assert.equal((await get("/foundation/t3-look.js")).headers["content-type"], "text/javascript; charset=utf-8");
});

function upgrade(origin: string | null): Promise<string> {
  return new Promise((done) => {
    const s = connect(port(), "127.0.0.1", () => {
      s.write(`GET /ws HTTP/1.1\r\nhost: 127.0.0.1:${port()}\r\nupgrade: websocket\r\nconnection: Upgrade\r\n${origin ? `origin: ${origin}\r\n` : ""}\r\n`);
    });
    let got = "";
    s.on("data", (b) => {
      got += b;
      if (got.includes("101") && !got.includes("ping")) s.write("ping");
      if (got.includes("ping") || got.includes("403")) (s.destroy(), done(got));
    });
    s.on("close", () => done(got));
  });
}

test("a socket opens only for a page on the door's own origin, and carries T3's bytes both ways", async () => {
  assert.match(await upgrade("http://evil.example"), /^HTTP\/1\.1 403/);
  const ok = await upgrade(`http://localhost:${port()}`);
  assert.match(ok, /101 Switching Protocols/);
  assert.match(ok, /ping/);
  assert.equal(seen.origin, `http://127.0.0.1:${(t3.address() as { port: number }).port}`);
});
