import type { Locator } from "@playwright/test";

/** Check all visible controls, including partially clipped ones. Never scroll a hidden overflow box to make a control pass. */
export async function geometry(scope: Locator, scrollList?: string) {
  return scope.evaluate((root, list) => {
    const failures: string[] = [];
    const panel = root.getBoundingClientRect();
    const outside = (lo: number, hi: number, start: number, end: number) => lo < start - 1 || hi > end + 1;
    let checked = 0;
    const controls = root.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [role="button"], [role="menuitem"], [role="tab"], [role="switch"], [role="checkbox"], [role="combobox"], [role="option"]',
    );
    for (const el of controls) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const name = el.getAttribute("aria-label") || el.dataset.tip || el.innerText?.trim().slice(0, 40) || el.className;
      const scroll = list && el.closest(list)?.getBoundingClientRect();
      const top = scroll ? Math.max(box.top, scroll.top) : box.top;
      const bottom = scroll ? Math.min(box.bottom, scroll.bottom) : box.bottom;
      if (bottom <= top) continue;
      if (outside(box.left, box.right, panel.left, panel.right) || outside(top, bottom, panel.top, panel.bottom)) {
        failures.push(`${name} outside panel`);
      }
      if (outside(box.left, box.right, 0, innerWidth) || outside(top, bottom, 0, innerHeight)) {
        failures.push(`${name} outside window`);
      }
      for (let p = el.parentElement; p; p = p.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(p);
        if (overflowX === "visible" && overflowY === "visible") continue;
        const rect = p.getBoundingClientRect();
        const sx = rect.width / p.offsetWidth, sy = rect.height / p.offsetHeight;
        const x = rect.left + p.clientLeft * sx, y = rect.top + p.clientTop * sy;
        if ((overflowX !== "visible" && outside(box.left, box.right, x, x + p.clientWidth * sx))
          || (overflowY !== "visible" && outside(top, bottom, y, y + p.clientHeight * sy))) {
          failures.push(`${name} clipped by ${p.className || p.tagName}`);
          break;
        }
      }
      const hit = document.elementFromPoint(box.x + box.width / 2, (top + bottom) / 2);
      if (!el.contains(hit)) failures.push(`${name} covered by ${hit?.className || hit?.tagName || "window edge"}`);
      checked++;
    }
    return { checked, failures };
  }, scrollList);
}
