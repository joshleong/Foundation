import { useEffect, useRef } from "react";

/** Keep labels in screen space, including a trust question opened by touch. */
export function placeTip(el: HTMLElement, target: HTMLElement) {
  const r = target.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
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
 * button, and there at once (the bottom bar).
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

    const hide = () => {
      window.clearTimeout(timer);
      if (el.classList.contains("is-on")) lastShown = performance.now();
      el.classList.remove("is-on");
      target = null;
    };

    const show = (t: HTMLElement) => {
      const label = t.dataset.tip;
      if (!label || !t.isConnected) return;
      el.replaceChildren(label);
      if (t.dataset.kbd) {
        const k = document.createElement("span");
        k.className = "f-kbd";
        k.textContent = t.dataset.kbd;
        el.append(k);
      }
      el.classList.toggle("is-tag", "tipTag" in t.dataset);
      placeTip(el, t);
      el.classList.add("is-on");
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const t = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
      if (t !== pressed) pressed = null;
      if (t === target || pressed) return;
      const wasOn = el.classList.contains("is-on");
      hide();
      target = t;
      if (!t) return;
      const warm = wasOn || performance.now() - lastShown < 400;
      timer = window.setTimeout(() => target === t && show(t), warm || "tipTag" in t.dataset ? 0 : 320);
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
