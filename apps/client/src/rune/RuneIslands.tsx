/**
 * A section with a layout Rune cannot draw keeps the complete SectionView.
 * In a plain section, Rune paints the paper and resting cards. The transparent
 * shell holds only the web cards in the same scaled slots, with the same menu.
 */

import { Suspense, lazy, memo, useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { GridTracks } from "@foundation/protocol";
import { AnimatePresence } from "motion/react";
import { MediaView } from "../components/MediaView";
import { NoteView } from "../components/NoteView";
import { SectionView, onCardContextMenu } from "../components/SectionView";
import { TableView } from "../components/TableView";
import { TextView } from "../components/TextView";
import { releaseCard } from "../lib/cardUse";
import { PanelView } from "../panels/PanelView";
import type { Spring } from "../physics/spring";
import { CONTENT_PAD, effectivePos, getState, gridSized, isPanel, sectionRestRect, subscribe, useSection, type Section } from "../state/store";
import { getUi } from "../state/ui";
import { runeImageSrc } from "./imageSrc";
import { isIsland, sectionParents, webSection } from "./scene";

// MapLibre is ~1 MB: load it only when a board has a map
const MapView = lazy(() => import("../components/MapView").then((m) => ({ default: m.MapView })));

interface ViewProps {
  grid: GridTracks;
  engaged: string | null;
  readOnly: boolean;
  getScale(): number;
  zoomSpring: Spring;
}

interface SectionProps extends ViewProps {
  section: Section;
  active: boolean;
  canRemove: boolean;
  parents: Set<string | undefined>;
}

const IslandSection = memo(function IslandSection({ section, grid, engaged, readOnly, getScale, zoomSpring, active, canRemove, parents }: SectionProps) {
  const view = useSection(section.id);
  const web = webSection(section, view, parents);
  const { host, objects, fit, activeObjectId } = view;
  const islands = useMemo(() => {
    if (web) return [];
    const st = getState();
    return objects
      .filter((o) => isIsland(st, o, { imageSrc: runeImageSrc, engaged, readOnly }))
      .map((o) => ({ card: gridSized(o), pos: effectivePos(o) }));
    // The active table and a carry or resize change the islands or their layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [web, objects, activeObjectId, engaged, readOnly, view.availW, view.carry]);
  const getContentScale = useCallback(() => getScale() * fit, [getScale, fit]);

  const editSlot = useRef<HTMLDivElement>(null);
  const note = !web && !readOnly && engaged && engaged === activeObjectId ? getState().notes[engaged] : null;
  const writing = note && !isIsland(getState(), note) ? note.id : null;
  useLayoutEffect(() => {
    if (!writing) return;
    editSlot.current?.querySelector<HTMLElement>('[data-rich-note]:is([data-held], [contenteditable="true"])')?.focus({ preventScroll: true });
    return () => {
      // Selection can change without a pointer press (keyboard, remote removal).
      const st = getState();
      if (getUi().engaged === writing && (st.focusLevel !== "object" || st.activeObjectId !== writing || !st.notes[writing])) releaseCard();
    };
  }, [writing]);

  if (web) return <SectionView section={section} grid={grid} active={active} canRemove={canRemove} getScale={getScale} zoomSpring={zoomSpring} />;
  if (!host && islands.length === 0) return null;
  const rect = sectionRestRect(grid, section);
  return (
    <div className="section-card is-rune-shell" data-section-id={section.id} style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
      <div className="section-body">
        <div className="section-content" style={{ transform: `scale(${fit})` }}>
          {/* A note or sheet that replaces its resting face is already in place. Skip the new-card entrance. */}
          {islands.map(({ card: o, pos }) => {
            const active = activeObjectId === o.id;
            return (
              <div
                key={o.id}
                ref={writing === o.id ? editSlot : undefined}
                className="obj-slot"
                data-obj-id={o.id}
                style={{ left: CONTENT_PAD, top: CONTENT_PAD }}
                onContextMenu={(e) => onCardContextMenu(e, o.id)}
              >
                {isPanel(o) ? (
                  <PanelView panel={o} pos={pos} isActive={active} getScale={getContentScale} />
                ) : "cols" in o ? (
                  <AnimatePresence initial={false}>
                    <TableView table={o} framePos={pos} isActive={active} getScale={getContentScale} />
                  </AnimatePresence>
                ) : "sourceTableId" in o ? (
                  <Suspense fallback={null}>
                    <MapView map={o} framePos={pos} isActive={active} getScale={getContentScale} zoomSpring={zoomSpring} />
                  </Suspense>
                ) : "media" in o ? (
                  <MediaView item={o} pos={pos} isActive={active} getScale={getContentScale} />
                ) : o.line ? (
                  <TextView note={o} pos={pos} isActive={active} getScale={getContentScale} />
                ) : (
                  <AnimatePresence initial={false}>
                    <NoteView note={o} pos={pos} isActive={active} getScale={getContentScale} />
                  </AnimatePresence>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {/* the hosted app fills the section; its ports sit on the section's edges */}
      {host && <PanelView panel={host} pos={{ x: 0, y: 0 }} hosted isActive={view.activeObjectId === host.id} getScale={getScale} />}
    </div>
  );
});

const allSectionsOf = () => getState().allSections;

export function RuneIslands({ sections, activeSectionId, engaged, ...view }: ViewProps & { sections: Section[]; activeSectionId: string }) {
  const all = useSyncExternalStore(subscribe, allSectionsOf);
  const parents = useMemo(() => sectionParents(all), [all]);
  const inUse = engaged && getState().notes[engaged];
  return (
    <>
      {sections.map((section) => (
        <IslandSection
          key={section.id}
          section={section}
          active={section.id === activeSectionId}
          canRemove={sections.length > 1}
          parents={parents}
          engaged={inUse && inUse.sectionId === section.id ? inUse.id : null}
          {...view}
        />
      ))}
    </>
  );
}
