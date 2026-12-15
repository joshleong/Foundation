/**
 * JetKVMs on the company tailnet (2026-12-11, Josh: "I'd prefer to use jetkvm that I have in my office, can we take
 * the VNC feature away and use just tailscale and jetkvm to do the remoting"; it replaces the VNC screens of
 * 2026-12-05).
 *
 * A JetKVM joins the tailnet itself (its Settings → Tailscale). Tailscale on the server's computer says which
 * computers are on the tailnet (`tailscale status --json`); a JetKVM is told apart by its own public
 * `/device/status`, asked on its tailnet address. A person picks one for a Tailnet · Remote card, and Open gives
 * that person the JetKVM's own address: its page opens in a window of its own, since a JetKVM refuses to be framed
 * (X-Frame-Options: DENY) and turns away other sites' requests. Its password is typed into its own page; Foundation
 * never sees, keeps or relays it, and carries none of its video (that goes browser to JetKVM over WebRTC).
 *
 * What keeps it honest:
 *  - which JetKVM a card shows is the server's (SQLite, by Tailscale's stable node id), never the card's; the address
 *    is read again from Tailscale at every Open, and only a tailnet address (100.64.0.0/10, fd7a:115c:a1e0::/48) is
 *    ever asked: no card, request or name can point it anywhere else;
 *  - only a person, at the server's computer (network.ts LOCAL_ONLY), who can edit the board, lists them, picks one
 *    or opens one; agents, viewers and other computers on the LAN get nothing (a LAN guest must not reach the
 *    tailnet through this server);
 *  - every pick and Open is audited by name; Forget needs `confirm`.
 */
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { isIPv4, isIPv6 } from "node:net";
import { boardMaps, logActivity, type PanelDoc, type RemoteDesktopState, type UserInfo } from "@foundation/protocol";
import { db, one, run } from "./db.ts";
import { editBoard, getBoard } from "./boards.ts";
import { childOptions, execFileChild } from "./child.ts";
import { HttpError } from "./http.ts";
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
  /** what the computer says it is when asked `/device/status` on its tailnet address: a JetKVM, or not (unset) */
  kvm?: KvmStatus;
}
/** a JetKVM's own word about itself: set up (its password or no-password mode chosen) and its model */
export interface KvmStatus { setUp: boolean; sku?: string }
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
  /** GET http://ip/device/status, JSON or null; only ever called with a tailnet address (askKvm) */
  deviceStatus: async (ip: string, ms: number): Promise<unknown> => {
    const res = await fetch(`http://${isIPv6(ip) ? `[${ip}]` : ip}/device/status`, { signal: AbortSignal.timeout(ms), redirect: "manual" });
    return res.ok ? res.json() : null;
  },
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
function publish(r: Row, peer: TailnetPeer | undefined, detail?: string, kvm?: KvmStatus): RemoteDesktopState {
  if (row(r.board_id, r.panel_id).request_id !== r.request_id) throw new HttpError(409, "This card changed while checking the JetKVM.");
  const remote: RemoteDesktopState = {
    name: peer?.name ?? r.name,
    dns: peer?.dns ?? r.dns,
    os: peer?.os ?? r.os,
    protocol: "jetkvm",
    state: detail ? "error" : !peer ? "gone" : peer.online ? "online" : "offline",
    ...(detail ? { detail } : !peer ? { detail: "This JetKVM isn't on the tailnet any more." } : {}),
    ...(kvm ? { setUp: kvm.setUp } : {}),
    checkedAt: tailnetIo.now(),
  };
  editBoard(r.board_id, "tailnet", (doc) => {
    const m = boardMaps(doc);
    const p = m.objects.get(r.panel_id);
    if (!p || p.kind !== "panel") return;
    const before = p.remote;
    // checkedAt alone doesn't rewrite the board
    if (before && JSON.stringify({ ...before, checkedAt: 0 }) === JSON.stringify({ ...remote, checkedAt: 0 })) return;
    const next: PanelDoc = { ...p, remote, name: p.name === "Remote desktop" || p.name === "JetKVM" || !before ? remote.name : p.name };
    delete next.machine;
    m.objects.set(p.id, next);
  });
  return remote;
}

const ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

/** a person picks a peer for this card: kept by the server, shown on the card */
export async function configureRemote(board: string, panel: string, body: Record<string, unknown>, who: UserInfo): Promise<RemoteDesktopState> {
  const requestId = body.request_id;
  if (typeof requestId !== "string" || !ID_RE.test(requestId)) throw new HttpError(400, "request_id is required");
  const retry = () => {
    const p = card(board, panel);
    const existing = one<Row>("select * from remote_desktops where board_id = ? and (panel_id = ? or request_id = ?)", board, panel, requestId);
    if (existing) {
      if (existing.panel_id !== panel || existing.request_id !== requestId) throw new HttpError(409, "This card already shows a tailnet computer; add another card for another one.");
      return remoteStatus(board, panel);
    }
    if (p.vm || (p.machine && p.machine.state !== "absent")) throw new HttpError(409, "Use a new card; this one already runs a machine.");
  };
  const prior = retry();
  if (prior) return prior;
  const net = await readTailnet();
  if (!net.available) throw new HttpError(503, net.note);
  const peer = net.peers.find((x) => x.id === body.peer);
  if (!peer) throw new HttpError(404, "That JetKVM isn't on the tailnet. Look again and pick one from the list.");
  if (!peer.online) throw new HttpError(409, `${peer.name} is offline on the tailnet. Plug it in, then look again.`);
  const kvm = await askKvm(peer);
  if (!kvm) throw new HttpError(409, `${peer.name} isn't a JetKVM. Pick a JetKVM from the list.`);
  // Another request may have attached a device or started a machine during discovery.
  const concurrent = retry();
  if (concurrent) return concurrent;
  const r: Row = { board_id: board, panel_id: panel, request_id: requestId, node_id: peer.id, name: peer.name, dns: peer.dns, os: peer.os, port: KVM_PORT, created_by: who.id, created_at: tailnetIo.now() };
  run(
    "insert into remote_desktops (board_id,panel_id,request_id,node_id,name,dns,os,port,created_by,created_at) values (?,?,?,?,?,?,?,?,?,?)",
    r.board_id, r.panel_id, r.request_id, r.node_id, r.name, r.dns, r.os, r.port, r.created_by, r.created_at,
  );
  record(r, who, "configured", { peer: peer.dns });
  return publish(r, peer, undefined, kvm);
}

/** what Tailscale says about this card's peer now */
export async function remoteStatus(board: string, panel: string): Promise<RemoteDesktopState> {
  const r = row(board, panel);
  const net = await readTailnet();
  if (!net.available) return publish(r, { id: r.node_id, name: r.name, dns: r.dns, os: r.os, online: false, ips: [] }, net.note);
  const peer = net.peers.find((x) => x.id === r.node_id);
  const kvm = peer?.online ? await askKvm(peer) : undefined;
  // a card left from the VNC screens shows a Mac or a PC: it says so instead of offering to open it
  if (peer?.online && !kvm) return publish(r, peer, `${peer.name} isn't answering as a JetKVM. Check that it's plugged in, or forget it and pick another.`);
  return publish(r, peer, undefined, kvm);
}

/** Forget: the card goes back to picking a computer. Nothing on the peer is touched. */
export function forgetRemote(board: string, panel: string, body: Record<string, unknown>, who: UserInfo) {
  const r = row(board, panel);
  if (body.confirm !== true) throw new HttpError(400, "Forgetting this computer needs confirm: true.");
  run("delete from remote_desktops where board_id = ? and panel_id = ?", board, panel);
  record(r, who, "forgot");
  editBoard(board, "tailnet", (doc) => {
    const m = boardMaps(doc);
    const p = m.objects.get(panel);
    if (!p || p.kind !== "panel") return;
    const next: PanelDoc = { ...p, name: "JetKVM", machine: { name: "remote", state: "absent", wantRemote: true } };
    delete next.remote;
    m.objects.set(p.id, next);
  });
  return { ok: true };
}

function record(r: Row, who: UserInfo, action: string, args?: unknown) {
  audit({ actor_kind: "person", actor_id: who.id, actor_name: who.name, board_id: r.board_id, door: "route", action: `remote.${action}`, target: r.panel_id, decision: "allowed", approved_by: who.id, provenance: "ours-local", args });
  if (action !== "opened") editBoard(r.board_id, "tailnet", (doc) => logActivity(doc, { who: who.name, role: "human", text: `${action === "configured" ? "showed" : action} ${r.name} from the tailnet`, objectId: r.panel_id }));
}

// ---------- JetKVMs ----------

/** a JetKVM's page is on port 80 (it redirects to https itself when its Tailscale HTTPS mode is on) */
const KVM_PORT = 80;

/**
 * Whether a peer is a JetKVM: its public `/device/status` answers `{isSetup, sku}` (jetkvm/kvm web.go). Asked only on a
 * tailnet address, only of an online computer, and never of a phone; nothing is sent but the GET.
 */
export async function askKvm(peer: TailnetPeer, ms = 2500): Promise<KvmStatus | undefined> {
  const o = peer.os.toLowerCase();
  if (!peer.online || o.includes("ios") || o.includes("android")) return undefined;
  const ip = peer.ips.find(isIPv4) ?? peer.ips[0];
  if (!ip || !isTailnetAddress(ip)) return undefined;
  try {
    const j = (await tailnetIo.deviceStatus(ip, ms)) as { isSetup?: unknown; sku?: unknown } | null;
    if (!j || typeof j !== "object" || typeof j.isSetup !== "boolean") return undefined;
    return { setUp: j.isSetup, ...(typeof j.sku === "string" && j.sku ? { sku: clean(j.sku, 40) } : {}) };
  } catch {
    return undefined;
  }
}

/** the tailnet, each online computer asked side by side whether it's a JetKVM */
export async function readKvms(): Promise<Tailnet> {
  const net = await readTailnet();
  if (!net.available) return net;
  const kvms = await Promise.all(net.peers.map((p) => askKvm(p)));
  const peers = net.peers.flatMap((p, i) => kvms[i] ? [{ ...p, kvm: kvms[i] }] : []);
  const found = peers.length;
  return { ...net, peers, note: found ? `${found} JetKVM${found === 1 ? "" : "s"} on the tailnet` : "No JetKVM on the tailnet yet. On the JetKVM: Settings → Tailscale → Enable Tailscale, and sign in to the company tailnet." };
}

/**
 * Open: the JetKVM's own address, read from Tailscale now, for this person's browser to open in a window of its
 * own. Its MagicDNS name when it has one (so a JetKVM in Tailscale HTTPS mode is on its own certificate's name),
 * else its tailnet address.
 */
export async function openRemote(board: string, panel: string, who: UserInfo): Promise<{ url: string }> {
  const r = row(board, panel);
  const net = await readTailnet();
  if (!net.available) throw new HttpError(503, net.note);
  const peer = net.peers.find((p) => p.id === r.node_id);
  if (!peer) throw new HttpError(404, "This JetKVM isn't on the tailnet any more.");
  if (!peer.online) throw new HttpError(409, `${peer.name} is offline on the tailnet. Check that it's plugged in.`);
  const ip = peer.ips.find(isIPv4) ?? peer.ips[0];
  if (!ip || !isTailnetAddress(ip)) throw new HttpError(409, "Tailscale gave no tailnet address for this JetKVM.");
  // A previously saved screen or stale board projection is not proof of a JetKVM.
  if (!(await askKvm(peer))) throw new HttpError(409, "This device isn't answering as a JetKVM.");
  const suffix = net.tailnet?.toLowerCase().replace(/\.$/, "");
  const magic = suffix && peer.dns.toLowerCase().endsWith("." + suffix) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(peer.dns);
  const host = magic ? peer.dns : isIPv6(ip) ? `[${ip}]` : ip;
  if (row(board, panel).request_id !== r.request_id) throw new HttpError(409, "This card changed while opening the JetKVM.");
  record(r, who, "opened", { peer: peer.dns });
  return { url: `http://${host}/` };
}
