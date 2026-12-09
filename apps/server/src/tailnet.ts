/**
 * Remote desktops on the company tailnet (2026-12-05, Josh: "remote connect to our tailnet in foundation, in
 * addition to starting a local vm … so that a remote desktop can be viewed in a Foundation Section and logged into").
 *
 * The fourth choice under a section's VM button. Tailscale on the server's computer says which computers are on the
 * tailnet (`tailscale status --json`); a person picks one, and the card shows its screen over VNC, relayed by this
 * server the way a machine's desktop is (/remotes/:board/:panel/vnc → the peer's tailnet address). noVNC in the
 * card's frame does the screen's own sign-in (a Mac's Screen Sharing asks for that Mac's user and password, Apple's
 * ARD handshake), so the password goes from the person's browser into the handshake and is never seen in the clear,
 * stored or logged here.
 *
 * What keeps it honest:
 *  - which peer a card shows is the server's (SQLite, by Tailscale's stable node id), never the card's; the address
 *    is read again from Tailscale at every connect, and only a tailnet address (100.64.0.0/10, fd7a:115c:a1e0::/48)
 *    is ever dialled: no card, request or name can point the relay anywhere else;
 *  - only a person, at the server's computer (network.ts LOCAL_ONLY), who can edit the board, lists peers, picks one
 *    or opens a screen; agents, viewers and other computers on the LAN get nothing (a LAN guest must not reach the
 *    tailnet through this server);
 *  - a screen is opened by a person's press, and every open is audited by name and peer;
 *  - removing the card closes its screens; Forget needs `confirm`.
 */
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { connect, isIPv4, isIPv6, type Socket } from "node:net";
import type { WebSocket } from "ws";
import { boardMaps, logActivity, type PanelDoc, type RemoteDesktopState, type UserInfo } from "@foundation/protocol";
import { db, one, run } from "./db.ts";
import { editBoard, getBoard, onBoardChange } from "./boards.ts";
import { childOptions, execFileChild } from "./child.ts";
import { HttpError } from "./http.ts";
import { canWrite } from "./roles.ts";
import { canSeeBoard } from "./members.ts";
import { audit } from "./audit.ts";

db.exec(`create table if not exists remote_desktops (
 board_id text not null, panel_id text not null, request_id text not null,
 node_id text not null, name text not null, dns text not null, os text not null, port integer not null,
 created_by text not null, created_at integer not null,
 primary key(board_id, panel_id), unique(board_id, request_id)
);`);

export interface TailnetPeer {
  /** Tailscale's stable node id */
  id: string;
  name: string;
  dns: string;
  os: string;
  online: boolean;
  ips: string[];
}
export interface Tailnet {
  available: boolean;
  /** why not, or what to do next */
  note: string;
  tailnet?: string;
  self?: { name: string; dns: string; ips: string[] };
  peers: TailnetPeer[];
}

/** a Tailscale address: CGNAT 100.64.0.0/10 or Tailscale's IPv6 ULA fd7a:115c:a1e0::/48. Nothing else is dialled. */
export function isTailnetAddress(ip: string): boolean {
  if (isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 100 && b >= 64 && b <= 127;
  }
  return isIPv6(ip) && /^fd7a:115c:a1e0:/i.test(ip);
}

function findTailscale(): string | undefined {
  const explicit = process.env.FOUNDATION_TAILSCALE;
  if (explicit) return existsSync(explicit) ? explicit : undefined;
  const file = process.platform === "win32" ? "tailscale.exe" : "tailscale";
  const dirs = (process.env.PATH ?? process.env.Path ?? "").split(delimiter).filter(Boolean);
  if (process.platform === "win32") dirs.push(join(process.env.ProgramFiles ?? "C:/Program Files", "Tailscale"));
  const found = dirs.map((d) => join(d, file)).find((p) => existsSync(p));
  if (found) return found;
  const mac = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
  return process.platform === "darwin" && existsSync(mac) ? mac : undefined;
}

/** Tests replace these; production asks the Tailscale CLI and dials TCP. */
export const tailnetIo = {
  status: () =>
    new Promise<string | null>((resolve, reject) => {
      const bin = findTailscale();
      if (!bin) return resolve(null);
      execFileChild(bin, ["status", "--json"], childOptions({ extras: [] }, { windowsHide: true, timeout: 8000, maxBuffer: 4 * 1024 * 1024 }), (error, out, err) =>
        error ? reject(new Error(String(err || error.message).trim().slice(0, 400))) : resolve(String(out)),
      );
    }),
  connect: (host: string, port: number): Socket => connect({ host, port }),
  now: () => Date.now(),
};

const clean = (s: unknown, max = 120) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, max);
const dnsName = (s: unknown) => clean(s, 253).replace(/\.$/, "");

const tailnetIps = (ips: unknown): string[] => (Array.isArray(ips) ? ips : []).map(String).filter(isTailnetAddress);

/** what Tailscale on this computer says: this computer and its peers (the peer list, never this computer itself) */
export async function readTailnet(): Promise<Tailnet> {
  let raw: string | null;
  try {
    raw = await tailnetIo.status();
  } catch (e) {
    return { available: false, note: `Tailscale didn't answer: ${(e as Error).message}`, peers: [] };
  }
  if (raw === null) return { available: false, note: "Tailscale isn't installed on the computer this server runs on. Install it and sign in to the company tailnet, then look again.", peers: [] };
  let j: any;
  try {
    j = JSON.parse(raw);
  } catch {
    return { available: false, note: "Tailscale's status couldn't be read.", peers: [] };
  }
  if (j?.BackendState !== "Running") {
    return { available: false, note: `Tailscale on this computer is ${String(j?.BackendState ?? "not running").toLowerCase()}. Sign in to the tailnet, then look again.`, peers: [] };
  }
  const peers: TailnetPeer[] = Object.values<any>(j.Peer ?? {})
    .filter((p) => p && typeof p.ID === "string")
    .map((p) => ({
      id: clean(p.ID, 64),
      // a phone calls itself "localhost": its tailnet name says which one it is
      name: (/^localhost$/i.test(clean(p.HostName)) ? "" : clean(p.HostName)) || dnsName(p.DNSName).split(".")[0] || "Unnamed",
      dns: dnsName(p.DNSName),
      os: clean(p.OS, 24) || "unknown",
      online: p.Online === true,
      ips: tailnetIps(p.TailscaleIPs),
    }))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  return {
    available: true,
    note: peers.length ? `${peers.filter((p) => p.online).length} of ${peers.length} on the tailnet now` : "No other computers on the tailnet yet.",
    tailnet: clean(j.CurrentTailnet?.MagicDNSSuffix ?? j.MagicDNSSuffix, 253) || undefined,
    self: j.Self ? { name: clean(j.Self.HostName), dns: dnsName(j.Self.DNSName), ips: tailnetIps(j.Self.TailscaleIPs) } : undefined,
    peers,
  };
}

interface Row { board_id: string; panel_id: string; request_id: string; node_id: string; name: string; dns: string; os: string; port: number; created_by: string; created_at: number }

function card(board: string, panel: string): PanelDoc {
  const p = boardMaps(getBoard(board).doc).objects.get(panel);
  if (!p || p.kind !== "panel" || p.panel !== "machine") throw new HttpError(404, "No machine card here");
  return p;
}
function row(board: string, panel: string): Row {
  card(board, panel);
  const r = one<Row>("select * from remote_desktops where board_id = ? and panel_id = ?", board, panel);
  if (!r) throw new HttpError(404, "This card doesn't show a tailnet computer yet");
  return r;
}

/** the card's projection: written by the server alone */
function publish(r: Row, peer: TailnetPeer | undefined, detail?: string): RemoteDesktopState {
  const remote: RemoteDesktopState = {
    name: peer?.name ?? r.name,
    dns: peer?.dns ?? r.dns,
    os: peer?.os ?? r.os,
    protocol: "vnc",
    port: r.port,
    state: detail ? "error" : !peer ? "gone" : peer.online ? "online" : "offline",
    ...(detail ? { detail } : !peer ? { detail: "This computer isn't on the tailnet any more." } : {}),
    checkedAt: tailnetIo.now(),
  };
  editBoard(r.board_id, "tailnet", (doc) => {
    const m = boardMaps(doc);
    const p = m.objects.get(r.panel_id);
    if (!p || p.kind !== "panel") return;
    const before = p.remote;
    // checkedAt alone doesn't rewrite the board
    if (before && JSON.stringify({ ...before, checkedAt: 0 }) === JSON.stringify({ ...remote, checkedAt: 0 })) return;
    const next: PanelDoc = { ...p, remote, name: p.name === "Remote desktop" || !before ? remote.name : p.name };
    delete next.machine;
    m.objects.set(p.id, next);
  });
  return remote;
}

const ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

/** a person picks a peer for this card: kept by the server, shown on the card */
export async function configureRemote(board: string, panel: string, body: Record<string, unknown>, who: UserInfo): Promise<RemoteDesktopState> {
  const p = card(board, panel);
  if (typeof body.request_id !== "string" || !ID_RE.test(body.request_id)) throw new HttpError(400, "request_id is required");
  const existing = one<Row>("select * from remote_desktops where board_id = ? and (panel_id = ? or request_id = ?)", board, panel, body.request_id);
  if (existing) {
    if (existing.panel_id !== panel || existing.request_id !== body.request_id) throw new HttpError(409, "This card already shows a tailnet computer; add another card for another one.");
    return remoteStatus(board, panel);
  }
  if (p.vm || (p.machine && p.machine.state !== "absent")) throw new HttpError(409, "Use a new card; this one already runs a machine.");
  const port = body.port ?? 5900;
  if (!Number.isInteger(port) || Number(port) < 5900 || Number(port) > 5999) throw new HttpError(400, "A screen's VNC port is 5900–5999.");
  const net = await readTailnet();
  if (!net.available) throw new HttpError(503, net.note);
  const peer = net.peers.find((x) => x.id === body.peer);
  if (!peer) throw new HttpError(404, "That computer isn't on the tailnet. Look again and pick one from the list.");
  const r: Row = { board_id: board, panel_id: panel, request_id: body.request_id, node_id: peer.id, name: peer.name, dns: peer.dns, os: peer.os, port: Number(port), created_by: who.id, created_at: tailnetIo.now() };
  run(
    "insert into remote_desktops (board_id,panel_id,request_id,node_id,name,dns,os,port,created_by,created_at) values (?,?,?,?,?,?,?,?,?,?)",
    r.board_id, r.panel_id, r.request_id, r.node_id, r.name, r.dns, r.os, r.port, r.created_by, r.created_at,
  );
  record(r, who, "configured", { peer: peer.dns, port: r.port });
  return publish(r, peer);
}

/** what Tailscale says about this card's peer now */
export async function remoteStatus(board: string, panel: string): Promise<RemoteDesktopState> {
  const r = row(board, panel);
  const net = await readTailnet();
  if (!net.available) return publish(r, { id: r.node_id, name: r.name, dns: r.dns, os: r.os, online: false, ips: [] }, net.note);
  return publish(r, net.peers.find((x) => x.id === r.node_id));
}

/** Forget: the card goes back to picking a computer. Nothing on the peer is touched. */
export function forgetRemote(board: string, panel: string, body: Record<string, unknown>, who: UserInfo) {
  const r = row(board, panel);
  if (body.confirm !== true) throw new HttpError(400, "Forgetting this computer needs confirm: true.");
  closeScreens(board, panel, "This card no longer shows that computer");
  run("delete from remote_desktops where board_id = ? and panel_id = ?", board, panel);
  record(r, who, "forgot");
  editBoard(board, "tailnet", (doc) => {
    const m = boardMaps(doc);
    const p = m.objects.get(panel);
    if (!p || p.kind !== "panel") return;
    const next: PanelDoc = { ...p, name: "Remote desktop", machine: { name: "remote", state: "absent", wantRemote: true } };
    delete next.remote;
    m.objects.set(p.id, next);
  });
  return { ok: true };
}

function record(r: Row, who: UserInfo, action: string, args?: unknown) {
  audit({ actor_kind: "person", actor_id: who.id, actor_name: who.name, board_id: r.board_id, door: "route", action: `remote.${action}`, target: r.panel_id, decision: "allowed", approved_by: who.id, provenance: "ours-local", args });
  if (action !== "screen") editBoard(r.board_id, "tailnet", (doc) => logActivity(doc, { who: who.name, role: "human", text: `${action === "configured" ? "showed" : action} ${r.name} from the tailnet`, objectId: r.panel_id }));
}

// ---------- the screen ----------

/** a close reason is at most 123 bytes, and ws throws past that: cut by bytes, never mid-character */
export function closeWith(ws: WebSocket, code: number, why: string) {
  let out = why;
  while (Buffer.byteLength(out) > 123) out = out.slice(0, -2) + "…";
  if (ws.readyState === 0 || ws.readyState === 1) ws.close(code, out);
}

const screens = new Map<string, Set<WebSocket>>();
const key = (board: string, panel: string) => `${board}\u0000${panel}`;
function closeScreens(board: string, panel: string, why: string) {
  for (const ws of screens.get(key(board, panel)) ?? []) closeWith(ws, 4004, why);
}
onBoardChange((boardId, doc) => {
  for (const [k, set] of screens) {
    const [b, panel] = k.split("\u0000");
    if (b === boardId && !boardMaps(doc).objects.has(panel)) for (const ws of set) closeWith(ws, 4004, "The card was removed");
  }
});

/**
 * A person's screen socket (sockets.ts has checked: a person, at this computer, who can edit the board): relay it to
 * the peer's VNC port at the address Tailscale gives now. The VNC handshake, the peer's own sign-in included, passes
 * through untouched.
 */
export async function attachRemoteScreen(board: string, panel: string, ws: WebSocket, user: UserInfo) {
  let r: Row;
  try {
    r = row(board, panel);
  } catch {
    return closeWith(ws, 4004, "This card doesn't show a tailnet computer");
  }
  // hold what the browser sends while Tailscale is asked (noVNC answers the server's greeting, so it waits anyway)
  const early: Buffer[] = [];
  const hold = (b: Buffer) => early.push(b);
  ws.on("message", hold);
  const net = await readTailnet();
  const peer = net.peers.find((p) => p.id === r.node_id);
  if (!net.available) return closeWith(ws, 4004, net.note);
  if (!peer) return closeWith(ws, 4004, "This computer isn't on the tailnet any more.");
  if (!peer.online) return closeWith(ws, 4004, `${peer.name} is offline on the tailnet. Wake it, then connect again.`);
  const ip = peer.ips.find(isIPv4) ?? peer.ips[0];
  if (!ip || !isTailnetAddress(ip)) return closeWith(ws, 4004, "Tailscale gave no tailnet address for this computer.");
  if (ws.readyState !== 1) return;
  record(r, user, "screen", { peer: peer.dns, port: r.port });
  const k = key(board, panel);
  const set = screens.get(k) ?? new Set();
  screens.set(k, set);
  set.add(ws);
  const socket = tailnetIo.connect(ip, r.port);
  let opened = false;
  const check = setInterval(() => {
    if (!canWrite(user.id, board) || !canSeeBoard(user, board)) closeWith(ws, 4003, "Access to this board was removed");
  }, 1000);
  const close = () => {
    clearInterval(check);
    socket.destroy();
    set.delete(ws);
    if (!set.size) screens.delete(k);
  };
  socket.setNoDelay?.(true);
  socket.once("connect", () => {
    opened = true;
    ws.off("message", hold);
    for (const b of early.splice(0)) socket.write(b);
    ws.on("message", (b: Buffer) => {
      if (b.byteLength > 1024 * 1024 || socket.writableLength > 4 * 1024 * 1024) return closeWith(ws, 4004, "Too much input for the remote screen");
      if (canWrite(user.id, board) && canSeeBoard(user, board)) socket.write(b);
    });
  });
  socket.on("data", (b) => {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 16 * 1024 * 1024) return closeWith(ws, 4004, "The connection to the remote screen is too slow");
    ws.send(b);
  });
  socket.once("error", (e: NodeJS.ErrnoException) => {
    const why = opened
      ? "The remote screen's connection dropped."
      : e.code === "ECONNREFUSED"
        ? `${peer.name} isn't sharing its screen on port ${r.port}. ${screenHelp(peer.os)}`
        : `Couldn't reach ${peer.name}'s screen (${e.code ?? e.message}).`;
    closeWith(ws, 4004, why);
  });
  socket.once("close", () => {
    if (ws.readyState === 1) closeWith(ws, 4004, "The remote screen closed.");
    close();
  });
  ws.once("close", close);
  ws.once("error", close);
}

/** how to turn screen sharing on, by OS (short: a close reason is at most 123 bytes) */
export function screenHelp(os: string): string {
  const o = os.toLowerCase();
  if (o.includes("mac")) return "Turn on Screen Sharing in its Sharing settings.";
  if (o.includes("windows")) return "Windows needs a VNC server (TigerVNC).";
  return "Start a VNC server on it.";
}

/**
 * Whether a computer can be opened yet (2026-12-06, Josh: "see if we can connect to remote desktop on all of my
 * machines, or at least prompt them to set it up"). A knock on its screen port: a VNC server greets first with
 * "RFB ", so a greeting says sharing is on, without signing in or sending anything. A Windows computer that answers
 * only on Remote Desktop's port is told apart, since that is the usual half-way state. Only a tailnet address is
 * knocked on (the same rule as the relay), and only at the server's computer (network.ts: /api/tailnet/).
 */
export type ScreenState = "ready" | "off" | "rdp" | "offline" | "phone";
export interface ScreenCheck { state: ScreenState; note: string }
export interface ScreenChecks { available: boolean; note: string; self?: ScreenCheck; peers: Record<string, ScreenCheck> }

export const SCREEN_PORT = 5900;
const RDP_PORT = 3389;

/** "vnc" when the port greets as VNC, "open" when it answers otherwise, "closed" when nothing answers */
export function knock(ip: string, port: number, ms = 2500): Promise<"vnc" | "open" | "closed"> {
  return isTailnetAddress(ip) ? greeting(ip, port, ms) : Promise.resolve("closed");
}

/** the knock itself, on any address: for peers use `knock`; screenshare.ts asks this computer's own loopback */
export function greeting(ip: string, port: number, ms = 2500): Promise<"vnc" | "open" | "closed"> {
  return new Promise((resolve) => {
    let opened = false;
    let done = false;
    const socket = tailnetIo.connect(ip, port);
    const end = (r: "vnc" | "open" | "closed") => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(r);
    };
    const timer = setTimeout(() => end(opened ? "open" : "closed"), ms);
    socket.once("connect", () => { opened = true; });
    socket.once("data", (b: Buffer) => end(b.subarray(0, 4).toString("latin1") === "RFB " ? "vnc" : "open"));
    socket.once("error", () => end("closed"));
    socket.once("close", () => end(opened ? "open" : "closed"));
  });
}

export async function checkScreen(c: { name: string; os: string; online: boolean; ips: string[] }): Promise<ScreenCheck> {
  const o = c.os.toLowerCase();
  if (o.includes("ios") || o.includes("android")) return { state: "phone", note: "A phone or tablet can't share its screen to Foundation." };
  if (!c.online) return { state: "offline", note: `${c.name} is offline on the tailnet. Wake it to check.` };
  const ip = c.ips.find(isIPv4) ?? c.ips[0];
  if (!ip) return { state: "off", note: "Tailscale gave no tailnet address for it." };
  if ((await knock(ip, SCREEN_PORT)) === "vnc") return { state: "ready", note: "Screen sharing is on: a Tailnet · Remote card can open it." };
  if (o.includes("windows") && (await knock(ip, RDP_PORT, 1500)) !== "closed") {
    return { state: "rdp", note: "Windows Remote Desktop is on, but Foundation opens screens over VNC: install TigerVNC's server on it too." };
  }
  return { state: "off", note: `Screen sharing is off. ${screenHelp(c.os)}` };
}

/** every computer on the tailnet, and this one, as ready to be opened or not (knocked on side by side) */
export async function checkScreens(): Promise<ScreenChecks> {
  const net = await readTailnet();
  if (!net.available) return { available: false, note: net.note, peers: {} };
  const [self, ...peers] = await Promise.all([
    net.self ? checkScreen({ name: net.self.name, os: process.platform === "darwin" ? "macOS" : process.platform === "win32" ? "windows" : "linux", online: true, ips: net.self.ips }) : undefined,
    ...net.peers.map((p) => checkScreen(p)),
  ]);
  return { available: true, note: net.note, self, peers: Object.fromEntries(net.peers.map((p, i) => [p.id, peers[i]!])) };
}
