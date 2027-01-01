/**
 * Your picture (2026-12-28, Josh: "when people first login to foundation I think we should offer them some images or the
 * ability to choose a profile photo from their desktop"). After a new person's first sign-in a card offers eight drawn
 * pictures or a photo of their own, by the picker or dropped on it. It isn't modal: the grid is there behind it and
 * works. The server makes the offer once (profile.ts photoOffer), and the same card opens from your profile any time.
 */

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { uid, type UserInfo } from "@foundation/protocol";
import { api } from "../lib/api";
import { CloseGlyph, ImageGlyph } from "../shell/glyphs";
import { photoProblem, PHOTO_TYPES } from "../lib/photoRules";
import { announce, uploadPhoto } from "../shell/photo";
import { initials } from "../shell/Presence";
import { PORTRAITS, PortraitArt, portraitPng, type Portrait } from "./portraits";
import "./photo-offer.css";

type Choice = { is: "portrait"; p: Portrait } | { is: "file"; file: File; url: string };

/** the card itself; `onUse` sends the picture (the design page's does nothing) */
export function PhotoCard({ user, first = false, onUse, onClose }: { user: Pick<UserInfo, "name" | "color">; first?: boolean; onUse: (picture: Blob, request: string) => Promise<void>; onClose: () => void }) {
  const [pick, setPick] = useState<Choice>();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [why, setWhy] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLSpanElement>(null);
  const request = useRef("");
  const title = useId();
  const url = pick?.is === "file" ? pick.url : undefined;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const choose = (next: Choice) => {
    request.current = uid("photo");
    setWhy("");
    setPick(next);
  };
  const take = (file: File | undefined) => {
    if (!file) return;
    const wrong = photoProblem(file);
    if (wrong) return setWhy(wrong);
    choose({ is: "file", file, url: URL.createObjectURL(file) });
  };
  const use = async () => {
    if (!pick) return;
    setBusy(true);
    setWhy("");
    try {
      await onUse(pick.is === "file" ? pick.file : await portraitPng(preview.current!.querySelector("svg")!), request.current);
    } catch (e) {
      setWhy(e instanceof Error ? e.message : "That picture didn't upload. Try again.");
      setBusy(false);
    }
  };
  return (
    <section className={`photo-offer${over ? " is-over" : ""}`} role="dialog" aria-labelledby={title} data-photo-offer
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}>
      <header className="photo-offer-head">
        <span ref={preview} className="photo-offer-me" style={{ background: user.color }} aria-hidden data-photo-preview={pick?.is === "portrait" ? pick.p.id : pick?.is}>
          {pick?.is === "portrait" ? <PortraitArt p={pick.p} size={72} /> : url ? <img src={url} alt="" onError={() => (setPick(undefined), setWhy("That file isn't a picture this browser can open."))} /> : initials(user.name)}
        </span>
        <div>
          <h2 id={title}>{first ? `Welcome, ${user.name.split(" ")[0]}` : "Your picture"}</h2>
          <p>{first ? "Choose a picture to go beside your name. You can change it later in your profile." : "It goes beside your name for everyone on this server."}</p>
        </div>
        <button type="button" className="photo-offer-close" onClick={onClose} aria-label="Close"><CloseGlyph size={14} /></button>
      </header>
      <div className="photo-offer-grid" role="radiogroup" aria-label="Pictures">
        {PORTRAITS.map((p) => {
          const on = pick?.is === "portrait" && pick.p.id === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} aria-label={p.name} data-tip={p.name} className="photo-offer-pick" disabled={busy} onClick={() => choose({ is: "portrait", p })} data-portrait={p.id}>
              <PortraitArt p={p} size={64} />
            </button>
          );
        })}
      </div>
      <button type="button" className="photo-offer-file" onClick={() => input.current?.click()} disabled={busy} data-photo-file>
        <ImageGlyph size={16} />
        <span>{pick?.is === "file" ? <b>{pick.file.name}</b> : <><b>Choose a photo</b> or drop one here</>}</span>
      </button>
      <input ref={input} type="file" accept={PHOTO_TYPES.join(",")} hidden onChange={(e) => {
        take(e.target.files?.[0]);
        e.target.value = "";
      }} />
      {why && <p className="photo-offer-why" role="alert">{why}</p>}
      <footer className="photo-offer-foot">
        <button type="button" className="f-pill" onClick={onClose} disabled={busy} data-photo-skip>{first ? "Skip" : "Cancel"}</button>
        <button type="button" className="f-pill is-accent" onClick={() => void use()} disabled={!pick || busy} data-photo-use>{busy ? "Saving…" : "Use this picture"}</button>
      </footer>
    </section>
  );
}

/** the card over the app, for the person signed in */
export function PhotoOffer({ user, first, onClose }: { user: UserInfo; first?: boolean; onClose: () => void }) {
  return createPortal(
    <div className="photo-offer-place">
      <PhotoCard user={user} first={first} onClose={onClose} onUse={async (picture, request) => {
        announce(await uploadPhoto(picture, request));
        onClose();
      }} />
    </div>,
    document.body,
  );
}

/** one question to the server per person and window, however often React mounts this. An answer that was lost is asked for
 * again with the same id: the server gives that id the same answer, and nobody else's */
const asked = new Map<string, Promise<boolean>>();
const offered = (userId: string) => {
  let a = asked.get(userId);
  if (!a) {
    const path = `/api/me/photo-offer?request_id=${encodeURIComponent(uid("offer"))}`;
    const ask = () => api<{ offer?: boolean }>(path, { method: "POST" }).then((r) => r.offer === true);
    asked.set(userId, (a = ask().catch(ask).catch(() => false)));
  }
  return a;
};

/** just signed in here: the offer, if the server makes it. It waits while Settings is open */
export function FirstPhoto({ user, waits }: { user: UserInfo; waits: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let on = true;
    void offered(user.id).then((yes) => on && setShow(yes));
    return () => void (on = false);
  }, [user.id]);
  return show && !waits ? <PhotoOffer user={user} first onClose={() => setShow(false)} /> : null;
}
