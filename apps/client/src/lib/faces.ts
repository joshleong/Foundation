/**
 * Everyone's face on this server (server `profile.ts` faces; 2026-12-12, Josh: "people notes that are associated with
 * their identity and profile picture"): a person's name, colour and photo, asked once and again every few minutes, so
 * a note's byline, a card's who-put-it-here and the timeline can draw the person and not only their name. Who someone
 * is stays the server's to say (a card's `placed`, an event's actor); this only draws them.
 */

import { useSyncExternalStore } from "react";
import { api } from "./api";

export interface Face {
  id: string;
  name: string;
  color: string;
  photo?: string;
}

const AGAIN_MS = 5 * 60_000;
let byId = new Map<string, Face>();
let byName = new Map<string, Face>();
let asked = 0;
let asking: Promise<void> | null = null;
const subs = new Set<() => void>();

function ask() {
  if (asking || Date.now() - asked < AGAIN_MS) return;
  asked = Date.now();
  asking = api<{ faces: Face[] }>("/api/faces")
    .then((r) => {
      byId = new Map(r.faces.map((f) => [f.id, f]));
      byName = new Map(r.faces.map((f) => [f.name.toLowerCase(), f]));
      subs.forEach((f) => f());
    })
    .catch(() => {})
    .finally(() => (asking = null));
}

/** a person's face by their id, else by the name a record carries (an older event, a note) */
export function faceOf(id?: string | null, name?: string | null): Face | null {
  ask();
  return (id ? byId.get(id) : undefined) ?? (name ? byName.get(name.toLowerCase()) : undefined) ?? null;
}

export function useFace(id?: string | null, name?: string | null): Face | null {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => faceOf(id, name),
  );
}

/** a photo just changed here (the profile card): ask again now */
export function refreshFaces() {
  asked = 0;
  ask();
}
