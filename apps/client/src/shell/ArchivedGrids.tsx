import { useEffect, useState } from "react";
import { archivedGrids, restoreGrid, type ArchivedGrid, type SpaceKind } from "../lib/grids";
import { toast } from "../state/ui";
import { ArchiveGlyph, ChevronGlyph, SpaceGlyph } from "./SpaceGlyph";

const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * The foot of All Grids (2026-12-21, Josh: "Archived grids … it's icon should be aligned with the other icons, and when
 * expanded should use the left panel as well, just with restore buttons for the grids that have been archived"): a
 * group head like Grids or Apps, its caret, mark and name in theirs; open, the archived grids stand under it as rows of
 * the panel, each with Restore. A grid is never deleted, so this is the way back.
 */
export function ArchivedGrids() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ArchivedGrid[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    const load = () =>
      void archivedGrids().then(
        (grids) => live && setList(grids),
        (err: Error) => live && toast(err.message, "bad"),
      );
    load();
    window.addEventListener("foundation:boards", load);
    return () => {
      live = false;
      window.removeEventListener("foundation:boards", load);
    };
  }, [open]);

  const restore = async (g: ArchivedGrid) => {
    setBusy(g.id);
    const err = await restoreGrid(g.id);
    setBusy(null);
    toast(err ?? `${g.name} is back`, err ? "bad" : "ok");
  };

  return (
    <div className="pane-archived" role="group" aria-label="Archived grids">
      <button type="button" className="grid-kind-head" aria-expanded={open} onClick={() => setOpen(!open)} data-tip={open ? "Fold Archived grids" : "Archived grids · every card kept · press to see them and restore"} data-archived-grids>
        <span className={`grid-caret${open ? " is-open" : ""}`} aria-hidden>
          <ChevronGlyph />
        </span>
        <ArchiveGlyph size={14} />
        <span className="grid-kind-name">Archived grids</span>
        {open && list && <span className="pane-when">{list.length}</span>}
      </button>
      {open && list?.length === 0 && <div className="pane-archived-none">None archived</div>}
      {open &&
        list?.map((g) => (
          <div key={g.id} className="space-row pane-archived-row" data-archived-row={g.id}>
            <span className="grid-caret is-none" aria-hidden />
            <span className="pane-row space-open" title={`${g.name} · archived ${day(g.archivedAt)}`}>
              <span className="pane-glyph" aria-hidden>
                <SpaceGlyph space={{ kind: g.kind as SpaceKind }} />
              </span>
              <span className="pane-label">{g.name}</span>
              <span className="pane-when">{day(g.archivedAt)}</span>
            </span>
            <button type="button" className="pane-restore" disabled={busy === g.id} onClick={() => void restore(g)} aria-label={`Restore ${g.name}`} data-tip="Back on the list, every card as it was">
              Restore
            </button>
          </div>
        ))}
    </div>
  );
}
