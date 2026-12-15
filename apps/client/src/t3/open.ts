import { setUi } from "../state/ui";

/** open Foundation's T3 tool at a thread (or at a new one), T3's own thread list folded: the side menu is already listing them */
export function openT3At(thread?: string) {
  setUi({ tool: "t3", t3At: { ...(thread ? { thread } : {}), fold: true, n: Date.now() } });
}
