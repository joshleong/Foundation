/**
 * How large a margin note's words are drawn (MarginNotes.tsx): their own size at 100 %, a step larger as the camera
 * goes out, so they still read at 60 % (about 11 px on the screen). Two steps, written as `data-grow` on the notes of a
 * section when it crosses one: a zoom restyles a few words twice, never every frame, and nothing is measured. Farther
 * out than that the section is drawn as shapes and a note is a dot (lib/farDetail.ts `data-far`, margin-notes.css).
 */
import { camera, onCamera, paintsScaledLayersInFull } from "../state/camera";
import { drawnScale } from "../state/store";
import { GESTURE_GAP_MS } from "../lib/wheel";

/** the step for a scale: 0 as set, 1 a little larger, 2 the largest (lib/marginNotes.ts NOTE_GROW) */
export const growStep = (scale: number): 0 | 1 | 2 => (scale >= 0.86 ? 0 : scale >= 0.7 ? 1 : 2);

const sections = new Map<string, { els: Set<HTMLElement>; step: number }>();
let stop: (() => void) | null = null;

function paint(scale: number) {
  for (const [id, s] of sections) {
    const step = growStep(drawnScale(scale, id));
    if (step === s.step) continue;
    s.step = step;
    for (const el of s.els) el.dataset.grow = String(step);
  }
}

function watch() {
  // WebKit repaints a scaled board in full: there the words take their size once, when the camera rests
  const wait = paintsScaledLayersInFull();
  let timer = 0;
  let was = camera.scale;
  const off = onCamera((c) => {
    if (c.scale === was) return;
    was = c.scale;
    if (!wait) return paint(was);
    clearTimeout(timer);
    timer = window.setTimeout(() => paint(was), GESTURE_GAP_MS);
  });
  return () => (clearTimeout(timer), off());
}

/** a card's notes in a section, while they are on the page. Returns their removal */
export function watchNoteScale(section: string, el: HTMLElement): () => void {
  let s = sections.get(section);
  if (!s) sections.set(section, (s = { els: new Set(), step: growStep(drawnScale(camera.scale, section)) }));
  s.els.add(el);
  el.dataset.grow = String(s.step);
  stop ??= watch();
  return () => {
    s.els.delete(el);
    if (!s.els.size && sections.get(section) === s) sections.delete(section);
    if (!sections.size) (stop?.(), (stop = null));
  };
}
