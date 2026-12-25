/**
 * Your team's devices, for Send (docs/send.md): the devices people have Foundation on, so one of
 * them can find another across the office's Wi-Fi or the tailnet without being near it.
 *
 * - A device is its Send certificate's fingerprint (SHA-256, hex). A person registers their own
 *   device from their own session (`requirePerson`): never an agent's bearer, which could otherwise
 *   put a device under a colleague's name and have files sent to it. Whose device it is is the
 *   session's to say, never the body's.
 * - A fingerprint belongs to whoever registered it first; anyone else is refused.
 * - Only private (10/8, 172.16/12, 192.168/16) and tailnet (100.64/10) addresses are kept.
 * - Members and admins read everyone's devices, with the person's name; a viewer reads nothing.
 * - Removing one of your own needs `confirm`.
 */
import type { UserInfo } from "@foundation/protocol";
import { isPerson, requireUser } from "./auth.ts";
import { all, db, one, run } from "./db.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";

db.exec(`
  create table if not exists send_devices (
    fingerprint text primary key, user_id text not null, alias text not null, device_type text not null,
    port integer not null, addresses text not null, updated_at integer not null
  );
`);

export const DEVICE_TYPES = ["mobile", "desktop", "web", "headless", "server"] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];
const MAX_ADDRESSES = 8;
const MAX_PER_PERSON = 20;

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

/** a dotted IPv4 address that is on a private network or the tailnet; anything else is dropped */
export function keptAddress(a: unknown): string | null {
  if (typeof a !== "string") return null;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a.trim());
  if (!m) return null;
  const [o1, o2, o3, o4] = m.slice(1).map(Number);
  if ([o1, o2, o3, o4].some((n) => n > 255)) return null;
  const ok = o1 === 10 || (o1 === 172 && o2 >= 16 && o2 <= 31) || (o1 === 192 && o2 === 168) || (o1 === 100 && o2 >= 64 && o2 <= 127);
  return ok ? `${o1}.${o2}.${o3}.${o4}` : null;
}

function cleanAlias(a: unknown): string {
  const s = typeof a === "string" ? a.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if (!s) throw new HttpError(400, "A device needs a name.");
  return [...s].slice(0, 64).join("");
}

function reader(u: UserInfo) {
  if (u.role === "viewer") throw new HttpError(403, "Viewers don't see the team's devices.");
}

export function registerDevice(u: UserInfo, person: boolean, body: Record<string, unknown>): TeamDevice {
  if (!person) throw new HttpError(403, "Registering a device needs a person, from the device itself.");
  reader(u);
  const fingerprint = typeof body.fingerprint === "string" ? body.fingerprint.toLowerCase() : "";
  if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw new HttpError(400, "A device's fingerprint is 64 hex characters (SHA-256 of its certificate).");
  const deviceType = DEVICE_TYPES.includes(body.deviceType as DeviceType) ? (body.deviceType as DeviceType) : "desktop";
  const port = Number(body.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new HttpError(400, "A device's port is a number from 1 to 65535.");
  const list = Array.isArray(body.addresses) ? body.addresses : [];
  const addresses = [...new Set(list.map(keptAddress).filter((a): a is string => !!a))].slice(0, MAX_ADDRESSES);
  const alias = cleanAlias(body.alias);
  const owner = one<{ user_id: string }>("select user_id from send_devices where fingerprint = ?", fingerprint);
  if (owner && owner.user_id !== u.id) throw new HttpError(409, "That device is registered to someone else.");
  if (!owner) {
    const n = one<{ n: number }>("select count(*) as n from send_devices where user_id = ?", u.id)?.n ?? 0;
    if (n >= MAX_PER_PERSON) throw new HttpError(429, `A person can register at most ${MAX_PER_PERSON} devices. Remove one first.`);
  }
  const now = Date.now();
  run(
    `insert into send_devices (fingerprint, user_id, alias, device_type, port, addresses, updated_at) values (?, ?, ?, ?, ?, ?, ?)
     on conflict(fingerprint) do update set alias = excluded.alias, device_type = excluded.device_type, port = excluded.port,
       addresses = excluded.addresses, updated_at = excluded.updated_at`,
    fingerprint, u.id, alias, deviceType, port, JSON.stringify(addresses), now,
  );
  return listDevices(u).devices.find((d) => d.fingerprint === fingerprint)!;
}

export function listDevices(u: UserInfo): { devices: TeamDevice[] } {
  reader(u);
  const rows = all<{ fingerprint: string; user_id: string; alias: string; device_type: string; port: number; addresses: string; updated_at: number; name: string; color: string }>(
    `select d.*, u.name, u.color from send_devices d join users u on u.id = d.user_id order by d.updated_at desc`,
  );
  return {
    devices: rows.map((r) => ({
      fingerprint: r.fingerprint,
      alias: r.alias,
      deviceType: r.device_type as DeviceType,
      port: r.port,
      addresses: (JSON.parse(r.addresses) as unknown[]).map(keptAddress).filter((a): a is string => !!a),
      owner: { id: r.user_id, name: r.name, color: r.color },
      mine: r.user_id === u.id,
      updatedAt: r.updated_at,
    })),
  };
}

export function removeDevice(u: UserInfo, person: boolean, fingerprint: string, body: Record<string, unknown>): { removed: string } {
  if (!person) throw new HttpError(403, "Removing a device needs a person.");
  if (body.confirm !== true) throw new HttpError(400, "Removing a device needs confirm: true.");
  const row = one<{ user_id: string }>("select user_id from send_devices where fingerprint = ?", fingerprint.toLowerCase());
  if (!row) throw new HttpError(404, "No such device.");
  if (row.user_id !== u.id) throw new HttpError(403, "Only the person a device belongs to removes it.");
  run("delete from send_devices where fingerprint = ?", fingerprint.toLowerCase());
  return { removed: fingerprint.toLowerCase() };
}

export function deviceRoutes(r: Router) {
  r.get("/api/devices", (req: Req) => listDevices(requireUser(req)));
  r.post("/api/devices", async (req: Req) => {
    const u = requireUser(req);
    return { device: registerDevice(u, isPerson(req, u), await readJson(req)) };
  });
  r.delete("/api/devices/:fingerprint", async (req: Req) => {
    const u = requireUser(req);
    return removeDevice(u, isPerson(req, u), req.params.fingerprint, await readJson(req).catch(() => ({})));
  });
}
