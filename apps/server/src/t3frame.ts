/**
 * The door Foundation frames T3 through (2026-12-09). T3 0.1 answers every page with `X-Frame-Options: DENY` and
 * `frame-ancestors 'none'` (0.0.44 did not), so its tool pane had been blank since the 0.1 upgrade. Foundation
 * can't change T3, so it puts a small door in front of it, on this computer only:
 *
 *  - **Loopback only.** It listens on 127.0.0.1, on a port of its own, and answers only a request that names it
 *    (`127.0.0.1:<port>` or `localhost:<port>`): a page on another name pointed at 127.0.0.1 (DNS rebinding) gets
 *    nothing. A socket is opened only for a page on the door's own origin (no cross-site socket).
 *  - **Framed only by Foundation.** `X-Frame-Options` goes; `frame-ancestors` names Foundation's own pages (the
 *    client, the desktop window: origins.ts) instead of none. Every other header and directive is T3's.
 *  - **T3 as it is, in Foundation's look.** Requests and sockets go through untouched, but for `Host` and a
 *    same-origin `Origin` (now T3's own). Pages (text/html) get the look's line at the top of their `<head>`, and
 *    `/foundation/*` answers the look's files (t3look.ts). T3's program and its folder are never written.
 *
 * The door opens when T3 is running (t3host.ts) and closes with it.
 */

import { Agent, createServer, request, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { connect, type Socket } from "node:net";
import { dressedIndex, lookAsset } from "./t3look.ts";

export interface T3Door {
  /** the door's own address: what T3's links are made of, for the frame */
  base: string;
  close(): void;
}

/** `frame-ancestors` names these instead of none; X-Frame-Options goes (exported for the test) */
export function framedHeaders(h: IncomingHttpHeaders, ancestors: string[]): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(h)) {
    if (v === undefined) continue;
    const key = k.toLowerCase();
    // its own refusal to be framed, and the hop's own headers (this door makes its own hop)
    if (key === "x-frame-options" || key === "connection" || key === "keep-alive") continue;
    if (key === "content-security-policy") {
      const list = Array.isArray(v) ? v : [v];
      out[k] = list.map((p) => {
        const parts = p.split(";").map((d) => d.trim()).filter((d) => d && !/^frame-ancestors\b/i.test(d));
        parts.push(`frame-ancestors ${ancestors.length ? ancestors.join(" ") : "'none'"}`);
        return parts.join("; ");
      });
      continue;
    }
    out[k] = v;
  }
  // a page with no policy of its own still says who may frame it
  if (!Object.keys(out).some((k) => k.toLowerCase() === "content-security-policy")) out["content-security-policy"] = `frame-ancestors ${ancestors.length ? ancestors.join(" ") : "'none'"}`;
  return out;
}

/** is this the door's own name (and port)? */
export function ownHost(host: string | undefined, port: number): boolean {
  const h = String(host ?? "").trim().toLowerCase();
  return h === `127.0.0.1:${port}` || h === `localhost:${port}`;
}

/** the door's own origins, as a page on it says them */
const ownOrigins = (port: number) => [`http://127.0.0.1:${port}`, `http://localhost:${port}`];

/** the request's headers for T3: its Host, and a same-origin Origin as T3's own */
function upstreamHeaders(h: IncomingHttpHeaders, port: number, upstream: URL): IncomingHttpHeaders {
  const out: IncomingHttpHeaders = { ...h, host: upstream.host };
  if (h.origin && ownOrigins(port).includes(String(h.origin))) out.origin = upstream.origin;
  if (typeof h.referer === "string") for (const o of ownOrigins(port)) if (h.referer.startsWith(`${o}/`)) out.referer = upstream.origin + h.referer.slice(o.length);
  // pages are read whole to put the look in them: T3 sends them plain (this is a loopback hop)
  out["accept-encoding"] = "identity";
  return out;
}

export function openT3Door(upstreamBase: string, ancestors: () => string[]): Promise<T3Door> {
  const upstream = new URL(upstreamBase);
  // its own pool to T3, ended when the door closes
  const agent = new Agent({ keepAlive: true });
  /** sockets carried both ways, ended when the door closes (a server's close doesn't reach them) */
  const carried = new Set<Socket>();
  let port = 0;
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (!ownHost(req.headers.host, port)) {
      res.writeHead(421, { "content-type": "text/plain" }).end("Misdirected request");
      return;
    }
    const path = req.url ?? "/";
    const asset = lookAsset(path.split("?")[0]);
    if (asset) {
      res.writeHead(200, { "content-type": asset.type, "cache-control": "no-cache", "x-content-type-options": "nosniff" }).end(req.method === "HEAD" ? undefined : asset.body);
      return;
    }
    const up = request({ agent, host: upstream.hostname, port: upstream.port, method: req.method, path, headers: upstreamHeaders(req.headers, port, upstream) }, (r) => {
      const headers = framedHeaders(r.headers, ancestors());
      const html = String(r.headers["content-type"] ?? "").startsWith("text/html") && !r.headers["content-encoding"];
      if (!html) {
        res.writeHead(r.statusCode ?? 502, headers);
        r.pipe(res);
        return;
      }
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        const body = Buffer.from(dressedIndex(text) ?? text, "utf8");
        for (const k of Object.keys(headers)) if (/^(content-length|etag|transfer-encoding)$/i.test(k)) delete headers[k];
        headers["content-length"] = String(body.length);
        res.writeHead(r.statusCode ?? 200, headers).end(req.method === "HEAD" ? undefined : body);
      });
      r.on("error", () => res.destroy());
    });
    up.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" }).end("T3 isn't answering");
      else res.destroy();
    });
    req.pipe(up);
  });
  // T3's socket (its whole app talks over one): the same rules, then the bytes both ways
  server.on("upgrade", (req: IncomingMessage, socket: Socket, head: Buffer) => {
    const origin = req.headers.origin;
    if (!ownHost(req.headers.host, port) || (origin !== undefined && !ownOrigins(port).includes(String(origin)))) {
      socket.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
      return;
    }
    const to = connect(Number(upstream.port), upstream.hostname, () => {
      const h = upstreamHeaders(req.headers, port, upstream);
      delete h["accept-encoding"];
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (const [k, v] of Object.entries(h)) for (const one of Array.isArray(v) ? v : [v]) if (one !== undefined) lines.push(`${k}: ${one}`);
      to.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head.length) to.write(head);
      socket.pipe(to).pipe(socket);
    });
    carried.add(socket).add(to);
    const end = () => (socket.destroy(), to.destroy());
    to.on("error", end);
    socket.on("error", end);
    to.on("close", () => (socket.destroy(), carried.delete(to)));
    socket.on("close", () => (to.destroy(), carried.delete(socket)));
  });
  return new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      port = (server.address() as { port: number }).port;
      done({
        base: `http://127.0.0.1:${port}`,
        close: () => {
          server.close();
          server.closeAllConnections?.();
          agent.destroy();
          for (const s of carried) s.destroy();
        },
      });
    });
  });
}
