/**
 * Today, ChatForm, Settings and the heavy panels load when they are first opened. A page left open while its server is
 * updated asks for a part under a name that is gone; React has nothing to draw then, and the page would go blank. It is
 * loaded again instead, once: if the part is still missing a minute later, the fault is not an old page and is left to show.
 */
const KEY = "foundation.staleParts";
const AGAIN_AFTER = 60_000;

export function reloadOnMissingPart(page: Pick<Window, "addEventListener" | "sessionStorage"> & { location: Pick<Location, "reload"> }, now: () => number = Date.now): void {
  page.addEventListener("vite:preloadError", (e) => {
    try {
      const last = Number(page.sessionStorage.getItem(KEY) ?? 0);
      if (now() - last < AGAIN_AFTER) return;
      page.sessionStorage.setItem(KEY, String(now()));
    } catch {
      return; // nowhere to remember it: never risk a page that reloads for ever
    }
    e.preventDefault();
    page.location.reload();
  });
}
