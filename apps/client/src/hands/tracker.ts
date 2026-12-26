/** the worker that finds hands, with its wasm and its model: a build of Foundation Beta leaves this file out (vite.config.ts) */
export const openTracker = () => new Worker(new URL("./tracker.worker.ts", import.meta.url), { type: "module" });
