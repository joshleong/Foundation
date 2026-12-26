/**
 * The files Rune's look is written in (apps/rune/ui/*.rhai), as Vite has them now. Dev only: scripts.ts
 * imports this behind import.meta.env.DEV, and accepts it, so a saved script re-runs this file and
 * nothing else. It is a file of its own because Vite accepts a module by its name, never by a glob.
 */
export const SCRIPT_FILES = import.meta.glob<string>("../../../rune/ui/*.rhai", { eager: true, query: "?raw", import: "default" });
