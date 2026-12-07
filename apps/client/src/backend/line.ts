/**
 * Which line this build is. One tree holds two apps:
 *
 *  - **Foundation** (the default): the page talks to Foundation's own server (apps/server), by cookie
 *    or bearer (lib/api.ts). The desktop shell is apps/client/src-tauri, which carries that server
 *    and updates itself from the release feed.
 *  - **Foundation Beta** (`VITE_BACKEND=flowform`, set by `.env.beta`): the page talks only to
 *    flowform-server, through the Rust side of apps/beta/src-tauri (src/backend, src/flowform).
 *    What has no flowform-server backend yet is grayed out, "To be implemented", and updates are off.
 *
 * Read once, at load. Tests of the Beta line import `test/flowform-line.ts` first, which sets it.
 */
const fromVite = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BACKEND;
const fromNode = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITE_BACKEND;

export const FLOWFORM = (fromVite ?? fromNode) === "flowform";
