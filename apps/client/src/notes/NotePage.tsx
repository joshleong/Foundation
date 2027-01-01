/**
 * A note full size (docs/notes.md): a note page, the canvas of a space of kind "note"; and a grid's own note, over its
 * grid. Both stand in one frame (NoteFrame.tsx: the line at the top, the ribbon, the page, the panel), and their words
 * are written in the same editor as a note on a grid (RichNote, with its blocks): a card showing a page on any grid is
 * the same text, live.
 *
 * A page's title is the space's name: renaming it renames the page everywhere. A reader reads; the title and the words
 * stay theirs to look at.
 */

import { useEffect, useState } from "react";
import { BackToGrid } from "../components/BackToGrid";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { Loading } from "../components/Loading";
import { MenuGlyph } from "../components/menuGlyphs";
import { RichNote } from "../components/RichText";
import { NOTE_BODY } from "@foundation/protocol";
import { useFullGridServer } from "../lib/capabilities";
import { gridPath, isNoteKind, openGrid, useGrids, type BoardRow } from "../lib/grids";
import { useWayBack } from "../lib/wayBack";
import { isSystemGrid } from "../shell/SidePane";
import { renameNote, requestSnap, updateNoteText, useAppState } from "../state/store";
import { floorInsets, getUi, setUi, toast, useUi } from "../state/ui";
import { archiveNotePage, makeNotePage, placeNote } from "./noteSync";
import { gridsShowing, loadGridNotes, useGridNotes } from "./gridNotes";
import { NoteFrame } from "./NoteFrame";

export function NotePage({ space, onRename }: { space: BoardRow; onRename(name: string): void }) {
  const ui = useUi();
  const st = useAppState();
  const rows = useGrids();
  const body = st.notes[NOTE_BODY];
  const canWrite = space.role !== "viewer";
  const path = gridPath(space, rows);
  const inside = rows.filter((b) => b.parent === space.id && isNoteKind(b.kind));

  const putOn = (e: React.MouseEvent) => {
    const grids = rows.filter((b) => !isNoteKind(b.kind) && (b.kind === "grid" || b.kind === "deck") && !isSystemGrid(b.id) && b.role !== "viewer").sort((a, b) => a.name.localeCompare(b.name));
    const items: MenuItem[] = [
      { heading: "Put this note on a grid" },
      ...grids.map(
        (g): MenuItem => ({
          label: g.name,
          action: async () => {
            const err = await placeNote(g.id, space.id);
            if (err) return toast(err, "bad");
            toast(`“${space.name}” is on ${g.name} now: the same note, edited in either place`, "ok");
          },
        }),
      ),
    ];
    if (!grids.length) items.push({ label: "No grid you can change", disabled: true });
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openContextMenu(r.left, r.bottom + 4, items);
  };

  const archive = async () => {
    if (!window.confirm(`Archive “${space.name}”? It leaves Notes; its words are kept, and cards showing it on grids say it was archived. The pages inside it move up to where it was.`)) return;
    const err = await archiveNotePage(space.id);
    if (err) return toast(err, "bad");
    toast(`“${space.name}” was archived`, "ok");
    openGrid(space.parent ?? "company");
  };

  return (
    <NoteFrame
      place={placeOf(ui)}
      hook={{ "data-note-page": space.id }}
      path={
        <>
          <span className="note-page-crumb is-root">Notes</span>
          {path.map((p) => (
            <button key={p.id} type="button" className="note-page-crumb" onClick={() => openGrid(p.id)}>
              {p.name}
            </button>
          ))}
        </>
      }
      name={space.name}
      text={body ? body.text : null}
      canWrite={canWrite}
      write={(md) => updateNoteText(NOTE_BODY, md)}
      acts={
        canWrite && (
          <button type="button" className="rich-btn" aria-label="Put it on a grid" aria-haspopup="menu" data-tip="Put it on a grid: the same note, as a card" onClick={putOn} data-note-put>
            <MenuGlyph mark="onGrid" />
          </button>
        )
      }
      more={[
        { label: ui.paneView === "info" ? "Close people and activity" : "People and activity", action: () => setUi({ paneView: ui.paneView === "info" ? "spaces" : "info" }) },
        ...(canWrite ? [{ icon: "🗄", label: "Archive…", hint: "Its words are kept", action: () => void archive() } as MenuItem] : []),
      ]}
      title={<Title name={space.name} canWrite={canWrite} onRename={onRename} />}
      side={
        <>
          {inside.length > 0 && (
            <section>
              <h3>Pages inside</h3>
              {inside.map((p) => (
                <button key={p.id} type="button" className="note-side-row" onClick={() => openGrid(p.id)}>
                  {p.name}
                </button>
              ))}
            </section>
          )}
          <OnGrids page={space.id} />
        </>
      }
    >
      {(ribbon) => (
        <div className="note-inner note-page-body" data-size={body?.size ?? "m"}>
          {body ? <RichNote note={{ ...body, name: space.name }} page={space.id} ribbon={ribbon} /> : <div className="note-page-wait"><Loading size="small">Opening the note…</Loading></div>}
        </div>
      )}
    </NoteFrame>
  );
}

const placeOf = (ui: ReturnType<typeof getUi>): React.CSSProperties => {
  const i = floorInsets(ui);
  return { left: i.left, right: i.right, top: i.top, bottom: i.bottom };
};

/** the note's name over its words, written in place: Enter goes on to the words, Esc takes back what was typed */
function Title({ name, canWrite, onRename, max = 80 }: { name: string; max?: number; canWrite: boolean; onRename(name: string): void }) {
  const [title, setTitle] = useState(name);
  useEffect(() => setTitle(name), [name]);
  const commit = () => {
    const t = title.replace(/\s+/g, " ").trim().slice(0, max);
    if (!t) return setTitle(name);
    if (t !== name) onRename(t);
  };
  return (
    <input
      className="note-page-title"
      value={title}
      readOnly={!canWrite}
      aria-label="The note's title"
      placeholder="Untitled note"
      data-own-esc
      onChange={(e) => setTitle(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
          (document.querySelector(".note-page .note-rendered") as HTMLElement | null)?.focus();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setTitle(name);
          const el = e.target as HTMLInputElement;
          // (the blur would write what state still holds: the old name is put back first)
          requestAnimationFrame(() => el.blur());
        }
      }}
    />
  );
}

/**
 * A grid's own note, full size (2026-11-26, from the side menu's Notes): the same note as its card, over its grid,
 * written in the same editor. Its path goes back to where it is: the grid (which closes this and shows the grid),
 * and the section it sits in. "Show it on the grid" frames its card; "Make it a page" moves its words to a page.
 */
export function GridNoteFull({ board, noteId, gridName }: { board: string; noteId: string; gridName: string }) {
  const ui = useUi();
  const st = useAppState();
  const note = st.notes[noteId];
  const section = note ? st.sections[note.sectionId] : undefined;
  const path: { id: string; name: string }[] = [];
  for (let s = section, n = 0; s && n < 16; s = s.parent ? st.sections[s.parent] : undefined, n++) path.unshift({ id: s.id, name: s.name });
  const canWrite = getUi().role !== "viewer";
  const close = () => setUi({ noteOpen: null });
  // Esc (once the words are let go of) or Back: the grid as it was (lib/wayBack.ts)
  useWayBack(close);
  const showOnGrid = () => {
    close();
    requestSnap({ kind: "object", id: noteId });
  };
  // a page's card opens the page itself
  useEffect(() => {
    if (note?.ref) {
      close();
      openGrid(note.ref);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.ref]);
  return (
    <NoteFrame
      place={placeOf(ui)}
      hook={{ "data-grid-note": noteId }}
      lead={<BackToGrid onClick={close} />}
      path={
        <>
          <button type="button" className="note-page-crumb is-grid" onClick={close} data-tip="Back to the grid">
            {gridName}
          </button>
          {path.map((s) => (
            <button key={s.id} type="button" className="note-page-crumb" onClick={() => (close(), requestSnap({ kind: "section", id: s.id }))}>
              {s.name}
            </button>
          ))}
        </>
      }
      name={note?.name || "Note"}
      text={note ? note.text : null}
      canWrite={canWrite && !!note}
      write={(md) => updateNoteText(noteId, md)}
      acts={
        <button type="button" className="rich-btn" aria-label="Show it on the grid" data-tip="Show it on the grid" onClick={showOnGrid} data-note-show>
          <MenuGlyph mark="onGrid" />
        </button>
      }
      more={
        canWrite && note
          ? [
              {
                label: "Make it a page",
                hint: "In Notes; the card stays, showing it",
                action: () =>
                  void makeNotePage(board, noteId).then((r) => {
                    if (typeof r === "string") return toast(r, "bad");
                    close();
                    openGrid(r.id);
                  }),
              },
            ]
          : undefined
      }
      title={<Title name={note?.name ?? "A note"} canWrite={canWrite && !!note} onRename={(name) => renameNote(noteId, name)} max={120} />}
    >
      {(ribbon) => (
        <div className="note-inner note-page-body" data-size={note?.size ?? "m"}>
          {note ? <RichNote note={note} ribbon={ribbon} /> : <div className="note-page-wait">{st.sections && Object.keys(st.sections).length ? "This note isn't on the grid any more." : <Loading size="small">Opening the note…</Loading>}</div>}
        </div>
      )}
    </NoteFrame>
  );
}

/** the grids a note page stands on, each a way back to it there */
function OnGrids({ page }: { page: string }) {
  const all = useGridNotes(false);
  const rows = useGrids();
  const full = useFullGridServer();
  useEffect(() => {
    if (full) void loadGridNotes();
  }, [full, page]);
  const on = gridsShowing(page, all)
    .map((g) => rows.find((b) => b.id === g))
    .filter((b): b is BoardRow => !!b);
  if (!on.length) return null;
  return (
    <section aria-label="On grids">
      <h3>On grids</h3>
      {on.map((g) => (
        <button
          key={g.id}
          type="button"
          className="note-side-row"
          onClick={() => {
            const card = all[g.id]?.find((n) => n.ref === page);
            openGrid(g.id);
            if (card) setTimeout(() => requestSnap({ kind: "object", id: card.id }), 900);
          }}
        >
          {g.name}
        </button>
      ))}
    </section>
  );
}
