/**
 * Send's shapes in the page (docs/send.md): what the engine in the desktop shell reports
 * (crates/foundation-send, src-tauri/src/send.rs) and what the server knows of the team's devices
 * (apps/server/src/devices.ts). Pure: `groupDevices` decides what the rail shows.
 */

export type DeviceType = "mobile" | "desktop" | "web" | "headless" | "server";
export type FoundBy = "multicast" | "scan" | "tailnet" | "known" | "typed";

/** this device, as others see it */
export interface Identity {
  fingerprint: string;
  alias: string;
  deviceModel: string | null;
  deviceType: DeviceType;
  port: number;
}

/** a device seen on the network */
export interface Device {
  fingerprint: string;
  alias: string;
  deviceModel: string | null;
  deviceType: DeviceType;
  /** Foundation's engine version when the other side is Foundation; null for another LocalSend app */
  foundation: string | null;
  addr: string;
  foundBy: FoundBy;
  encrypted: boolean;
  lastSeen: number;
}

export interface Item {
  id: string;
  name: string;
  size: number;
  mime: string;
  text: string | null;
  /** where an incoming file was written, once it has arrived */
  saved: string | null;
}

export type TransferState = "asking" | "waiting" | "moving" | "done" | "declined" | "failed" | "cancelled";

export interface Transfer {
  id: string;
  direction: "out" | "in";
  peer: { fingerprint: string; alias: string; deviceType: DeviceType };
  items: Item[];
  state: TransferState;
  sent: number;
  total: number;
  error: string | null;
  savedTo: string[];
  at: number;
}

export type SendEvent =
  | { kind: "device"; device: Device }
  | { kind: "deviceGone"; fingerprint: string }
  | { kind: "transfer"; transfer: Transfer }
  | { kind: "receiving"; on: boolean }
  | ({ kind: "looking" } & Look & { done: boolean });

/** a search of this device's own networks: how many of their addresses were asked */
export interface Look {
  asked: number;
  of: number;
  networks: string[];
}

export interface SendInfo {
  identity: Identity;
  receiving: boolean;
  devices: Device[];
  transfers: Transfer[];
  addresses: string[];
  saveDir: string;
}

/** a device registered on the Foundation server by a person on the team */
export interface TeamDevice {
  fingerprint: string;
  alias: string;
  deviceType: DeviceType;
  port: number;
  addresses: string[];
  owner: { id: string; name: string; color: string };
  mine: boolean;
  updatedAt: number;
}

export interface TailnetPeer {
  /** this computer's own entry */
  isSelf: boolean;
  name: string;
  dns: string | null;
  os: string | null;
  online: boolean;
  ip: string | null;
}

/** one chip on the rail */
export interface Chip {
  key: string;
  /** the device to send to; null when it isn't reachable now */
  fingerprint: string | null;
  name: string;
  /** the other side is Foundation, as it says itself */
  foundation: boolean;
  /** whose it is, when the server says so (a registered fingerprint), never from the network */
  owner: TeamDevice["owner"] | null;
  mine: boolean;
  deviceType: DeviceType;
  /** reachable now: seen on the network within the last few minutes */
  live: boolean;
  /** what a person reads under the name */
  note: string;
  /** can be sent to: seen, encrypted */
  ready: boolean;
  foundBy: FoundBy | "tailnet-only" | "team";
}

export interface Groups {
  /** this person's own devices, then the team's */
  yours: Chip[];
  team: Chip[];
  /** found on the network and not registered by anyone: the name is the device's own. Foundation's own first, then
      other LocalSend apps */
  nearby: Chip[];
  /** tailnet peers with no device answering */
  tailnet: Chip[];
}

/** seen within this long is "here now" */
export const FRESH_MS = 5 * 60 * 1000;

const HOW: Record<FoundBy, string> = {
  multicast: "nearby",
  scan: "on this network",
  tailnet: "over Tailscale",
  known: "at its last address",
  typed: "by address",
};

function ago(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/**
 * What the rail shows. A device's name and owner come from the team's list when its fingerprint is
 * registered there; otherwise it is only what the device calls itself, under "Nearby". A tailnet
 * peer is shown only when no device answered at its address.
 */
export function groupDevices(seen: readonly Device[], team: readonly TeamDevice[], tailnet: readonly TailnetPeer[], self: string | null, now: number): Groups {
  const byFp = new Map(seen.filter((d) => d.fingerprint !== self).map((d) => [d.fingerprint, d]));
  const live = (d: Device | undefined) => !!d && now - d.lastSeen < FRESH_MS;
  const teamChips: Chip[] = team
    .filter((t) => t.fingerprint !== self)
    .map((t) => {
      const d = byFp.get(t.fingerprint);
      const here = live(d);
      return {
        key: t.fingerprint,
        fingerprint: d ? t.fingerprint : null,
        name: t.alias,
        foundation: true,
        owner: t.owner,
        mine: t.mine,
        deviceType: t.deviceType,
        live: here,
        ready: here && !!d?.encrypted,
        note: here && d ? HOW[d.foundBy] : d ? `seen ${ago(now - d.lastSeen)}` : "not reachable now",
        foundBy: d?.foundBy ?? "team",
      };
    });
  const registered = new Set(team.map((t) => t.fingerprint));
  const nearby: Chip[] = [...byFp.values()]
    .filter((d) => !registered.has(d.fingerprint))
    .sort((a, b) => Number(!!b.foundation) - Number(!!a.foundation) || Number(live(b)) - Number(live(a)) || a.alias.localeCompare(b.alias))
    .map((d) => ({
      key: d.fingerprint,
      fingerprint: d.fingerprint,
      name: d.alias,
      foundation: !!d.foundation,
      owner: null,
      mine: false,
      deviceType: d.deviceType,
      live: live(d),
      ready: live(d) && d.encrypted,
      note: !d.encrypted ? "not encrypted" : live(d) ? `${d.foundation ? "Foundation" : "LocalSend"} · ${HOW[d.foundBy]}` : `seen ${ago(now - d.lastSeen)}`,
      foundBy: d.foundBy,
    }));
  const answered = new Set(seen.map((d) => d.addr.replace(/:\d+$/, "")));
  const tailChips: Chip[] = tailnet
    .filter((p) => !p.isSelf && p.ip && !answered.has(p.ip))
    .map((p) => ({
      key: `tailnet:${p.ip}`,
      fingerprint: null,
      name: p.name,
      foundation: false,
      owner: null,
      mine: false,
      deviceType: /ios|android/i.test(p.os ?? "") ? "mobile" : "desktop",
      live: false,
      ready: false,
      note: p.online ? "on your tailnet · not receiving" : "on your tailnet · offline",
      foundBy: "tailnet-only",
    }));
  const order = (a: Chip, b: Chip) => Number(b.ready) - Number(a.ready) || Number(b.live) - Number(a.live) || a.name.localeCompare(b.name);
  return {
    yours: teamChips.filter((c) => c.mine).sort(order),
    team: teamChips.filter((c) => !c.mine).sort(order),
    nearby,
    tailnet: tailChips,
  };
}

/** the addresses to probe on Look around: the team's registered devices and the tailnet's online peers */
export function probesFor(team: readonly TeamDevice[], tailnet: readonly TailnetPeer[], self: string | null): Array<{ ip: string; port: number; foundBy: FoundBy }> {
  const out = new Map<string, { ip: string; port: number; foundBy: FoundBy }>();
  for (const t of team) if (t.fingerprint !== self) for (const ip of t.addresses) out.set(`${ip}:${t.port}`, { ip, port: t.port, foundBy: "known" });
  for (const p of tailnet) if (!p.isSelf && p.online && p.ip && !out.has(`${p.ip}:53317`)) out.set(`${p.ip}:53317`, { ip: p.ip, port: 53317, foundBy: "tailnet" });
  return [...out.values()];
}

/** the groups with only what a person is typing for: a device by its name, or its person's */
export function matching(g: Groups, typed: string): Groups {
  const want = typed.trim().toLowerCase();
  if (!want) return g;
  const keep = (chips: Chip[]) => chips.filter((c) => c.name.toLowerCase().includes(want) || !!c.owner?.name.toLowerCase().includes(want));
  return { yours: keep(g.yours), team: keep(g.team), nearby: keep(g.nearby), tailnet: keep(g.tailnet) };
}

/** whether what was typed could be a device's address: an IP, a computer's name, a tailnet name, with or without a port */
export const isAddress = (typed: string) => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(typed.trim());

/** what the search says of itself. Only what it did: how far it is, and what answered */
export function lookLine(look: Look | null, looking: boolean, found: number, everLooked: boolean): string {
  const devices = found === 1 ? "1 device" : `${found} devices`;
  if (looking) {
    if (!look?.of) return "Searching…";
    const where = look.networks.length === 1 ? look.networks[0].replace(/\.0\/24$/, ".x") : `${look.networks.length} networks`;
    return look.asked < look.of ? `Searching ${where}: ${look.asked} of ${look.of}` : "Waiting for the last answers";
  }
  if (found) return `${devices} here now`;
  return everLooked ? "Nothing answered. Open Foundation on the other device, turn on its Receive, then search again." : "Finds Foundation on your network, where its Receive is on.";
}

/** "3 photos", "a file", "some words", "2 files and some words" */
export function describeItems(items: readonly Item[]): string {
  const text = items.filter((i) => i.text !== null).length;
  const files = items.filter((i) => i.text === null);
  const pics = files.filter((i) => i.mime.startsWith("image/")).length;
  const vids = files.filter((i) => i.mime.startsWith("video/")).length;
  const other = files.length - pics - vids;
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k} ${many}`);
  const parts = [pics && n(pics, "a photo", "photos"), vids && n(vids, "a video", "videos"), other && n(other, "a file", "files"), text && "some words"].filter(Boolean) as string[];
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** newest first; one transfer per id (events replace the older copy) */
export function upsertTransfer(list: readonly Transfer[], t: Transfer): Transfer[] {
  return [t, ...list.filter((x) => x.id !== t.id)].sort((a, b) => b.at - a.at).slice(0, 50);
}

export function upsertDevice(list: readonly Device[], d: Device): Device[] {
  return [d, ...list.filter((x) => x.fingerprint !== d.fingerprint)];
}
