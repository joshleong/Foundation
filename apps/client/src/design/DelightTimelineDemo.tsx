/** The tall timeline and the first sign-in's picture (2026-12-28), each its own section of the reference page. */

import { PhotoOfferDemo } from "./PhotoOfferDemo";
import { TimelineStoryDemo } from "./TimelineStoryDemo";

export function DelightTimelineDemo() {
  return (
    <>
      <p className="tldemo-cap">Expanded: under the lanes, what happened in order, each stop with its icon, a small preview and who did it. The stop at the playhead is the filled one.</p>
      <TimelineStoryDemo />
      <p className="tldemo-cap">A new person’s first sign-in offers eight drawn pictures or a photo of their own, once. The same card opens from your profile.</p>
      <PhotoOfferDemo />
    </>
  );
}
