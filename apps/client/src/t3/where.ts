/** Whose T3 a window can have (lib/t3.ts): the server's, the desktop app's own, or none. */
import { isLocalServer } from "../server/model";

export type T3Where = "server" | "app" | null;
/** what the server says of itself decides for one on this computer; a server elsewhere never has this computer's T3 */
export const t3Where = (caps: { loaded: boolean; local: { t3: boolean } }, app: boolean, server: string): T3Where =>
  app && (!isLocalServer(server) || (caps.loaded && !caps.local.t3)) ? "app" : caps.local.t3 ? "server" : null;
