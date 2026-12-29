/**
 * Files bigger than one request. The team's server is a function that takes and answers at most 4.5 MB at a time, so
 * it says how big a part it takes (`fileParts` in /api/capabilities and /auth/config; apps/chatserver
 * src/big_files.rs) and a bigger file goes up, and comes down, a part at a time. Foundation's own server says no such
 * thing: its files go whole.
 *
 * A part that fails is tried again; an upload that fails after that is resumed by sending the same File again (Retry
 * in the tray): the server says which parts it has.
 */

export interface FileParts {
  /** bytes in each part but the last; a file no bigger goes whole */
  part: number;
  /** the biggest file, in bytes */
  max: number;
}

/** what a server's own words (its capabilities, or its config) say of parts, or undefined: it takes files whole */
export function filePartsOf(said: unknown): FileParts | undefined {
  const p = (said as { fileParts?: Partial<FileParts> } | null | undefined)?.fileParts;
  return p && Number.isInteger(p.part) && p.part! > 0 && Number.isFinite(p.max) ? { part: p.part!, max: p.max! } : undefined;
}

export interface PartsTarget {
  /** a path on the server, as an address */
  url: (path: string) => string;
  headers: Record<string, string>;
  /** the cookie rides along (Foundation's own sign-in) */
  cookie: boolean;
  /** the error for a refusal, or for no answer at all (status 0) */
  failed: (status: number, body: { error?: string } | null) => Error;
}

const AT_ONCE = 2;
const TRIES = 3;

/** one id per File and place, so sending the same File again is the same upload */
const requests = new WeakMap<File, string>();
function requestFor(file: File, board: string) {
  let id = requests.get(file);
  if (!id) requests.set(file, (id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("")));
  return `${id}:${board}`;
}

interface Answer {
  status: number;
  body: Record<string, unknown> | null;
}

/** XHR: fetch can't say how far a body has got */
function ask(method: string, path: string, to: PartsTarget, body: Blob | string | null, stop: AbortSignal, onSent?: (bytes: number) => void): Promise<Answer> {
  return new Promise((resolve) => {
    if (stop.aborted) return resolve({ status: 0, body: null });
    const xhr = new XMLHttpRequest();
    const cut = () => xhr.abort();
    const done = (a: Answer) => {
      stop.removeEventListener("abort", cut);
      resolve(a);
    };
    xhr.open(method, to.url(path));
    xhr.withCredentials = to.cookie;
    for (const [k, v] of Object.entries(to.headers)) xhr.setRequestHeader(k, v);
    if (body !== null) xhr.setRequestHeader("content-type", typeof body === "string" ? "application/json" : "application/octet-stream");
    if (onSent) xhr.upload.onprogress = (e) => onSent(e.loaded);
    xhr.onload = () => {
      let said: Answer["body"] = null;
      try {
        said = JSON.parse(xhr.responseText) as Answer["body"];
      } catch { /* not JSON: something in front of the server answered */ }
      done({ status: xhr.status, body: said });
    };
    xhr.onerror = xhr.onabort = () => done({ status: 0, body: null });
    stop.addEventListener("abort", cut, { once: true });
    xhr.send(body);
  });
}

/** Send a file in parts. Resolves with the server's `file` once all of it is there. */
export async function uploadInParts<T>(file: File, o: { board: string; type: string; to: PartsTarget; onProgress?: (f: number) => void; stop?: AbortSignal; wait?: (ms: number) => Promise<unknown> }): Promise<T> {
  const wait = o.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  // the first part to give up stops the others
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  o.stop?.addEventListener("abort", stop, { once: true });
  if (o.stop?.aborted) stop();
  /** every step can be asked twice: a dropped connection or a server's stumble is tried again, a refusal is not */
  const step = async (method: string, path: string, body: Blob | string | null, onSent?: (bytes: number) => void) => {
    for (let tries = 1; ; tries++) {
      const a = await ask(method, path, o.to, body, ctrl.signal, onSent);
      if (a.status >= 200 && a.status < 300 && a.body) return a.body;
      const passing = a.status === 0 || (a.status >= 500 && a.status !== 507);
      if (ctrl.signal.aborted || !passing || tries >= TRIES) throw o.to.failed(a.status, a.body as { error?: string } | null);
      onSent?.(0);
      await wait(800 * 3 ** (tries - 1));
    }
  };
  try {
    const { upload } = (await step("POST", "/api/files/parts", JSON.stringify({ board: o.board, name: file.name || "pasted", mime: o.type, size: file.size, request_id: requestFor(file, o.board) }))) as {
      upload: { id: string; part: number; have: number[] };
    };
    const have = new Set(upload.have);
    const cut = (n: number) => file.slice(n * upload.part, Math.min(file.size, (n + 1) * upload.part));
    const all = Array.from({ length: Math.ceil(file.size / upload.part) }, (_, n) => n);
    const sent = all.map((n) => (have.has(n) ? cut(n).size : 0));
    const tell = () => o.onProgress?.(sent.reduce((a, b) => a + b, 0) / file.size);
    tell();
    const left = all.filter((n) => !have.has(n));
    const worker = async () => {
      for (let n = left.shift(); n !== undefined; n = left.shift()) {
        const at = n;
        const bytes = cut(at);
        await step("PUT", `/api/files/parts/${upload.id}/${at}`, bytes, (b) => {
          sent[at] = Math.min(b, bytes.size);
          tell();
        });
        sent[at] = bytes.size;
        tell();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    return ((await step("POST", `/api/files/parts/${upload.id}/finish`, null)) as { file: T }).file;
  } catch (e) {
    stop();
    throw e;
  } finally {
    o.stop?.removeEventListener("abort", stop);
  }
}

/**
 * Read a file whole, however the server hands it over. One too big for a single answer comes back 416 with its size
 * (in `Content-Range`); then it is asked for a range at a time, and the parts are put together as the
 * answer it would have been. `get` asks for the file, with a `Range` when it is given one.
 */
export async function readWhole(get: (range?: string) => Promise<Response>): Promise<Response> {
  const res = await get();
  const size = res.status === 416 ? Number(/^bytes \*\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1] ?? 0) : 0;
  if (!size) return res;
  const first = await get("bytes=0-");
  if (first.status !== 206) return first;
  const parts = [await first.blob()];
  // the first answer says how much one holds
  const each = parts[0].size;
  const starts = each ? Array.from({ length: Math.ceil(size / each) - 1 }, (_, i) => (i + 1) * each) : [];
  const worker = async () => {
    for (let at = starts.shift(); at !== undefined; at = starts.shift()) {
      const end = Math.min(size, at + each) - 1;
      const r = await get(`bytes=${at}-${end}`);
      const b = await r.blob();
      if (r.status !== 206 || b.size !== end - at + 1) {
        starts.length = 0;
        throw new TypeError(`a part of the file didn't arrive (${r.status})`);
      }
      parts[at / each] = b;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  const headers = new Headers(first.headers);
  headers.delete("content-range");
  headers.set("content-length", String(size));
  return new Response(new Blob(parts, { type: headers.get("content-type") ?? "" }), { status: 200, headers });
}
