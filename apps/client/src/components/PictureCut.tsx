import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { CUT_WHY } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { uploadFile } from "../lib/api";
import type { MediaStackItem } from "../lib/mediaStack";
import { cutOut } from "../lib/pictureCut";
import type { CutReply } from "../lib/pictureCutWorker";
import { setMediaCut } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import type { MenuItem } from "./menuLayout";

/**
 * "Remove background" on a picture's card (2026-12-23, the owner: "Some of the images of products should have their
 * backgrounds removed"). The cut (protocol picturecut.ts) shows on the card, on what it will stand on, before anything is
 * kept: Keep uploads it as a new file and the card remembers the original, which "Put the background back" gives back.
 * Until then nothing is uploaded and nobody else sees it. A press on something left behind (a hard shadow, a patch of
 * floor) clears that as well.
 */

interface Cut {
  /** the picture it is cut from, by its file */
  of: string;
  /** "kept": saved, and still shown until the card has drawn the new file */
  phase: "cutting" | "ready" | "keeping" | "kept";
  shadow: boolean;
  gaps: boolean;
  also: Array<{ x: number; y: number }>;
  done?: Extract<CutReply, { ok: true }> & { url: string };
}

export interface PictureCutUse {
  /** a cut is being made or looked at: the card's pill is its Keep and Cancel */
  on: boolean;
  menu: MenuItem[];
  acts: ReactNode;
  /** the cut to draw in the picture's place */
  preview: { url: string; onClick(e: MouseEvent<HTMLImageElement>): void } | null;
}

export function usePictureCut({ id, pic, clear, drawn, host }: { id: string; pic: MediaStackItem; clear: boolean; drawn: boolean; host: { current: HTMLElement | null } }): PictureCutUse {
  const [cut, setCut] = useState<Cut | null>(null);
  // the latest ask: an answer to an older one is dropped
  const turn = useRef(0);
  // the new file, once it is up: the card's picture becoming this one is the cut being kept, not another picture
  const saved = useRef<string | null>(null);
  const url = cut?.done?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  useEffect(() => () => void turn.current++, []);

  const make = async (next: Cut) => {
    const mine = ++turn.current;
    const before = cut;
    setCut({ ...next, phase: "cutting" });
    const r = await cutOut(next.of, { crop: pic.crop, shadow: next.shadow, gaps: next.gaps || undefined, also: next.also });
    if (mine !== turn.current) return;
    if (r.ok) return setCut({ ...next, phase: "ready", done: { ...r, url: URL.createObjectURL(r.png) } });
    toast(r.why === "unread" ? "This picture couldn't be read here." : CUT_WHY[r.why], "warn");
    // a change that can't be made leaves the cut there was
    setCut(before?.done ? { ...before, phase: "ready" } : null);
  };
  const drop = () => {
    turn.current++;
    setCut(null);
  };
  const keep = async () => {
    const board = activeBoard();
    if (cut?.phase !== "ready" || !cut.done || !board) return;
    const mine = ++turn.current;
    setCut({ ...cut, phase: "keeping" });
    try {
      const name = `${pic.name.replace(/\.[a-z0-9]{2,5}$/i, "")} cut out.png`;
      const up = await uploadFile(new File([cut.done.png], name, { type: "image/png" }), board.boardId);
      // the grid was left, or Esc pressed, while it went up: the file is only an unused upload
      if (mine !== turn.current) return;
      board.gridStep();
      saved.current = up.url;
      if (!setMediaCut(id, cut.of, up.url)) {
        toast("That picture is no longer on the card.", "bad");
        return setCut(null);
      }
      setCut({ ...cut, phase: "kept" });
    } catch (e) {
      if (mine !== turn.current) return;
      toast(`The cut-out wasn't saved: ${(e as Error).message || "the upload failed"}`, "bad");
      setCut({ ...cut, phase: "ready" });
    }
  };

  // saved and drawn from its own file: the preview goes, unseen. Another picture came to show: the cut is dropped
  const src = pic.src;
  useEffect(() => {
    if (cut && src !== cut.of && (src !== saved.current || drawn)) drop();
  }, [cut, src, drawn]); // eslint-disable-line react-hooks/exhaustive-deps

  const on = !!cut && cut.phase !== "kept";
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      // Enter on a button (here or anywhere) is that button's; typing somewhere else is that field's
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (e.key === "Enter" && t.closest("button, a, [role=menu]")))) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter") void keep();
      else drop();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  // the menu gave the focus back to More, which gives way to these: it goes to Keep once there is something to keep
  const keepRef = useRef<HTMLButtonElement>(null);
  const ready = cut?.phase === "ready";
  useEffect(() => {
    const el = document.activeElement;
    if (ready && (!el || el === document.body || host.current?.closest(".frame-anchor")?.contains(el))) keepRef.current?.focus({ preventScroll: true });
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (k: "shadow" | "gaps") => cut && void make({ ...cut, [k]: !cut[k] });
  const busy = cut?.phase === "cutting" || cut?.phase === "keeping";
  const acts = on && cut ? (
    <span className="media-crop-acts media-cut-acts" data-cut-phase={cut.phase}>
      {cut.done && (
        <button ref={keepRef} type="button" className="rich-btn is-word is-on" disabled={busy} onClick={() => void keep()} data-media-act="cut-keep" data-tip="Keep it like this (Enter). The original stays">
          Keep
        </button>
      )}
      <span role="status" className="media-cut-word">
        {cut.phase === "keeping" ? "Keeping…" : cut.phase === "cutting" ? "Cutting out…" : ""}
      </span>
      <button type="button" className="rich-btn is-word" onClick={drop} data-media-act="cut-cancel" data-tip="Leave the picture as it was (Esc)">
        Cancel
      </button>
      {cut.done && (
        <>
          <button type="button" className={"rich-btn is-word media-cut-more" + (cut.shadow ? " is-on" : "")} aria-pressed={cut.shadow} disabled={busy} onClick={() => flip("shadow")} data-media-act="cut-shadow" data-tip="Keep the soft shadow it stands in">
            Shadow
          </button>
          <button type="button" className={"rich-btn is-word media-cut-more" + (cut.gaps ? " is-on" : "")} aria-pressed={cut.gaps} disabled={busy} onClick={() => flip("gaps")} data-media-act="cut-gaps" data-tip="Clear the background seen through it too">
            Gaps
          </button>
        </>
      )}
    </span>
  ) : null;

  const menu: MenuItem[] = FLOWFORM || !src.startsWith("/files/")
    ? []
    : pic.cutFrom
      ? [{ mark: "background" as const, icon: "▣", label: "Put the background back", action: () => (activeBoard()?.gridStep(), void setMediaCut(id, src, null)) }]
      : clear
        ? []
        : [{ mark: "cutout" as const, icon: "◍", label: "Remove background", action: () => void make({ of: src, phase: "cutting", shadow: true, gaps: false, also: [] }) }];

  return {
    on,
    menu,
    acts,
    preview: cut?.done
      ? {
          url: cut.done.url,
          // where on the picture the press fell: the cut lies whole and centred in the frame (object-fit: contain)
          onClick: (e) => {
            if (cut.phase !== "ready" || !cut.done) return;
            const box = e.currentTarget.getBoundingClientRect();
            const s = Math.min(box.width / cut.done.w, box.height / cut.done.h);
            const x = (e.clientX - box.left - (box.width - cut.done.w * s) / 2) / (cut.done.w * s);
            const y = (e.clientY - box.top - (box.height - cut.done.h * s) / 2) / (cut.done.h * s);
            if (x < 0 || y < 0 || x > 1 || y > 1) return;
            const { part } = cut.done;
            void make({ ...cut, also: [...cut.also, { x: part.x + x * part.w, y: part.y + y * part.h }] });
          },
        }
      : null,
  };
}
