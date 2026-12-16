/**
 * A call's devices (lib/media.ts), on a fake `navigator.mediaDevices`: a computer without a
 * camera still gets its microphone (and the camera is never asked for, since asking for an absent
 * one fails the whole request before any prompt); a refusal isn't asked again for the device that
 * was refused; a busy camera keeps the microphone; a remembered device that's gone falls back to
 * the default; and each refusal is said in words a person can act on.
 */
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { deviceError, loadChoice, openLocal, openOne, saveChoice } from "../src/lib/media";

type Fail = { audio?: string; video?: string; both?: string };
interface Fake {
  calls: MediaStreamConstraints[];
}

function track(kind: "audio" | "video", deviceId = `${kind}-1`) {
  return { kind, label: `${kind} device`, readyState: "live", enabled: true, stop() {}, getSettings: () => ({ deviceId }) } as unknown as MediaStreamTrack;
}

function fake(opts: { mics?: number; cams?: number; fail?: Fail; perms?: Record<string, PermissionState> }): Fake {
  const f: Fake = { calls: [] };
  const devices = [...Array(opts.mics ?? 1)].map((_, i) => ({ kind: "audioinput", deviceId: `a${i}`, label: "" })).concat([...Array(opts.cams ?? 1)].map((_, i) => ({ kind: "videoinput", deviceId: `v${i}`, label: "" })));
  const g = globalThis as unknown as { navigator: unknown; MediaStream: unknown };
  g.MediaStream = class {
    constructor(private t: MediaStreamTrack[] = []) {}
    addTrack(t: MediaStreamTrack) { this.t.push(t); }
    removeTrack(t: MediaStreamTrack) { this.t = this.t.filter(track => track !== t); }
    getTracks() {
      return [...this.t];
    }
    getAudioTracks() {
      return this.t.filter((x) => x.kind === "audio");
    }
    getVideoTracks() {
      return this.t.filter((x) => x.kind === "video");
    }
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        enumerateDevices: async () => devices,
        getUserMedia: async (c: MediaStreamConstraints) => {
          f.calls.push(c);
          const fail = c.audio && c.video ? (opts.fail?.both ?? opts.fail?.audio ?? opts.fail?.video) : c.audio ? opts.fail?.audio : opts.fail?.video;
          if (fail) throw Object.assign(new Error(fail), { name: fail });
          const id = (k: boolean | MediaTrackConstraints | undefined) => ((k as MediaTrackConstraints)?.deviceId as { exact?: string; ideal?: string })?.exact ?? ((k as MediaTrackConstraints)?.deviceId as { ideal?: string })?.ideal;
          const ts = [...(c.audio ? [track("audio", id(c.audio) ?? "a0")] : []), ...(c.video ? [track("video", id(c.video) ?? "v0")] : [])];
          return new (g.MediaStream as new (t: MediaStreamTrack[]) => MediaStream)(ts);
        },
      },
      permissions: { query: async ({ name }: { name: string }) => ({ state: opts.perms?.[name] ?? "prompt" }) },
    },
  });
  return f;
}

function deviceStorage() {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  } });
}

test("pre-join settings remember the two inputs without opening either one", async () => {
  deviceStorage();
  const f = fake({ mics: 2, cams: 2 });
  saveChoice({ mic: "a1" });
  saveChoice({ cam: "v1" });
  assert.equal(f.calls.length, 0);
  const r = await openLocal({ mic: true, cam: true });
  assert.equal(r.mic.deviceId, "a1");
  assert.equal(r.cam.deviceId, "v1");
  const quiet = await openLocal({ mic: false, cam: false });
  assert.equal(quiet.tracks.length, 0);
  assert.equal(f.calls.length, 1);
});

// HuddleRoom's device controls need neither the Vite worklet URL nor a server.
register("data:text/javascript," + encodeURIComponent(`
    export async function load(url, ctx, next) {
      if (url.endsWith("/src/lib/api.ts")) return { format: "module", shortCircuit: true,
        source: "export class ApiError extends Error {}; export const api = async () => ({ sessions: [] }), openSocket = async (path, query) => new WebSocket(path, query), uploadFile = null, fetchFile = null" };
      if (url.endsWith("meeting-pcm.js?url")) return { format: "module", shortCircuit: true, source: "export default ''" };
      return next(url, ctx);
    }
  `), import.meta.url);

async function deviceRoom(liveOnly = false, sending = true) {
  const { HuddleRoom } = await import("../src/lib/huddle");
  return new HuddleRoom("company", "test", sending, { name: "Ada Test" }, { liveOnly });
}

async function sharedRoom(t: TestContext, sending = true) {
  deviceStorage();
  const devices = fake({});
  const room = await deviceRoom(true, sending);
  const sockets: Socket[] = [];
  const connections: Peer[] = [];
  class Peer {
    closed = false;
    tracks: MediaStreamTrack[] = [];
    constructor() { connections.push(this); }
    addTrack(track: MediaStreamTrack) { this.tracks.push(track); }
    addTransceiver() {}
    close() { this.closed = true; }
  }
  class Socket {
    static OPEN = 1;
    readyState = 1;
    sent: unknown[] = [];
    onclose!: (e: { code: number }) => void;
    onmessage!: (e: { data: string }) => void;
    constructor(_path: string, readonly query: string) { sockets.push(this); }
    send(data: string) { this.sent.push(JSON.parse(data)); }
    receive(m: unknown) { this.onmessage({ data: JSON.stringify(m) }); }
    welcome(you: string, extra = {}) { this.receive({ t: "welcome", you, ice: [], peers: [], ...extra }); }
    close(code = 1006) { this.readyState = 3; this.onclose({ code }); }
  }
  const original = { WebSocket: globalThis.WebSocket, RTCPeerConnection: globalThis.RTCPeerConnection, window: globalThis.window };
  t.after(() => { room.stop(); Object.assign(globalThis, original); });
  Object.assign(globalThis, { WebSocket: Socket, RTCPeerConnection: Peer, window: new EventTarget() });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const tick = async (ms: number) => { t.mock.timers.tick(ms); await Promise.resolve(); };
  return { room, devices, sockets, connections, tick };
}

const peer = { id: "remote", userId: "ada", name: "Ada", sending: true, color: "blue" };
const renewable = { rotateAfterMs: 235_000, userId: "ada", peers: [peer] };

test("a shared Grid reconnects with the same inputs, mute and portal, then releases them on denial", async (t) => {
  const { room, devices, sockets } = await sharedRoom(t);
  await room.start({ devices: { mic: true, cam: true, transcription: "off" } });
  sockets[0].welcome("first");
  const local = room.snapshot().local!;
  let stopped = false;
  local.getVideoTracks()[0].stop = () => { stopped = true; };
  const position = { mode: "pin", x: 320, y: 100 } as const;
  room.setMuted(true);
  room.setPortal(position);
  sockets[0].close();
  assert.equal(room.snapshot().status, "connecting");
  t.mock.timers.tick(500);
  await Promise.resolve();
  sockets[1].welcome("next");
  assert.equal(room.snapshot().status, "live");
  assert.equal(room.snapshot().local, local);
  assert.equal(devices.calls.length, 1);
  assert.equal(stopped, false);
  assert.deepEqual(sockets[1].sent, [
    { t: "state", sending: true, muted: true, camOff: false },
    { t: "portal", position },
  ]);
  sockets[1].close(4403);
  t.mock.timers.tick(30_000);
  assert.equal(sockets.length, 2);
  assert.equal(room.snapshot().status, "error");
  assert.equal(stopped, true);
});

test("a scheduled handoff retains WebRTC, notes, portal and camera settings, and prunes absent peers", async (t) => {
  const { room, devices, sockets, connections, tick } = await sharedRoom(t);
  await room.start({ devices: { mic: false, cam: false, transcription: "off" } });
  sockets[0].welcome("me", renewable);
  sockets[0].receive({ ...peer, t: "peer-joined", id: "observer", sending: false });
  assert.equal(devices.calls.length, 0);
  await room.retryDevice("cam");
  assert.equal(devices.calls.length, 1);
  assert.deepEqual(connections.map((p) => p.tracks.length), [1, 1]);
  const local = room.snapshot().local;
  room.setPortal({ mode: "pin", x: 40, y: 15 });
  sockets[0].receive({ t: "line", line: { id: "one", text: "Live" } });
  await tick(235_000);
  assert.equal(sockets.length, 2);
  assert.equal(sockets[0].readyState, 1);
  assert.match(sockets[0].query, /&instance=[a-f0-9-]{36}$/);
  assert.equal(sockets[0].query, sockets[1].query);
  sockets[0].close(4411);
  sockets[1].welcome("me", { ...renewable, resumed: true });
  assert.equal(room.snapshot().status, "live");
  assert.equal(room.snapshot().userId, "ada");
  assert.equal(room.snapshot().peers[0].userId, "ada");
  assert.equal(room.snapshot().local, local);
  assert.equal(room.snapshot().lines[0].id, "one");
  assert.equal(room.portalOf()?.mode, "pin");
  assert.deepEqual(connections.map((p) => p.closed), [false, true]);
  assert.equal(room.snapshot().peers.length, 1);
  assert.equal(devices.calls.length, 1);
  await tick(235_000);
  sockets[2].welcome("me", { ...renewable, resumed: true });
  assert.equal(sockets[1].readyState, 3);
  assert.equal(connections.length, 2);
  room.stop();
  assert.deepEqual(sockets[2].sent.at(-1), { t: "leave" });
  assert.equal(connections[0].closed, true);
});

const leased = { ...renewable, leaseAfterMs: 45_000 };

test("an open but silent socket renews its seat before expiry and keeps the same camera and WebRTC", async (t) => {
  const { room, sockets, devices, connections, tick } = await sharedRoom(t);
  await room.start({ devices: { mic: true, cam: true } });
  sockets[0].welcome("me", leased);
  const local = room.snapshot().local;
  for (let i = 0; i < 3; i++) {
    await tick(25_000);
    sockets[0].receive({ t: "lease" });
  }
  await tick(30_000);
  sockets[0].receive({ t: "line", line: { id: "one", text: "Notes" } });
  await tick(14_999);
  assert.equal(sockets.length, 1);
  await tick(1);
  assert.equal(sockets.length, 2);
  assert.equal(sockets[0].readyState, 1);
  assert.equal(sockets[0].query, sockets[1].query);
  sockets[1].welcome("me", { ...leased, resumed: true });
  await tick(25_000);
  sockets[0].receive({ t: "lease" }); // Too late to extend the new seat.
  assert.equal(sockets[0].readyState, 3);
  assert.equal(room.snapshot().status, "live");
  assert.equal(room.snapshot().local, local);
  assert.equal(room.snapshot().lines[0].id, "one");
  assert.equal(devices.calls.length, 1);
  assert.deepEqual(connections.map((p) => p.closed), [false]);
  await tick(20_000);
  assert.equal(sockets.length, 3);
  room.stop();
  await tick(300_000);
  assert.equal(room.snapshot().status, "closed");
  assert.equal(sockets.length, 3);
});

test("a silent seat releases media after failed renewals even when its original socket stays open", async (t) => {
  const { room, sockets, connections, tick } = await sharedRoom(t);
  await room.start({ devices: { mic: true, cam: true } });
  sockets[0].welcome("me", leased);
  await tick(45_000);
  assert.equal(sockets.length, 2);
  sockets[1].close();
  await tick(5_000);
  sockets[2].receive({ t: "lease" }); // A pending socket cannot confirm the current seat.
  await tick(14_999);
  assert.equal(connections[0].closed, false);
  await tick(1);
  assert.equal(connections[0].closed, true);
  assert.equal(room.snapshot().local, null);
  assert.equal(room.snapshot().status, "error");
  assert.ok(sockets.every(s => s.readyState === 3));
  await tick(300_000);
  assert.equal(sockets.length, 3);
});

test("legacy, malformed and unsolicited lease messages cannot schedule a handoff", async (t) => {
  const { room, sockets, tick } = await sharedRoom(t, false);
  await room.start();
  sockets[0].welcome("viewer", renewable);
  sockets[0].receive({ t: "lease" });
  await tick(235_000);
  assert.equal(sockets.length, 2);
  sockets[1].welcome("viewer", { ...renewable, resumed: true, leaseAfterMs: 1 });
  await tick(60_000);
  assert.equal(sockets.length, 2);
  sockets[1].close();
  await tick(500);
  sockets[2].welcome("viewer", { userId: "ada", leaseAfterMs: 45_000, rotateAfterMs: 2 ** 31 });
  sockets[2].receive({ t: "lease" });
  await tick(75_000);
  assert.equal(sockets.length, 3);
  assert.equal(room.snapshot().status, "live");
});

test("a viewer renews with no device requests and a fresh seat drops stale WebRTC peers", async (t) => {
  const { room, devices, sockets, connections, tick } = await sharedRoom(t, false);
  await room.start();
  sockets[0].welcome("viewer", renewable);
  await tick(235_000);
  assert.match(sockets[1].query, /^send=0&/);
  sockets[1].welcome("viewer", { ...renewable, resumed: true });
  assert.equal(connections.length, 1);
  sockets[1].close();
  await tick(500);
  sockets[2].welcome("new", { ...renewable, resumed: false });
  assert.deepEqual(connections.map((p) => p.closed), [true, false]);
  assert.equal(devices.calls.length, 0);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(connections[1].closed, true);
});

for (const reason of ["signout", "denied", "lost"] as const) {
  test(`a pending handoff cannot keep media after ${reason}`, async (t) => {
    const { room, sockets, connections, tick } = await sharedRoom(t);
    await room.start({ devices: { mic: true, cam: true, transcription: "off" } });
    sockets[0].welcome("me", renewable);
    await tick(235_000);
    if (reason === "signout") window.dispatchEvent(new Event("foundation-signout"));
    if (reason === "denied") sockets[1].close(4403);
    if (reason === "lost") sockets[0].close();
    await tick(6_000);
    sockets[1].welcome("me", { ...renewable, resumed: true });
    await tick(300_000);
    assert.equal(sockets.length, 2);
    assert.equal(room.snapshot().local, null);
    assert.equal(room.snapshot().peers.length, 0);
    assert.equal(connections[0].closed, true);
    assert.ok(sockets.every((s) => s.readyState === 3));
  });
}

test("shared helpers use only local natural voices and stop pending speech on leave", async (t) => {
  const { room, sockets } = await sharedRoom(t);
  room.meta.sharedHelpers = true;
  await room.start({ devices: { mic: false, cam: false, transcription: "off" } });
  sockets[0].welcome("me", renewable);
  const original = globalThis.SpeechSynthesisUtterance;
  t.after(() => { globalThis.SpeechSynthesisUtterance = original; });
  Object.assign(globalThis, { SpeechSynthesisUtterance: class { constructor(readonly text: string) {} } });
  const local = { name: "Natural", localService: true, lang: "en-US" };
  const spoken: SpeechSynthesisUtterance[] = [];
  let stopped = false;
  Object.assign(window, { speechSynthesis: {
    getVoices: () => [{ ...local, localService: false }, local],
    speak: (line: SpeechSynthesisUtterance) => spoken.push(line),
    cancel: () => { stopped = true; },
  } });
  await room.inviteAgent("Sage");
  assert.deepEqual(sockets[0].sent.at(-1), { t: "invite-helper", name: "Sage" });
  sockets[0].receive({ t: "agent-says", name: "Sage", text: "A local response" });
  sockets[0].receive({ t: "agent-says", name: "Piper", text: "Next in line" });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].voice, local);
  room.stop();
  spoken[0].onend?.call(spoken[0], {} as SpeechSynthesisEvent);
  await Promise.resolve();
  assert.equal(stopped, true);
  assert.equal(spoken.length, 1);
  await assert.rejects(room.inviteAgent("Piper"));
});

test("a live switch preserves mute, stops the previous track and keeps good inputs after failure", async () => {
  deviceStorage();
  const fault: Fail = {};
  fake({ mics: 2, cams: 2, fail: fault });
  const room = await deviceRoom();
  room.setMuted(true);
  room.setCamOff(true);
  await room.useDevice("mic", "a0");
  await room.useDevice("cam", "v0");
  const old = room.snapshot().local!.getAudioTracks()[0];
  let stopped = false;
  old.stop = () => { stopped = true; };
  await room.useDevice("mic", "a1");
  assert.ok(stopped);
  const current = room.snapshot().local!;
  assert.equal(current.getAudioTracks().length, 1);
  assert.equal(current.getAudioTracks()[0].enabled, false);
  assert.equal(current.getVideoTracks()[0].enabled, false);
  assert.equal(room.snapshot().muted, true);
  assert.equal(room.snapshot().camOff, true);
  fault.audio = "NotReadableError";
  fault.video = "NotAllowedError";
  await room.useDevice("mic", "a0");
  await room.useDevice("cam", "v1");
  assert.equal(room.snapshot().local, current);
  assert.equal(room.snapshot().mic.state, "on");
  assert.equal(room.snapshot().cam.state, "on");
  assert.match(room.snapshot().mic.message!, /Still using/);
  assert.deepEqual(loadChoice(), { mic: "a1", cam: "v0" });
});

test("both devices: one request, so one prompt", async () => {
  const f = fake({});
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(f.calls.length, 1);
  assert.ok(f.calls[0].audio && f.calls[0].video);
  assert.equal(r.mic.state, "on");
  assert.equal(r.cam.state, "on");
  assert.equal(r.tracks.length, 2);
});

test("no camera: the microphone alone is asked for, and the call has it", async () => {
  const f = fake({ cams: 0 });
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].video, undefined, "an absent camera is never asked for");
  assert.equal(r.mic.state, "on");
  assert.equal(r.cam.state, "none");
  assert.deepEqual(r.tracks.map((t) => t.kind), ["audio"]);
});

test("a camera the browser can't find after all: tried one at a time, the microphone kept", async () => {
  const f = fake({ fail: { both: "NotFoundError", video: "NotFoundError" } });
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(f.calls.length, 3);
  assert.equal(r.mic.state, "on");
  assert.equal(r.cam.state, "none");
});

test("a camera another app holds: the microphone kept, the camera said busy", async () => {
  fake({ fail: { both: "NotReadableError", video: "NotReadableError" } });
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(r.mic.state, "on");
  assert.equal(r.cam.state, "busy");
});

test("refused: not asked again for what was just refused; a device still allowed is opened", async () => {
  const f = fake({ fail: { both: "NotAllowedError", video: "NotAllowedError" }, perms: { microphone: "granted", camera: "denied" } });
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(f.calls.length, 2, "the joint request, then the microphone alone");
  assert.ok(f.calls[1].audio && !f.calls[1].video);
  assert.equal(r.mic.state, "on");
  assert.equal(r.cam.state, "blocked");
});

test("refused outright: nothing asked again, both blocked", async () => {
  const f = fake({ fail: { both: "NotAllowedError" } });
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(f.calls.length, 1);
  assert.equal(r.mic.state, "blocked");
  assert.equal(r.cam.state, "blocked");
  assert.equal(r.tracks.length, 0);
});

test("a remembered microphone that's gone: the default one instead", async () => {
  let n = 0;
  fake({});
  const md = (globalThis as unknown as { navigator: { mediaDevices: { getUserMedia(c: MediaStreamConstraints): Promise<MediaStream> } } }).navigator.mediaDevices;
  const orig = md.getUserMedia;
  md.getUserMedia = async (c) => {
    if (n++ === 0) throw Object.assign(new Error("gone"), { name: "OverconstrainedError" });
    return orig(c);
  };
  const r = await openOne("mic", "unplugged");
  assert.equal(r.state.state, "on");
  assert.equal(n, 2);
});

test("a device chosen by name that's gone is not swapped for another", async () => {
  fake({ fail: { audio: "OverconstrainedError" } });
  const r = await openOne("mic", "unplugged", true);
  assert.equal(r.track, null);
  assert.equal(r.state.state, "none");
});

test("no devices reachable (not a secure page): said, not thrown", async () => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  const r = await openLocal({ mic: true, cam: true }, {});
  assert.equal(r.mic.state, "unavailable");
  assert.equal(r.cam.state, "unavailable");
  assert.equal(r.tracks.length, 0);
});

test("refusals in words a person can act on", () => {
  assert.equal(deviceError("mic", { name: "NotAllowedError" }).state, "blocked");
  assert.match(deviceError("mic", { name: "NotAllowedError" }).message!, /Privacy › Microphone/);
  assert.equal(deviceError("cam", { name: "NotFoundError" }).state, "none");
  assert.equal(deviceError("cam", { name: "NotReadableError" }).state, "busy");
  assert.equal(deviceError("cam", new Error("odd")).state, "error");
});
