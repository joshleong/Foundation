import { createHash, randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import { localVoice, type DesktopStep, type VoiceAccess, type VoiceFrame, type VoicePreview, type VoiceRegion } from "@foundation/protocol";
import { z } from "zod";
import { apiKey, store, stored } from "./agentkinds.ts";
import { audit } from "./audit.ts";
import { hashToken, tokenFrom, userFromSessionHash } from "./auth.ts";
import { config } from "./config.ts";
import { one } from "./db.ts";
import { hostedServer } from "./localfeatures.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { requireBoard } from "./members.ts";
import { requireAdminHere } from "./network.ts";
import { computerUseDefault } from "./prefs.ts";
import { requireWriter } from "./roles.ts";
import { vendorKey } from "./vendors.ts";
import { decideVoice } from "./voiceDecisions.ts";
import { voiceRegion, voiceWindowId, voiceWindows } from "./voiceWindows.ts";
import { inspectPicture } from "./voiceSight.ts";

const path = "/api/boards/:id/voice";
const voiceKeys = { jev: "jev_key", openai: "openai_decisions_key" };
const providers = {
  jev: { key: () => stored(voiceKeys.jev), missing: "Add a TypeSafe key to use Jev." },
  openai: {
    key: () => stored(voiceKeys.openai) || vendorKey("openai"),
    missing: "Add an OpenAI Decisions key here or use the shared OpenAI key in Agents.",
  },
  claude: { key: () => apiKey().key, missing: "Set up an Anthropic API key in Agents to use Claude." },
};
const change = z.object({ request_id: z.string().trim().min(1).max(200) }).strict();
const keyProvider = z.enum(["jev", "openai"]).optional();
const secret = change.extend({ provider: keyProvider, key: z.string().trim().min(12).max(2048).regex(/^[!-~]+$/) });
const forget = change.extend({ confirm: z.literal(true) });
const capture = change.extend({ windowId: voiceWindowId });
const command = change.extend({ provider: z.enum(["local", "jev", "openai", "claude"]), text: z.string().trim().min(1).max(1000) });
const grid = command.extend({
  targets: z.array(z.string().min(1).max(160)).max(50).optional(),
  image: z.string().max(2 * 1024 * 1024).regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/).optional(),
});
const preview = z.union([grid, command.extend({ frameId: z.string().uuid() })]);
const apply = forget.extend({ approval: z.string().uuid() });
const refresh = change.extend({ refreshId: z.string().uuid() });
const crop = change.extend({ frameId: z.string().uuid(), region: voiceRegion });
const question = forget.extend({
  seat: z.string().min(1).max(200), provider: z.enum(["openai", "claude"]), text: command.shape.text,
});
const inspect = z.union([question.extend({ frameId: z.string().uuid() }), question.extend({ image: grid.shape.image.unwrap() })]);

type Frame = VoiceFrame & {
  bounds?: VoiceRegion;
  stamp: string;
  windowId: string;
  expires: number;
  approval?: { id: string; step: DesktopStep; expires: number };
};

function access(req: Req, res: ServerResponse) {
  res.setHeader("cache-control", "no-store");
  const user = requireAdminHere(req, "Voice controls");
  if (hostedServer()) throw new HttpError(403, "Open Foundation on a local server for voice controls.");
  if (config.devLogin) throw new HttpError(403, "Turn off dev login and restart Foundation to use decision models and desktop controls. Local grid commands still work.");
  const board = req.params.id;
  const hash = hashToken(tokenFrom(req)!);
  if (userFromSessionHash(hash)?.role !== "admin") throw new HttpError(403, "Sign in again as an admin.");
  requireBoard(user, board);
  requireWriter(user, board);
  if (!one("select id from boards where id = ? and archived_at is null", board)) throw new HttpError(404, "Choose an active grid.");
  return { user, board, owner: hash + ":" + board, screen: computerUseDefault(user.id) !== "never" };
}
type Context = ReturnType<typeof access>;

const stale = () => new HttpError(409, "Capture the window again and preview a new step.");
const frameLifetime = 120_000;
const stepLifetime = 30_000;
const refreshLifetime = 60_000;

export function registerVoiceDesk(router: Router, windows = voiceWindows, decide = decideVoice) {
  const status = ({ screen }: Context): VoiceAccess => ({
    jev: !!providers.jev.key(), openai: !!providers.openai.key(), openaiOverride: !!stored(voiceKeys.openai),
    claude: !!providers.claude.key(), screen, desktop: screen && windows.available,
  });
  router.get(path, (req, res) => status(access(req, res)));

  // A new capture replaces the old one. The retry cache keeps only the frame id.
  const frames = new Map<string, Frame>();
  // An applied crop leaves only a single-use reference. No picture or approval survives.
  const checks = new Map<string, { owner: string; windowId: string; bounds: VoiceRegion; identity: string; expires: number }>();
  function discardCheck(owner: string) {
    for (const [id, check] of checks) if (check.owner === owner) checks.delete(id);
  }
  function current(owner: string, id: unknown) {
    const frame = frames.get(owner);
    if (!frame || frame.frameId !== id || frame.expires <= Date.now()) throw stale();
    return frame;
  }
  function discardApproval(owner: string) {
    const frame = frames.get(owner);
    if (frame) frame.approval = undefined;
  }
  const requests = new Map<string, { hash: string; result: Promise<unknown> }>();
  const busy = new Set<string>();
  function expireRequest(key: string) {
    setTimeout(() => requests.delete(key), 300_000).unref();
  }
  function route<T extends { request_id: string }>(
    method: "POST" | "PUT" | "DELETE", name: "key" | "windows" | "capture" | "pick" | "region" | "inspect" | "preview" | "apply" | "refresh",
    schema: z.ZodType<T>, run: (ctx: Context, body: T) => unknown,
  ) {
    router.on(method, path + "/" + name, async (req, res) => {
      const raw = await readJson(req);
      const ctx = access(req, res);
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        if (parsed.error.issues.some((issue) => issue.path[0] === "confirm")) throw new HttpError(400, "Confirm this step first.");
        if (name === "key" && method === "PUT") throw new HttpError(400, "Paste the complete key on one line.");
        throw new HttpError(400, "Check the voice request, including its request_id.");
      }
      const body = parsed.data;
      const desktop = name === "pick" || name === "capture" || name === "windows" || name === "apply" || name === "refresh" || "frameId" in body;
      if (!ctx.screen && (desktop || "image" in body)) {
        frames.delete(ctx.owner);
        discardCheck(ctx.owner);
        throw new HttpError(403, "Computer use is set to Never. Change it in Settings before using the screen.");
      }
      if (desktop && !windows.available) throw new HttpError(409, "Open a local Windows server to use desktop controls.");
      const key = JSON.stringify([ctx.owner, body.request_id]);
      const hash = createHash("sha256").update(JSON.stringify([method, name, body])).digest("hex");
      let entry = requests.get(key);
      if (entry && entry.hash !== hash) throw new HttpError(409, "That request_id was already used for a different step.");
      if (!entry) {
        if (busy.has(ctx.owner)) throw new HttpError(409, "Wait for the previous voice step to finish.");
        if (requests.size >= 512) throw new HttpError(429, "Too many voice requests. Try again in a minute.");
        busy.add(ctx.owner);
        if (name === "capture" || name === "pick" || name === "apply") discardCheck(ctx.owner);
        const result = (async () => {
          try {
            const out = await run(ctx, body);
            const provider = "provider" in body ? String(body.provider) : null;
            audit({
              actor_kind: "person", actor_id: ctx.user.id, actor_name: ctx.user.name, board_id: ctx.board, door: "route",
              action: "voice." + name, target: name === "key" ? (provider ?? "jev") + "." + method : provider,
              decision: "allowed", approved_by: ctx.user.id, result: "ok",
            });
            return out;
          } catch (e) {
            if (e instanceof HttpError) throw e;
            throw new HttpError(502, "The voice step failed. Check the selected model or window and try again.");
          } finally {
            busy.delete(ctx.owner);
          }
        })();
        entry = { hash, result };
        requests.set(key, entry);
        expireRequest(key);
      }
      const out = await entry.result;
      if (name !== "capture" && name !== "region" && name !== "pick" && name !== "refresh") return out;
      const { frameId, title, image, width, height } = current(ctx.owner, out);
      return { frameId, title, image, width, height } satisfies VoiceFrame;
    });
  }

  route("PUT", "key", secret, (ctx, body) => {
    store(ctx.user, voiceKeys[body.provider ?? "jev"], body.key, { secret: true });
    return status(ctx);
  });
  route("DELETE", "key", forget.extend({ provider: keyProvider }), (ctx, body) => {
    store(ctx.user, voiceKeys[body.provider ?? "jev"], "");
    return status(ctx);
  });
  route("POST", "windows", change, async () => ({ windows: await windows.list() }));
  function keep(owner: string, { frame, windowId, bounds }: {
    frame: Awaited<ReturnType<typeof windows.capture>>; windowId: string; bounds?: Frame["bounds"];
  }) {
    frames.delete(owner);
    if (frames.size >= 12) throw new HttpError(429, "Too many active windows. Wait a minute and try again.");
    const frameId = randomUUID();
    frames.set(owner, { ...frame, bounds, windowId, frameId, expires: Date.now() + frameLifetime });
    setTimeout(() => {
      if (frames.get(owner)?.frameId === frameId) frames.delete(owner);
    }, frameLifetime).unref();
    return frameId;
  }
  route("POST", "capture", capture, async ({ owner }, { windowId }) => {
    frames.delete(owner);
    return keep(owner, { windowId, frame: await windows.capture(windowId) });
  });
  route("POST", "pick", change, async ({ owner }) => {
    // A cancelled redraw keeps only the existing crop, with its original expiry.
    const previous = frames.get(owner);
    if (previous?.bounds && previous.expires > Date.now()) previous.approval = undefined;
    else frames.delete(owner);
    return keep(owner, await windows.pick());
  });
  route("POST", "region", crop, async ({ owner }, { frameId, region }) => {
    const frame = current(owner, frameId);
    frame.approval = undefined;
    if (frame.bounds || region.x + region.width > frame.width || region.y + region.height > frame.height) {
      throw new HttpError(400, "Draw one box inside the original window.");
    }
    const selected = await windows.region(frame.windowId, frame.stamp, region, frame.width, frame.height);
    current(owner, frameId);
    if (selected.windowId !== frame.windowId || selected.frame.stamp !== frame.stamp) throw stale();
    return keep(owner, selected);
  });
  route("POST", "inspect", inspect, async ({ owner, board }, body) => {
    const image = "image" in body ? body.image : current(owner, body.frameId).image;
    discardApproval(owner);
    return inspectPicture(board, body, body.text, image);
  });
  route("POST", "preview", preview, async ({ owner }, body): Promise<VoicePreview> => {
    const { provider, text } = body;
    const frame = "frameId" in body ? current(owner, body.frameId) : undefined;
    discardApproval(owner);
    const targets = "targets" in body ? body.targets ?? [] : [];
    const image = "image" in body ? body.image : frame?.image;
    const surface = frame ? "window" : "grid";
    const key = provider === "local" ? "" : providers[provider].key();
    if (provider !== "local" && !key) throw new HttpError(409, providers[provider].missing);
    const choice = provider === "local"
      ? localVoice(text, targets, surface)
      : await decide(provider, key, { text, targets, image, surface }, AbortSignal.timeout(15_000));
    if (!frame || !("x" in choice || choice.kind === "type")) return { choice };
    current(owner, frame.frameId);
    const approval = randomUUID();
    frame.approval = { id: approval, step: choice, expires: Date.now() + stepLifetime };
    return { choice, approval };
  });
  route("POST", "apply", apply, async ({ owner }, { approval }) => {
    const frame = frames.get(owner);
    if (!frame?.approval || frame.approval.id !== approval || frame.approval.expires <= Date.now() || frame.expires <= Date.now()) throw stale();
    frames.delete(owner);
    const { windowId, bounds } = frame;
    const identity = await windows.act(windowId, frame.stamp, frame.approval.step, bounds);
    if (!bounds || !identity) return { ok: true };
    const refreshId = randomUUID();
    checks.set(refreshId, { owner, windowId, bounds, identity, expires: Date.now() + refreshLifetime });
    setTimeout(() => checks.delete(refreshId), refreshLifetime).unref();
    return { ok: true, refreshId };
  });
  route("POST", "refresh", refresh, async ({ owner }, { refreshId }) => {
    const check = checks.get(refreshId);
    checks.delete(refreshId);
    if (!check || check.owner !== owner || check.expires <= Date.now()) throw stale();
    const { windowId, bounds, identity } = check;
    const frame = await windows.refresh(windowId, identity, bounds);
    return keep(owner, { frame, windowId, bounds });
  });
}
