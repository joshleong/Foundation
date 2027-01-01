import { useEffect, useRef } from "react";

/** Keep labels in screen space, including a trust question opened by touch. */
export function placeTip(el: HTMLElement, target: HTMLElement) {
  const r = target.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const rail = target.closest("[data-tip-rail]");
  if (rail) {
    // beside a column of icons: every name starts on the one line, level with its icon
    el.style.left = `${Math.round(Math.min(window.innerWidth - w - 8, rail.getBoundingClientRect().right + 8))}px`;
    el.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - h - 8, r.top + r.height / 2 - h / 2)))}px`;
    return;
  }
  const below = r.bottom + 8;
  const above = r.top - h - 8;
  const preferAbove = above >= 8 && target.closest("[data-tip-above], [data-tip-tag]");
  const top = preferAbove || below + h > window.innerHeight - 8 ? above : below;
  const left = Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2);
  el.style.left = `${Math.round(Math.max(8, left))}px`;
  el.style.top = `${Math.round(Math.max(8, top))}px`;
}

/**
 * One roll-over label for every chrome button. Anything with `data-tip` (and
 * optionally `data-kbd`) names itself here after a short pause; moving along a
 * toolbar, the next label follows at once. It lives in screen space, not the
 * zoomed world, so it reads the same at any zoom, and it is one element for
 * the whole app. With `data-tip-tag` it is a tag instead: always over its
 * button, and there at once (the bottom bar). Inside `data-tip-rail`, a column
 * of icons, it stands beside the column almost at once, and moving along the
 * icons the one label glides with the pointer while its words change
 * (2026-12-31).
 */
export function Tip() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let target: HTMLElement | null = null;
    let timer = 0;
    let lastShown = 0;
    /** pressed, a thing has been found: its name waits until the pointer has left it, off what the press opened */
    let pressed: HTMLElement | null = null;

    /** the column the label stands beside, while it does */
    let rail: Element | null = null;

    const hide = () => {
      window.clearTimeout(timer);
      rail = null;
      if (el.classList.contains("is-on")) lastShown = performance.now();
      el.classList.remove("is-on");
      target = null;
    };

    const show = (t: HTMLElement) => {
      const label = t.dataset.tip;
      if (!label || !t.isConnected) return;
      const column = t.closest("[data-tip-rail]");
      const from = column && column === rail && el.classList.contains("is-on") ? el.getBoundingClientRect().top : null;
      rail = column;
      const words = document.createElement("span");
      words.textContent = label;
      el.replaceChildren(words);
      if (t.dataset.kbd) {
        const k = document.createElement("span");
        k.className = "f-kbd";
        k.textContent = t.dataset.kbd;
        el.append(k);
      }
      el.classList.toggle("is-tag", "tipTag" in t.dataset);
      el.classList.toggle("is-rail", !!column);
      // where it is mid-glide was read above; from here it is measured at rest
      for (const a of el.getAnimations()) if (a.id === "tip-glide") a.cancel();
      placeTip(el, t);
      el.classList.add("is-on");
      if (from === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const way = from - el.offsetTop;
      if (!way) return;
      const ease = getComputedStyle(el).getPropertyValue("--ease-land").trim() || "ease-out";
      el.animate([{ transform: `translateY(${way}px)` }, { transform: "none" }], { id: "tip-glide", duration: 200, easing: ease });
      words.animate([{ transform: `translateY(${way < 0 ? 8 : -8}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 160, easing: ease });
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const t = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
      if (t !== pressed) pressed = null;
      if (t === target || pressed) return;
      const wasOn = el.classList.contains("is-on");
      const column = (e.target as Element | null)?.closest?.("[data-tip-rail]") ?? null;
      if (wasOn && column && column === rail) {
        // along the column: the label stays through the gaps and goes on to the next icon
        window.clearTimeout(timer);
        target = t;
        if (t) show(t);
        else timer = window.setTimeout(hide, 160);
        return;
      }
      hide();
      target = t;
      if (!t) return;
      const warm = wasOn || performance.now() - lastShown < 400;
      timer = window.setTimeout(() => target === t && show(t), warm || "tipTag" in t.dataset ? 0 : column ? 40 : 320);
    };

    const onFocusIn = (e: FocusEvent) => {
      const t = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
      if (!t || !t.matches(":focus-visible")) return;
      hide();
      target = t;
      timer = window.setTimeout(() => target === t && show(t), 120);
    };

    const onFocusOut = () => hide();

    const onDown = (e: PointerEvent) => {
      hide();
      pressed = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
    };

    document.addEventListener("pointerover", onOver, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("wheel", hide, { capture: true, passive: true });
    window.addEventListener("keydown", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("wheel", hide, true);
      window.removeEventListener("keydown", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  return <div ref={ref} className="f-tip" role="tooltip" aria-hidden />;
}
