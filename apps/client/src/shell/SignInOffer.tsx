/**
 * The built-in browser's remembered sign-ins (2026-12-10; server browsersignins.ts), as a person meets them:
 *
 *  - **The offer**: just after they sign in on a page, a small glass sheet in the page's top right asks
 *    "Remember this sign-in?" with the site and the name (the password never comes to this side). **Remember** keeps
 *    it, sealed on the server's computer; **Not now** lets it go. It doesn't cover the page, and it goes by itself.
 *  - **The key**: a pill (the sites remembered, counted) that opens a list of them, each with **Forget**.
 *
 * Once remembered, the browser fills it in whenever that site asks again (and presses "Sign in with <site>"), and
 * says so in a note.
 */

import { useEffect, useRef, useState } from "react";
import type { RememberedSignIn, SignInOffer } from "./hostBrowser";

/** an offer nobody answers goes by itself after this long (the server forgets it after five minutes) */
const OFFER_SHOWN_MS = 60_000;

export function SignInOfferSheet({ offer, onAnswer }: { offer: SignInOffer | null; onAnswer: (remember: boolean) => void }) {
  useEffect(() => {
    if (!offer) return;
    const t = setTimeout(() => onAnswer(false), OFFER_SHOWN_MS);
    return () => clearTimeout(t);
  }, [offer]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!offer) return null;
  return (
    <div
      className="signin-offer"
      role="dialog"
      aria-label="Remember this sign-in?"
      data-signin-offer={offer.site}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onAnswer(false);
      }}
      onWheel={(e) => e.stopPropagation()}
    >
      <span className="signin-offer-mark" aria-hidden>
        <KeyGlyph />
      </span>
      <div className="signin-offer-words">
        <b>Remember this sign-in?</b>
        <span>
          {offer.site}
          {offer.user ? <> · {offer.user}</> : null}
        </span>
        <small>Kept sealed on the server's computer. The browser signs you in when {offer.site} asks again.</small>
      </div>
      <span className="signin-offer-presses">
        <button type="button" className="f-pill" onClick={() => onAnswer(false)} data-signin-offer-no>
          Not now
        </button>
        <button type="button" className="f-pill is-accent" onClick={() => onAnswer(true)} autoFocus data-signin-offer-yes>
          Remember
        </button>
      </span>
    </div>
  );
}

export function SignInsPill({ list, onForget }: { list: RememberedSignIn[]; onForget: (site: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);
  if (!list.length) return null;
  return (
    <span className="signins" ref={box}>
      <button
        type="button"
        className="top-btn signins-btn"
        aria-expanded={open}
        aria-label={`Remembered sign-ins: ${list.length}`}
        data-tip="Remembered sign-ins"
        onClick={() => setOpen((o) => !o)}
        data-signins
      >
        <KeyGlyph />
        <span className="signins-count">{list.length}</span>
      </button>
      {open && (
        <div className="signins-list" role="menu">
          <p className="signins-head">Remembered sign-ins</p>
          {list.map((x) => (
            <div key={x.site} className="signins-row" role="menuitem">
              <span>
                <b>{x.site}</b>
                {x.user && <small>{x.user}</small>}
              </span>
              <button type="button" className="f-pill" onClick={() => onForget(x.site)} data-signins-forget={x.site}>
                Forget
              </button>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

function KeyGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="5.5" cy="10.5" r="3" />
      <path d="M7.6 8.4 13.5 2.5M11.5 4.5l1.6 1.6M10 6l1.2 1.2" />
    </svg>
  );
}
