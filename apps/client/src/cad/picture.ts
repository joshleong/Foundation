/**
 * A picture of a CAD card as it is looked at now, put beside it on the grid (2026-12-31): it knows which parts show in
 * it, and where, because the view that drew it says so (stage.ts `see`). Made on a person's press of Picture, as an
 * upload like any other; the card names the model, so what its checklists say of each part is looked up when the
 * picture is shown (panels/PartsPicture.tsx) and is never out of date.
 */
import { PICTURE_PARTS, type PartsPicture } from "@foundation/protocol";
import { uploadFile } from "../lib/api";
import { addPanel, getState } from "../state/store";
import { activeBoard } from "../sync/board";
import type { Assembly } from "./assembly";
import type { Seen } from "./stage";

export interface Shot {
  png: Blob;
  w: number;
  h: number;
  seen: readonly Seen[];
}
const shutters = new Map<string, () => Promise<Shot | null>>();
/** a card that is drawn says how its picture is taken */
export function onShutter(card: string, take: () => Promise<Shot | null>) {
  shutters.set(card, take);
  return () => void (shutters.get(card) === take && shutters.delete(card));
}

const r = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e4) / 1e4;
/** what the view saw, as the picture keeps it: the biggest first, each with the names its bodies go by */
export function pictureOf(model: string, aspect: number, seen: readonly Seen[], assembly: Assembly): PartsPicture {
  const byKey = new Map(assembly.parts.map((p) => [p.key, p]));
  return {
    model,
    aspect,
    parts: [...seen]
      .sort((a, b) => b.share - a.share)
      .slice(0, PICTURE_PARTS)
      .map((s) => {
        const also = [...new Set((byKey.get(s.key)?.bodies ?? []).flatMap((b) => b.names))].filter((n) => n !== s.name).slice(0, 8);
        return { name: s.name, ...(also.length ? { also } : {}), box: s.box.map(r) as Seen["box"], spot: s.spot.map(r) as Seen["spot"] };
      }),
  };
}

export async function takePicture(card: string, title: string, assembly: Assembly): Promise<string | null> {
  const board = activeBoard();
  const shot = await shutters.get(card)?.();
  const from = getState().panels[card];
  if (!board || !shot || !from) return null;
  const up = await uploadFile(new File([shot.png], `${title} picture.png`, { type: "image/png" }), board.boardId);
  if (activeBoard() !== board) return null;
  board.gridStep();
  const w = Math.min(480, from.w);
  return addPanel(from.sectionId, { panel: "file", name: `${title} picture`, fileId: up.id, mime: up.mime, w, h: Math.round((w * shot.h) / shot.w), picture: pictureOf(card, shot.w / shot.h, shot.seen, assembly) }, { focus: false }).id;
}
