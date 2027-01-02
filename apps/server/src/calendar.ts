import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { UserInfo } from "@foundation/protocol";
import { z } from "zod";
import { hashToken, requirePerson, tokenFrom, userFromSessionHash } from "./auth.ts";
import { audit } from "./audit.ts";
import { config } from "./config.ts";
import { db, one, run } from "./db.ts";
import { seal, unseal } from "./flowformlink.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";

db.exec("create table if not exists calendar_links (user_id text primary key references users(id), email text not null, refresh text not null, revision text not null)");

const scope = "https://www.googleapis.com/auth/calendar.events.owned";
const callback = () => new URL("/auth/calendar/callback", config.publicUrl).href;

export function sharedHttps(link: string) {
  const u = new URL(link);
  return u.protocol === "https:" && !u.username && !u.password && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(u.hostname);
}

export function calendarStatus(user: UserInfo) {
  const configured = Boolean(process.env.GOOGLE_CALENDAR_CLIENT_ID && process.env.GOOGLE_CALENDAR_CLIENT_SECRET);
  const managed = Boolean(configured && process.env.GOOGLE_CALENDAR_REFRESH_TOKEN &&
    process.env.FOUNDATION_CALENDAR_ORGANIZER?.toLowerCase() === user.email.toLowerCase());
  const available = configured && sharedHttps(config.publicUrl) && sharedHttps(config.clientUrl);
  const link = one<{ revision: string }>("select revision from calendar_links where user_id=? and email=?", user.id, user.email);
  return { available, connected: !!link, managed, email: user.email, revision: link?.revision ?? null };
}

const tokens = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), scope: z.string().optional() });
async function exchange(fields: Record<string, string>) {
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({ ...fields, client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!, client_secret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET! }),
    });
    if (res.ok) return tokens.parse(await res.json());
  } catch { /* Never relay the provider's response, including a malformed token. */ }
  throw new HttpError(502, "Google Calendar did not authorize this request. Check the connection in Settings → Services.");
}

/** Resolve only the confirming person's calendar, never one named by a draft. */
export async function calendarAccess(user: UserInfo) {
  const { available, managed, revision } = calendarStatus(user);
  const link = available && revision && one<{ refresh: string }>("select refresh from calendar_links where user_id=? and revision=?", user.id, revision);
  const refresh = link ? unseal(link.refresh) : managed ? process.env.GOOGLE_CALENDAR_REFRESH_TOKEN : null;
  if (!refresh) throw new HttpError(403, "Connect Google Calendar first.");
  const token = await exchange({ grant_type: "refresh_token", refresh_token: refresh });
  if (link && revision !== calendarStatus(user).revision) throw new HttpError(409, "The calendar connection changed. Review the invitation again.");
  return token.access_token;
}

// The system browser may not have the app's cookie. The callback only hands
// over a code. The same signed-in session must finish the exchange by POST.
type Attempt = {
  session: string; request: string; state: string; verifier: string; until: number;
  code?: string; finishing?: Promise<ReturnType<typeof calendarStatus>>;
};
const attempts = new Map<string, Attempt>();
const ttl = 10 * 60_000;
const request = z.object({ request_id: z.string().min(1).max(200) });
const session = (req: Req) => hashToken(tokenFrom(req)!);
const expired = () => new HttpError(409, "This calendar request expired. Connect again.");

function begin(user: UserInfo, session: string, id: string) {
  const status = calendarStatus(user);
  if (!status.available) throw new HttpError(409, "Google Calendar needs a configured HTTPS server.");
  if (status.connected || status.managed) throw new HttpError(409, "Google Calendar is already connected.");
  let a = attempts.get(user.id);
  if (!a || a.session !== session || a.request !== id || a.until <= Date.now()) {
    a = { session, request: id, state: randomBytes(32).toString("base64url"), verifier: randomBytes(48).toString("base64url"), until: Date.now() + ttl };
    attempts.set(user.id, a);
    setTimeout(() => { if (attempts.get(user.id) === a) attempts.delete(user.id); }, ttl).unref();
  }
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!, redirect_uri: callback(), response_type: "code",
    scope: "openid email " + scope, access_type: "offline", prompt: "consent", state: a.state,
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(a.verifier).digest("base64url"),
  });
  return { url: "https://accounts.google.com/o/oauth2/v2/auth?" + params };
}

async function connect(user: UserInfo, a: Attempt) {
  if (!a.code) throw new HttpError(400, "Google Calendar access was declined. You can connect later.");
  const t = await exchange({ grant_type: "authorization_code", code: a.code, code_verifier: a.verifier, redirect_uri: callback() });
  if (!t.scope?.split(" ").includes(scope) || !t.refresh_token)
    throw new HttpError(403, "Google didn’t grant calendar access. Connect again and allow access to your events.");
  const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: "Bearer " + t.access_token }, redirect: "error", signal: AbortSignal.timeout(12000),
  });
  const identity = z.object({ email: z.string().email(), email_verified: z.literal(true) }).safeParse(profile.ok ? await profile.json() : null);
  if (!identity.success || identity.data.email.toLowerCase() !== user.email.toLowerCase())
    throw new HttpError(403, "Choose the verified Google account you use for Foundation.");
  if (attempts.get(user.id) !== a || a.until <= Date.now() || userFromSessionHash(a.session)?.email !== user.email) throw expired();
  run("insert into calendar_links (user_id,email,refresh,revision) values (?,?,?,?)", user.id, user.email, seal(t.refresh_token), randomUUID());
  audit({ actor_kind: "person", actor_id: user.id, door: "route", action: "calendar.connect", approved_by: user.id, decision: "allowed", result: "ok" });
  return calendarStatus(user);
}

export function calendarRoutes(r: Router) {
  r.get("/auth/calendar", (req) => calendarStatus(requirePerson(req, "Checking your calendar")));
  r.post("/auth/calendar/begin", async (req) => {
    const user = requirePerson(req, "Connecting Google Calendar");
    const body = request.safeParse(await readJson(req));
    if (!body.success) throw new HttpError(400, "Missing request_id.");
    return begin(user, session(req), body.data.request_id);
  });
  r.get("/auth/calendar/callback", (req, res) => {
    const state = req.query.get("state");
    const a = [...attempts.values()].find((p) => p.state === state);
    if (!a || a.until <= Date.now() || a.code !== undefined || req.method !== "GET") throw expired();
    a.code = req.query.has("error") ? "" : req.query.get("code") ?? "";
    res.writeHead(303, { location: "/auth/calendar/return", "cache-control": "no-store", "referrer-policy": "no-referrer" });
    res.end();
  });
  r.get("/auth/calendar/return", (_req, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    res.end("Return to Foundation to finish connecting Google Calendar. You can close this tab.");
  });
  r.post("/auth/calendar/complete", async (req) => {
    const user = requirePerson(req, "Connecting Google Calendar");
    const body = request.safeParse(await readJson(req));
    const a = attempts.get(user.id);
    if (!a || !body.success || a.session !== session(req) || a.request !== body.data.request_id || a.until <= Date.now()) throw expired();
    if (a.code === undefined) return { pending: true };
    a.finishing ??= connect(user, a).catch((e) => {
      throw e instanceof HttpError ? e : new HttpError(502, "Couldn’t verify your Google account. Try connecting again.");
    });
    return a.finishing;
  });
  r.post("/auth/calendar/disconnect", async (req) => {
    const user = requirePerson(req, "Disconnecting Google Calendar");
    const body = request.extend({ confirm: z.literal(true), revision: z.string().uuid() }).safeParse(await readJson(req));
    if (!body.success) throw new HttpError(400, "Confirm which calendar to disconnect.");
    if (run("delete from calendar_links where user_id=? and revision=?", user.id, body.data.revision).changes) {
      attempts.delete(user.id);
      audit({ actor_kind: "person", actor_id: user.id, door: "route", action: "calendar.disconnect", approved_by: user.id, decision: "allowed", result: "ok" });
    }
    return calendarStatus(user);
  });
}
