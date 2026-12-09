/**
 * A file dragged over the window (2026-12-09, Josh: "allow me to drag STLs as well onto the form industries page").
 * A page a section hosts is a frame, and a frame takes the drag for itself: the section under it never heard of the
 * file, so nothing could be dropped on PartForm's section or any other hosted page. While files are in the air the
 * body says so (`is-file-drag`) and every frame stands down from the pointer (App.css), so the drop reaches the
 * section; it comes back the moment the drag ends, lands or leaves the window.
 *
 * Only files (an OS drag): a link or text dragged out of a page is the page's own business.
 */

let on = false;
let depth = 0;

const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");

function set(next: boolean) {
  if (on === next) return;
  on = next;
  document.body.classList.toggle("is-file-drag", next);
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.addEventListener(
    "dragenter",
    (e) => {
      if (!hasFiles(e)) return;
      depth++;
      set(true);
    },
    true,
  );
  // a drag that entered over a frame is first seen here, on the first paper it crosses
  window.addEventListener("dragover", (e) => hasFiles(e) && set(true), true);
  window.addEventListener(
    "dragleave",
    (e) => {
      if (!on) return;
      depth = Math.max(0, depth - 1);
      // out of the window altogether (no element it went to)
      if (!e.relatedTarget && depth === 0) set(false);
    },
    true,
  );
  const end = () => {
    depth = 0;
    set(false);
  };
  window.addEventListener("drop", end, true);
  window.addEventListener("dragend", end, true);
  window.addEventListener("blur", end);
}

export const fileDragOn = () => on;
