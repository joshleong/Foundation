import { avatarKey, type AvatarChange, type UploaderEntry, type UploaderState } from "@foundation/protocol";
import { UploaderCard } from "../panels/UploaderView";

/**
 * Foundation's avatars on `#/design`, drawn by the card the grid uses (panels/UploaderView.tsx `UploaderCard`), in
 * its three parts: this server's avatars, shipping them with the app, and the history. At 560 and 400 wide: three
 * sets wired in with one character not shipped yet, one waiting for its stages, one for its Approve and one
 * leaving the app; New avatar open; nothing wired yet; and a server that can't ship (the desktop's install).
 * Nothing here reaches a server; the stills are stand-ins in a neutral grey.
 */

const still = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><g fill="gray"><circle cx="48" cy="40" r="20" fill-opacity=".55"/><rect x="28" y="64" width="40" height="40" rx="14" fill-opacity=".4"/></g></svg>')}`;
type Facts = Partial<Pick<UploaderEntry, "wired" | "approval" | "ready" | "onServer" | "shipped" | "why">>;
const entry = (name: string, set: string, form: "mesh" | "model", via: string, f: Facts = {}): UploaderEntry => ({
  id: `chr_${name.toLowerCase()}`,
  name,
  set,
  form,
  key: avatarKey({ form, set, name }),
  via,
  wired: true,
  approval: "approved",
  ready: true,
  onServer: true,
  shipped: true,
  ...f,
});
const ENTRIES: UploaderEntry[] = [
  entry("Aoi", "anime", "mesh", "Characters · Anime"),
  entry("Hana", "anime", "mesh", "Characters · Anime"),
  entry("Kiko", "anime", "mesh", "Characters · Anime", { shipped: false }),
  entry("Nova", "anime", "mesh", "Characters · Anime", { approval: "pending", ready: false, onServer: false, shipped: false, why: "finish its stages" }),
  entry("Mochi", "animals", "mesh", "Characters · Animals"),
  entry("Taro", "animals", "mesh", "Characters · Animals", { approval: "pending", onServer: false, shipped: false, why: "approve it" }),
  entry("Ember", "abstract", "model", "Characters · Abstract"),
  entry("Dot", "abstract", "mesh", "Characters · Abstract"),
  { ...entry("Quad", "abstract", "mesh", "Characters · Abstract", { wired: false, approval: "archived", onServer: false, why: "in main, but not on this server" }), via: undefined },
];
const T = Date.UTC(2026, 11, 5, 9, 0);
const HISTORY: AvatarChange[] = [
  { at: T, what: "added", name: "Kiko", character: "chr_kiko", by: "Ada", byKind: "person", detail: "approved" },
  { at: T - 40 * 60_000, what: "archived", name: "Quad", character: "chr_quad", by: "Josh", byKind: "person", detail: "its wire into Foundation avatars was taken off" },
  { at: T - 3 * 3600_000, what: "shipped", name: "+Dot, Ember", by: "the system", byKind: "system", detail: "8 avatars into the app's starter set, on the timer Josh set (ccab7a1)" },
  { at: T - 26 * 3600_000, what: "back", name: "Mochi", character: "chr_mochi", by: "Josh", byKind: "person", detail: "it was wired into Foundation avatars again" },
];
const on = ENTRIES.filter((e) => e.onServer);
const full: UploaderState = {
  entries: ENTRIES,
  server: { count: on.length + 1, unwired: [{ id: "chr_sage", name: "Sage", form: "mesh", shipped: true }] },
  history: HISTORY,
  inMain: ENTRIES.filter((e) => e.shipped).map((e) => e.key),
  every: 86_400_000,
  everyBy: "Josh",
  nextAt: Date.UTC(2026, 11, 6, 9, 0),
  target: "joshleong/Foundation · main",
  last: { at: T - 3 * 3600_000, outcome: "pushed", text: "Shipped 8 avatars with the app: joshleong/Foundation · main (+Dot, Ember).", commit: "ccab7a1f00", by: "Josh", how: "timer" },
};
const stills = Object.fromEntries([...ENTRIES.map((e) => [e.id, still]), ["chr_sage", still]]);
const SERVER = "localhost:4410";

function Frame({ w, h, children }: { w: number; h: number; children: React.ReactNode }) {
  return (
    <div className="frame-card panel-card kind-uploader" style={{ width: w, height: h, position: "relative", borderRadius: "var(--radius-card)", background: "var(--color-raise)", boxShadow: "var(--shadow-sheet), 0 0 0 1px var(--color-line)" }}>
      {children}
    </div>
  );
}

const none = async () => null;

export function UploaderDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-6)", alignItems: "flex-start" }} data-design-uploader>
      <Frame w={560} h={1280}>
        <UploaderCard state={full} viewer={false} server={SERVER} stills={stills} onNewAvatar={none} />
      </Frame>
      <Frame w={400} h={1280}>
        <UploaderCard state={full} viewer={false} server={SERVER} stills={stills} onNewAvatar={none} newOpen />
      </Frame>
      <Frame w={400} h={620}>
        <UploaderCard state={{ entries: [], server: { count: 0, unwired: [] }, history: [], inMain: [], target: "joshleong/Foundation · main" }} viewer={false} server={SERVER} onNewAvatar={none} />
      </Frame>
      <Frame w={400} h={760}>
        <UploaderCard
          state={{ entries: ENTRIES.slice(0, 2), server: { count: 2, unwired: [] }, history: HISTORY.slice(0, 1), inMain: ENTRIES.slice(0, 2).map((e) => e.key), cannot: "Only a Foundation server started from a checkout of its code can ship. This one runs from its install: what the app ships arrives here when its server starts." }}
          viewer={false}
          server="foundation.local:4410"
          stills={stills}
          onNewAvatar={none}
        />
      </Frame>
    </div>
  );
}
