/**
 * Installed first thing (main.tsx), before any module can reach a server at load: the seam's guard
 * (guard.ts) over fetch, WebSocket, EventSource and XHR.
 */
import { installGuard, legacyServerOrigins } from "./guard";
import { FLOWFORM } from "./line";

// only the Beta line (line.ts): Foundation on its own server talks to that server
if (FLOWFORM && typeof window !== "undefined") {
  // what the shared styles keep for Beta alone answers this mark (components/far-detail.css, App.css)
  document.documentElement.dataset.line = "beta";
  const stored = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  let origins: string[] = [];
  try {
    origins = legacyServerOrigins(import.meta.env as unknown as Record<string, string | undefined>, stored);
  } catch {
    origins = legacyServerOrigins({}, () => null);
  }
  installGuard(origins);
}
