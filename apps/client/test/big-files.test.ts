/** Files bigger than one request (src/lib/bigFiles.ts), against a stand-in for the team's server's parts routes. */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { filePartsOf, readWhole, uploadInParts } from "../src/lib/bigFiles";

const PART = 10;

/** the parts routes, in memory: `trip` answers in their place (0: the connection drops) */
function server(trip: (method: string, path: string) => number | undefined = () => undefined) {
  const uploads = new Map<string, { id: string; size: number; parts: Map<number, Blob> }>();
  const log: string[] = [];
  const answer = async (method: string, path: string, body: Blob | string | null): Promise<[number, unknown]> => {
    const [, , , , id, n] = path.split("/");
    if (!id) {
      const b = JSON.parse(body as string) as { request_id: string; size: number };
      const up = uploads.get(b.request_id) ?? { id: `u${uploads.size}`, size: b.size, parts: new Map() };
      uploads.set(b.request_id, up);
      return [200, { upload: { id: up.id, part: PART, have: [...up.parts.keys()] } }];
    }
    const up = [...uploads.values()].find((u) => u.id === id)!;
    if (n !== "finish") {
      up.parts.set(Number(n), body as Blob);
      return [200, { ok: true }];
    }
    const whole = await new Blob([...up.parts].sort((a, b) => a[0] - b[0]).map((p) => p[1])).text();
    return whole.length === up.size ? [200, { file: { id, whole } }] : [409, { error: "short" }];
  };
  class Xhr {
    upload: { onprogress?: (e: { loaded: number }) => void } = {};
    status = 0;
    responseText = "";
    withCredentials = false;
    onload?: () => void;
    onerror?: () => void;
    onabort?: () => void;
    private at: [string, string] = ["", ""];
    private over = false;
    open(m: string, u: string) {
      this.at = [m, u];
    }
    setRequestHeader() {}
    abort() {
      if (!this.over) this.onabort?.();
      this.over = true;
    }
    send(body: Blob | string | null) {
      setTimeout(async () => {
        if (this.over) return;
        log.push(this.at.join(" "));
        const tripped = trip(...this.at);
        const [status, said] = tripped === undefined ? await answer(...this.at, body) : [tripped, { error: `tripped ${tripped}` }];
        if (this.over) return;
        this.over = true;
        if (!status) return this.onerror?.();
        if (body instanceof Blob) this.upload.onprogress?.({ loaded: body.size });
        this.status = status;
        this.responseText = JSON.stringify(said);
        this.onload?.();
      });
    }
  }
  (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = Xhr;
  return log;
}
afterEach(() => delete (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest);

const words = "abcdefghijklmnopqrstuvwxyz0123456789"; // 36 bytes: four parts
const film = () => new File([words], "film.mp4", { type: "video/mp4" });
const send = (file: File, more: { onProgress?: (f: number) => void; stop?: AbortSignal } = {}) =>
  uploadInParts<{ id: string; whole: string }>(file, {
    board: "company", type: file.type, wait: () => Promise.resolve(), ...more,
    to: { url: (p) => p, headers: {}, cookie: false, failed: (status, body) => new Error(`${status} ${body?.error ?? ""}`) },
  });

test("a file goes up in parts, in order, and says how far it has got", async () => {
  const log = server();
  const seen: number[] = [];
  assert.equal((await send(film(), { onProgress: (f) => seen.push(f) })).whole, words);
  assert.equal(log.filter((l) => l.startsWith("PUT")).length, 4);
  assert.ok(seen.every((f, i) => f >= (seen[i - 1] ?? 0) && f <= 1), String(seen));
  assert.equal(seen.at(-1), 1);
});

test("a dropped part is sent again; a file that failed is resumed, not restarted", async () => {
  let drops = 1;
  let down = false;
  const log = server((m, p) => (p.endsWith("/1") && drops-- > 0 ? 0 : down && p.endsWith("/3") ? 503 : undefined));
  assert.equal((await send(film())).whole, words, "one drop is nothing the person sees");

  down = true;
  const file = film();
  await assert.rejects(send(file), /503/);
  down = false;
  log.length = 0;
  assert.equal((await send(file)).whole, words);
  assert.deepEqual(log.filter((l) => l.startsWith("PUT")), ["PUT /api/files/parts/u1/3"]);
});

test("a refusal is said at once and stops the rest; so does the person", async () => {
  const log = server((m) => (m === "PUT" ? 403 : undefined));
  await assert.rejects(send(film()), /403 tripped/);
  assert.ok(log.length <= 3, String(log));
  server();
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(send(film(), { stop: ctl.signal }));
});

test("a file too big for one answer is read a range at a time and put together", async () => {
  const asked: Array<string | undefined> = [];
  const get = async (range?: string) => {
    asked.push(range);
    if (!range) return new Response(null, { status: 416, headers: { "content-range": `bytes */${words.length}` } });
    const [a, b] = range.slice(6).split("-");
    const end = Math.min(b ? Number(b) : Infinity, Number(a) + PART - 1, words.length - 1);
    return new Response(words.slice(Number(a), end + 1), { status: 206, headers: { "content-type": "video/mp4", "content-range": `bytes ${a}-${end}/${words.length}` } });
  };
  const res = await readWhole(get);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "video/mp4");
  assert.equal(await res.text(), words);
  assert.deepEqual(asked, [undefined, "bytes=0-", "bytes=10-19", "bytes=20-29", "bytes=30-35"]);
  // a file that fits, and a file that isn't there, are answered as they are
  assert.equal(await (await readWhole(async () => new Response("small"))).text(), "small");
  assert.equal((await readWhole(async () => new Response(null, { status: 404 }))).status, 404);
  // a part that doesn't arrive is a failure, never a film with a hole in it
  await assert.rejects(readWhole(async (r) => (r?.startsWith("bytes=2") ? new Response("", { status: 503 }) : get(r))));
});

test("only a server that says so takes a file in parts", () => {
  assert.deepEqual(filePartsOf({ fileParts: { part: 4194304, max: 268435456 } }), { part: 4194304, max: 268435456 });
  for (const said of [null, {}, { fileParts: true }, { fileParts: { part: 0, max: 5 } }]) assert.equal(filePartsOf(said), undefined);
});
