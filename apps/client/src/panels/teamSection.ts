/** The one shared section is identified by the server, never by editable Grid data.
 * Only meeting messages cross the frame boundary. The account's bearer stays here. */
export const sectionPath = "/api/sections/50c55b41-fe24-4c38-a771-98170018857d";
export const teamRoute = "/grid/company/meetings";

export type Person = { name: string; picture?: string };
export type Attendee = Person & { id: string; clientId: string; cam: boolean; mic: boolean };
export type SectionSnapshot = {
  me: Person & { id: string };
  peers: Attendee[];
  lines: (Person & { id: string; at: number; text: string })[];
};

export function sectionRequest(request: unknown) {
  if (!request || typeof request !== "object") return null;
  const { id, path, data } = request as Record<string, unknown>;
  if (typeof id !== "number" || !Number.isSafeInteger(id)) return null;
  if (path === "/ticket") return { id, path: "/api/ws-ticket", json: { path: "/chat" } };
  if (path === "") return { id, path: sectionPath, json: undefined };
  if ((path !== "/presence" && path !== "/notes") || !data || typeof data !== "object" || Array.isArray(data)) return null;
  return { id, path: sectionPath + path, json: data };
}

export function teamStatus({me, peers}: SectionSnapshot, here?: string) {
  const own = peers.find(peer => peer.id === me.id);
  if (!own) return !peers.length ? "Room open" : peers.length === 1 ? peers[0].name + " is here" : peers.length + " in the room";
  const where = own.clientId === here ? "here" : "in another window";
  return "You're connected " + where + (peers.length > 1 ? " · " + peers.length + " people" : "");
}

export function teamPicture(src?: string) {
  return src?.startsWith("https://lh3.googleusercontent.com/") ? src : undefined;
}

// Match the postMessage parent check on the hosted meeting page.
export function localTeamWindow(origin: string) {
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
}

export function openTeamSection() {
  window.dispatchEvent(new Event("foundation:open-team-section"));
}
