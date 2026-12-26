/**
 * The page sweep: every control a person can see on a whole page lies inside its container and the window, and is on
 * top at its centre. `control-geometry.ts` holds one surface to its own box; this reads a page that scrolls, top to
 * bottom, so it knows what a scrolling page does that is not a fault: a control scrolled out of a pane that scrolls
 * or under its sticky heading (it can be scrolled back), a control at rest under hover (its opacity is 0 until
 * pointed at), a wrapped link (no ink at the middle of its box), a card on the grid under the floor or another card,
 * and what lies under a pane the caller names as one that opens over its neighbours.
 */
import type { Page } from "@playwright/test";

export interface ControlFault {
  /** clipped: cut by a container that does not scroll · outside: past the window's edge · covered: something else is on top at its centre */
  fault: "clipped" | "outside" | "covered";
  /** the control, as a person could find it: its tag, classes and name */
  control: string;
  /** what cuts or covers it */
  by: string;
  /** how far it is cut, in px (clipped and outside) */
  px?: number;
}

/** selectors the check reads the page by, beyond its own rules */
export interface Reading {
  /** what this browser cannot draw: its controls are not read */
  skip?: string;
  /** panes that open over their neighbours on purpose (a thread over a narrow conversation): what lies under one is not covered */
  sheets?: string;
}

/** the faults on the page as it is drawn now */
export function controlFaults(page: Page, reading: Reading = {}): Promise<ControlFault[]> {
  return page.evaluate(({ skip, sheets }) => {
    const CONTROLS = "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=option]";
    const SLACK = 2;
    const name = (el: Element) => {
      const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join(".") : "";
      const label = (el.getAttribute("aria-label") ?? el.getAttribute("data-tip") ?? (el as HTMLElement).innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
      return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""}${label ? ` "${label}"` : ""}`;
    };
    const out: ControlFault[] = [];
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
      if (el.closest("[inert], [aria-hidden=true]") || (skip && el.closest(skip))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      if (getComputedStyle(el).pointerEvents === "none") continue;
      let opacity = 1;
      for (let a: HTMLElement | null = el; a; a = a.parentElement) opacity *= Number(getComputedStyle(a).opacity);
      if (opacity < 0.05) continue;
      const inWorld = !!el.closest(".world");

      // what of it is left after every container that cuts its contents
      let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
      let cut = 0, cutBy: Element | null = null, away = false;
      let position = getComputedStyle(el).position;
      for (let a = el.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        // an absolute child is cut only by a container it is placed in, and a fixed one only by a container that
        // makes its own page (a transform, a filter, containment): a specimen of a fixed sheet sits in one
        const page = cs.transform !== "none" || cs.filter !== "none" || cs.backdropFilter !== "none" || cs.perspective !== "none" || cs.containerType !== "normal" || /paint|layout|strict|content/.test(cs.contain) || /transform|filter/.test(cs.willChange);
        const holds = position === "fixed" ? page : position === "absolute" ? page || cs.position !== "static" : true;
        if (holds) {
          const b = a.getBoundingClientRect();
          // its padding box on screen (the world is scaled, so layout px are not screen px)
          const sx = a.offsetWidth ? b.width / a.offsetWidth : 1, sy = a.offsetHeight ? b.height / a.offsetHeight : 1;
          const box = { left: b.left + a.clientLeft * sx, top: b.top + a.clientTop * sy, right: b.left + (a.clientLeft + a.clientWidth) * sx, bottom: b.top + (a.clientTop + a.clientHeight) * sy };
          for (const axis of ["x", "y"] as const) {
            const flow = axis === "x" ? cs.overflowX : cs.overflowY;
            if (flow === "visible") continue;
            const over = axis === "x" ? Math.max(box.left - left, right - box.right) : Math.max(box.top - top, bottom - box.bottom);
            if (over > SLACK) {
              // a pane that scrolls (or is scrolled by script: it has moved) gives the control back
              const scrolls = flow === "auto" || flow === "scroll" || (axis === "x" ? a.scrollLeft > 0 || a.scrollWidth > a.clientWidth + 1 : a.scrollTop > 0 || a.scrollHeight > a.clientHeight + 1);
              // and the grid's own edge cuts a card only until the paper is panned
              if ((scrolls && flow !== "clip") || (inWorld && !a.closest(".world"))) away = true;
              else if (over > cut) (cut = over), (cutBy = a);
            }
            if (axis === "x") (left = Math.max(left, box.left)), (right = Math.min(right, box.right));
            else (top = Math.max(top, box.top)), (bottom = Math.min(bottom, box.bottom));
          }
          position = cs.position;
        }
      }
      if (cutBy && !away) out.push({ fault: "clipped", control: name(el), by: name(cutBy), px: Math.round(cut) });
      if (right - left < 1 || bottom - top < 1) continue; // none of it is left to see

      const past = Math.max(-left, -top, right - vw, bottom - vh);
      if (past > SLACK && !inWorld && !away) out.push({ fault: "outside", control: name(el), by: "the window", px: Math.round(past) });
      left = Math.max(left, 0), top = Math.max(top, 0), right = Math.min(right, vw), bottom = Math.min(bottom, vh);
      if (right - left < 1 || bottom - top < 1) continue;

      // words that wrap have no ink at the middle of their box: take the first line's
      const line = getComputedStyle(el).display === "inline" ? el.getClientRects()[0] : null;
      if (line) (left = Math.max(left, line.left)), (top = Math.max(top, line.top)), (right = Math.min(right, line.right)), (bottom = Math.min(bottom, line.bottom));
      if (right - left < 1 || bottom - top < 1) continue;
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (!hit || el.contains(hit) || hit.closest("label")?.contains(el)) continue;
      // a heading that sticks to the top of a pane that scrolls covers only what can be scrolled clear of it
      let sticky = false;
      for (let a: Element | null = hit; a && !sticky; a = a.parentElement) sticky = getComputedStyle(a).position === "sticky";
      if (sticky) continue;
      const sheet = sheets ? hit.closest(sheets) : null;
      if (sheet && !sheet.contains(el)) continue;
      const label = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
      if (label?.contains(hit)) continue;
      // on the grid, the floor and other cards lie over a card by design; inside its own card nothing should
      if (inWorld) {
        const card = el.closest("[data-obj-id], .section-card");
        if (!card || !card.contains(hit)) continue;
      }
      // in the vault's pile a card lies over the one behind it by design; inside its own card nothing should
      const piled = el.closest(".vw-card");
      if (piled && !piled.contains(hit) && hit.closest(".vw-card")) continue;
      out.push({ fault: "covered", control: name(el), by: name(hit) });
    }
    return out;
  }, reading);
}

/** one line a person can read, and the key a known fault is listed by */
export const faultLine = (f: ControlFault) => `${f.fault}: ${f.control} by ${f.by}`;
