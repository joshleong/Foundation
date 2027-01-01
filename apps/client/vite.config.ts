import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { CSP_HEADER, cspString, framedBySelf } from "./csp";

// the version this client is built as: what it tells a server that names a minimum (src/lib/version.ts)
const version: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

// where in the release history this client is built from: the last v* tag, commits since, the commit
// (settings/history.ts parseDescribe). Null outside a git checkout.
function describe(): string | null {
  try {
    return execFileSync("git", ["describe", "--tags", "--match", "v*", "--long", "--always"], { cwd: fileURLToPath(new URL(".", import.meta.url)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;
// @ts-expect-error process is a nodejs global
const server = process.env.FOUNDATION_SERVER_URL ?? "http://127.0.0.1:4410";

const proxy = {
  "/api": { target: server, changeOrigin: false },
  "/auth": { target: server, changeOrigin: false },
  "/files": { target: server, changeOrigin: false },
  "/mcp": { target: server, changeOrigin: false },
  "/sync": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
  "/huddle": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
  "/machines": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
  "/vms": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
  // a tailnet computer's screen (apps/server/src/tailnet.ts)
  "/remotes": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
  // a machine's web port, relayed (apps/server/src/machineshare.ts): a pattern, so /machine.html stays the page's
  "^/m/": { target: server, ws: true, changeOrigin: false },
  // the built-in terminal's socket (apps/server/src/hostterm.ts)
  "/host": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
  // ChatForm's socket (apps/server/src/chatsock.ts): exactly /chat (and its query), never /chatsomething or a module under /src/chat/
  "^/chat(\\?.*)?$": { target: server.replace(/^http/, "ws"), ws: true, changeOrigin: false },
};

/**
 * The pages' Content Security Policy (csp.ts), on every page the dev server and `vite preview` serve: the shell
 * may be framed by nothing, desktop.html only by the app. Report-only for now (csp.ts says why).
 */
function contentSecurityPolicy(servers: string[]): Plugin {
  const header = (dev: boolean) => (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    res.setHeader(CSP_HEADER, cspString({ dev, servers, framedBySelf: framedBySelf(req.url) }));
    next();
  };
  return {
    name: "foundation-csp",
    configureServer: (s) => void s.middlewares.use(header(true)),
    configurePreviewServer: (s) => void s.middlewares.use(header(false)),
  };
}

/**
 * The Rune renderer's scripts are outside this app's folder, where Vite watches only the files it has already
 * served: watch the folder, so one that is added or removed is noticed too (src/rune/scripts.ts)
 */
const watchRuneScripts: Plugin = {
  name: "foundation-rune-scripts",
  apply: "serve",
  configureServer: (s) => void s.watcher.add(fileURLToPath(new URL("../rune/ui", import.meta.url))),
};

/** Foundation Beta has no control by hand: its build carries none of the tracker, its wasm or its model (src/hands/tracker.ts) */
const noHands: Plugin = {
  name: "foundation-beta-no-hands",
  enforce: "pre",
  load: (id) => (/\/src\/hands\/tracker\.ts$/.test(id) ? 'export const openTracker = () => { throw new Error("Foundation Beta has no control by hand"); };' : null),
};

// Foundation's client. 1430 (Vision's browser edition owns 1420). The server's
// routes are proxied so the session cookie is same-origin in dev.
export default defineConfig(async ({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "VITE_");
  return {
  plugins: [react(), contentSecurityPolicy([server, env.VITE_FOUNDATION_SERVER ?? ""]), watchRuneScripts, env.VITE_BACKEND === "flowform" && noHands],
  // a worker asks for it on the first press of the hand button: met then, the dev server would load the page again
  optimizeDeps: { include: env.VITE_BACKEND === "flowform" ? [] : ["@mediapipe/tasks-vision"] },
  // the proxied server is Foundation too: a frame never shows it (src/lib/frames.ts)
  define: { __FOUNDATION_VERSION__: JSON.stringify(version), __FOUNDATION_DESCRIBE__: JSON.stringify(describe()),__FOUNDATION_PROXY_TARGET__: JSON.stringify(server) },
  clearScreen: false,
  server: {
    // FOUNDATION_CLIENT_PORT moves it (scripts/dev-orphans-check.mjs runs the whole launcher above 15000)
    port: Number(process.env.FOUNDATION_CLIENT_PORT ?? 1430),
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1431 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
    proxy,
  },
  // the pages: the capture stage and the tray's clipboard window (capture.html, clipboard.html: src/capture), what Control says (control.html), and the app, the page inside a machine card's Desktop view (desktop.html: noVNC in a frame), and a machine in a window of its own (machine.html)
  build: { rollupOptions: { input: { ...(env.VITE_BACKEND === "flowform" ? {} : { chatform: fileURLToPath(new URL("./chatform/index.html", import.meta.url)) }), main: fileURLToPath(new URL("./index.html", import.meta.url)), desktop: fileURLToPath(new URL("./desktop.html", import.meta.url)), machine: fileURLToPath(new URL("./machine.html", import.meta.url)), capture: fileURLToPath(new URL("./capture.html", import.meta.url)), clipboard: fileURLToPath(new URL("./clipboard.html", import.meta.url)), control: fileURLToPath(new URL("./control.html", import.meta.url)) } } },
  // `vite preview` serves the production build the same way (e2e frames on the build: E2E_BUILD=1)
  preview: { proxy },
};
});
