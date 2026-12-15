/**
 * The bar for sections picked together (2026-12-09, Josh: "shift select multiple sections whether they are blank or
 * filled and have a context menu show up … that allows me to merge or split them"). Shift+click picks sections
 * (store pickSection); from the second one this bar stands over the grid, above the bottom bar: how many, Merge
 * (only when they make a rectangle between them: why not is said in its place), Split each into columns or rows,
 * and letting them go. A right-click on one of them gives the same as a menu (sectionMenu.ts pickedSectionsMenu);
 * Esc lets them go.
 */

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { mergePlan, mergeSections, pickSection, splitSections, useAppState } from "../state/store";
import { useUi } from "../state/ui";

export function PickedSections() {
  const st = useAppState();
  const viewer = useUi().role === "viewer";
  const ids = st.pickedSections.filter((id) => st.sections[id]);
  const on = ids.length > 1 && !viewer;
  useEffect(() => {
    if (!st.pickedSections.length) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, [contenteditable='true']")) return;
      // a menu that is open takes this Esc for itself (it closes); the next one lets the sections go
      if (document.querySelector(".context-menu, .tool-sheet")) return;
      e.stopPropagation();
      pickSection(null, "clear");
    };
    window.addEventListener("keydown", key, { capture: true });
    return () => window.removeEventListener("keydown", key, { capture: true });
  }, [st.pickedSections.length]);
  const plan = on ? mergePlan(ids) : null;
  return (
    <AnimatePresence>
      {on && plan && (
        <motion.div
          className="picked-bar f-glass"
          role="toolbar"
          aria-label={`${ids.length} sections picked`}
          data-picked-bar={ids.length}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 520, damping: 34 }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="picked-bar-n">{ids.length} sections</span>
          {"why" in plan ? (
            <span className="picked-bar-why" data-picked-why>
              {plan.why} to merge
            </span>
          ) : (
            <button type="button" className="f-pill is-accent" data-picked-merge onClick={() => void mergeSections(ids)}>
              Merge
            </button>
          )}
          <button type="button" className="f-pill" data-picked-split="h" data-tip="Split each into two columns" onClick={() => splitSections(ids, "h")}>
            ◫ Split columns
          </button>
          <button type="button" className="f-pill" data-picked-split="v" data-tip="Split each into two rows" onClick={() => splitSections(ids, "v")}>
            ⬓ Split rows
          </button>
          <button type="button" className="sec-tool" aria-label="Let them go" data-tip="Let them go" data-kbd="Esc" data-picked-clear onClick={() => pickSection(null, "clear")}>
            ✕
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
