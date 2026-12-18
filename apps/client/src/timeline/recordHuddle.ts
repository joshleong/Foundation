import * as Y from "yjs";
import { boardMaps, type CursorSample } from "@foundation/protocol";
import type { HuddleRoom, RoomView } from "../lib/huddle";
import { activeBoard, onBoardChange } from "../sync/board";
import { toast } from "../state/ui";
import { checkpoint, deviceScope, type Action, type DeviceSession } from "./deviceHistory";

// The shared server's Save action publishes a transcript. This take is independent of it.
// Subscribe only after an authenticated welcome, never for watchers or channel/private calls.
export function recordHuddle(room: HuddleRoom, media: boolean, status: (value: RoomView["deviceHistory"]) => void) {
  const board = activeBoard(), scope = deviceScope(room.board);
  const initial = room.snapshot();
  if (!scope || !board || !room.sending || initial.status !== "live" || board.isReadOnly ||
    board.user.id !== initial.userId || !room.meta.liveOnly || room.board === "chat") return;
  const doc = board.doc, card = boardMaps(doc).objects.get(room.huddleId);
  if (card?.kind !== "panel" || card.panel !== "huddle" || !card.sectionId ||
    card.home === "chat" || card.meeting?.private || card.meeting?.teamSection) return;
  const start = Date.now(), zero = performance.now();
  const time = () => start + Math.round(performance.now() - zero);
  const s: DeviceSession = {
    id: "device_" + crypto.randomUUID(), scope, huddle_id: room.huddleId, board_id: room.board,
    sectionId: card.sectionId, name: card.name, owner: board.user.name, people: [board.user.name],
    started_at: start, ended_at: start, lines: [], agents: [], changes: 0, clips: 0,
  };
  const base = Y.encodeStateAsUpdate(doc);
  let pending: Action[] = [{ kind: "base", bytes: base, at: start }];
  let seq = 0, total = base.length, done = false, failed = false;
  let pinned = "", lastScene = 0;
  let queued: ReturnType<typeof setTimeout> | undefined;
  const videos = new Map<boolean, { rec: MediaRecorder; tracks: MediaStreamTrack[] }>();
  const lineIds = new Set<string>();
  const event = (type: string, by = s.owner) => pending.push({ kind: "event", type, by, at: time() });
  const notify = () => window.dispatchEvent(new CustomEvent("foundation:huddle-saved", { detail: { board: room.board } }));
  function flush(final = false) {
    if (failed || (!pending.length && !final)) return;
    s.ended_at = Math.max(s.ended_at, time());
    if (final) s.finished = true;
    const batch = pending;
    pending = [];
    void checkpoint({ ...s, lines: [...s.lines], people: [...s.people], agents: [...s.agents] }, seq++, batch)
      .then(() => {
        if (final) notify();
        else if (!done) status(videos.size ? "media" : "actions");
      })
      .catch(() => {
        if (failed) return;
        failed = true;
        stop();
        toast("Couldn’t save this Huddle on this device. Check available storage.", "bad");
      });
  }
  function fits(bytes: number) {
    total += bytes;
    if (total < 512 * 1024 * 1024) return true;
    if (!s.partial) toast("This device recording reached 512 MB. The call is still live.", "warn");
    s.partial = "Device recording size limit";
    stop();
    return false;
  }
  function update(bytes: Uint8Array) {
    if (done || !fits(bytes.length)) return;
    pending.push({ kind: "update", at: time(), bytes });
    s.changes++;
  }
  function scene(force = false) {
    if (done) return;
    const at = time();
    // Keep transitions and trailing coordinates even during a very short out-and-back drag.
    if (!force && at - lastScene < 67) {
      queued ??= setTimeout(() => { queued = undefined; scene(true); }, 67);
      return;
    }
    const v = room.snapshot();
    const who: CursorSample["who"] = [];
    const face = (id: string | undefined, n: string, agent = false) => {
      const p = id && room.portalOf(id);
      if (p) {
        const { mode, ...xy } = p;
        who.push({ n, ...xy, portal: mode, ...(agent ? { a: 1 as const } : {}) });
      }
    };
    face(v.you, s.owner);
    for (const p of v.peers) if (p.sending && !p.noRec) face(p.id, p.name);
    for (const a of v.agents) face("agent:" + a.name, a.name, true);
    if (v.cad) who.push({ n: s.owner, cad: v.cad });
    const next = JSON.stringify(who);
    if (next === pinned) return;
    pinned = next;
    lastScene = at;
    pending.push({ at, kind: "scene", who });
  }
  function record(stream: MediaStream | null, screen: boolean) {
    if (!media || done) return;
    const tracks = stream?.getTracks().filter(t => t.readyState === "live") ?? [];
    const prev = videos.get(screen);
    if (prev && tracks.some(t => t.enabled) && prev.tracks.length === tracks.length && tracks.every(t => prev.tracks.includes(t))) return;
    if (prev) {
      videos.delete(screen);
      if (prev.rec.state !== "inactive") prev.rec.stop();
    }
    if (!tracks.length || !tracks.some(t => t.enabled)) return;
    const error = () => {
      if (!s.partial) toast("Media recording unavailable. Your notes and Grid changes are still being saved.", "warn");
      s.partial = "Some media unavailable";
    };
    try {
      const mimeType = (tracks.some(t => t.kind === "video")
        ? ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"] : ["audio/webm", "audio/mp4"])
        .find(type => MediaRecorder.isTypeSupported(type));
      // Same local tracks as the sender. Muting a track also mutes it here. Never clone it
      // or record remote participants. Save small chunks instead of retaining an hour of media.
      const rec = new MediaRecorder(new MediaStream(tracks), { mimeType, videoBitsPerSecond: screen ? 1200000 : 700000 });
      const clip = crypto.randomUUID();
      let at = time(), first = true;
      rec.ondataavailable = ({ data }) => {
        if (!data.size || failed || !fits(data.size)) return;
        if (first) s.clips++;
        first = false;
        const end = time();
        pending.push({ at, end, kind: "media", clip, screen, bytes: data });
        at = end;
        flush(done);
      };
      rec.onerror = () => {
        if (videos.get(screen)?.rec === rec) videos.delete(screen);
        if (!done && !videos.size) status("actions");
        error();
      };
      rec.start(3000);
      videos.set(screen, { rec, tracks });
    } catch { error(); }
  }
  let last: RoomView | undefined;
  function sample() {
    if (done) return;
    const v = room.snapshot();
    if (v.status === "closed" || v.status === "error" || v.ended || v.noRec) return stop();
    if (v.status !== "live") return;
    if (last?.muted !== v.muted) event(v.muted ? "mic-off" : "mic-on");
    if (last?.camOff !== v.camOff) event(v.camOff ? "camera-off" : "camera-on");
    if (!!last?.screen !== !!v.screen) event(v.screen ? "share-start" : "share-stop");
    if (v.agents !== last?.agents) {
      for (const a of v.agents) if (!last?.agents.some(b => b.name === a.name)) {
        if (!s.agents.includes(a.name)) s.agents.push(a.name);
        event("agent-in", a.name);
      }
      for (const a of last?.agents ?? []) if (!v.agents.some(b => b.name === a.name)) event("agent-out", a.name);
    }
    for (const p of v.peers) if (p.sending && !p.noRec && !last?.peers.some(q => q.id === p.id && q.sending)) {
      if (!s.people.includes(p.name)) s.people.push(p.name);
      event("join", p.name);
    }
    for (const p of last?.peers ?? []) if (p.sending && !p.noRec && !v.peers.some(q => q.id === p.id && q.sending)) event("leave", p.name);
    if (v.lines !== last?.lines) for (const l of v.lines) {
      if (lineIds.has(l.id) || (l.source !== "agent" && (!v.you || l.peerId !== v.you))) continue;
      lineIds.add(l.id);
      s.lines.push({ id: l.id, text: l.text, source: l.source, speaker: l.speaker, cardId: l.cardId, at: time() });
      event(l.source, l.speaker);
    }
    if (v.local !== last?.local || last?.camOff !== v.camOff || last.muted !== v.muted) record(v.local, false);
    if (v.screen !== last?.screen) record(v.screen, true);
    last = v;
    scene(true);
  }
  const off = room.subscribe(sample);
  const offPortal = room.onPortal(() => scene());
  const offBoard = onBoardChange(() => {
    if (activeBoard() !== board || scope !== deviceScope(room.board)) {
      s.partial = "Grid changed";
      stop();
    }
  });
  doc.on("update", update);
  const tick = setInterval(() => flush(), 1500);
  function stop() {
    if (done) return;
    scene(true);
    done = true;
    off(); offPortal(); offBoard();
    status(undefined);
    doc.off("update", update);
    clearInterval(tick);
    clearTimeout(queued);
    for (const { rec } of videos.values()) if (rec.state !== "inactive") rec.stop();
    videos.clear();
    event("leave");
    flush(true);
  }
  event("join");
  sample();
  flush();
  return { stop, capturePosition() { scene(true); }, saved(id: string) { s.sharedId = id; flush(done); } };
}
