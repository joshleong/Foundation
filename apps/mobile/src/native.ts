/**
 * The phone's native side, as the shell sees it. Three things the web cannot do for itself: ask an http server
 * on the LAN what it is (the app's page is a secure origin, and no server lists it for CORS), open the server's
 * page in this webview, and learn why it came back. In a browser (the simulator) there is no native side: the
 * check is a plain fetch, and nothing opens.
 */

import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Invitation } from "./invitation.ts";
import type { Answer } from "./server.ts";

/** why the webview came back from a server: the person's press on the edge control, or a sign-in the server refused */
export interface Returned {
  address: string;
  says: string | null;
}

export interface Native {
  /** false in a browser: the simulator shows the shell and checks a server, and cannot open one */
  readonly opens: boolean;
  check(origin: string): Promise<Answer>;
  open(origin: string, invitation: Invitation | null): Promise<void>;
  returned(): Promise<Returned | null>;
}

// the native side answers once and forgets; the page asks once per load, however often the shell mounts
let came: Promise<Returned | null> | undefined;

const phone: Native = {
  opens: true,
  check: async (origin) => {
    try {
      return await invoke<Answer>("check_server", { address: origin });
    } catch (e) {
      return { failed: e === "not-private" ? "not-private" : "unreachable" };
    }
  },
  open: (origin, invitation) => invoke("open_foundation", { address: origin, invitation }),
  returned: () => (came ??= invoke<Returned | null>("take_return")),
};

const browser: Native = {
  opens: false,
  check: async (origin) => {
    try {
      const r = await fetch(`${origin}/api/server`, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(6000), headers: { accept: "application/json" } });
      return { status: r.status, body: (await r.text()).slice(0, 65536) };
    } catch {
      return { failed: "unreachable" };
    }
  },
  open: async () => {},
  returned: async () => null,
};

export const native: Native = isTauri() ? phone : browser;
