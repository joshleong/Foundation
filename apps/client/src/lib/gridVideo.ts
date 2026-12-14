import { camera, FAR_ZOOM, onCamera } from "../state/camera";

/** One owner for playback. A source can arrive later than the card (desktop fetch), and
 * a mute change, new source or browser autoplay must never wake a hidden clip. */
export function followGridVideo(video: HTMLVideoElement, autoplay: boolean, muted: boolean, visible: boolean) {
  video.muted = muted;
  const sync = () => {
    const play = autoplay && visible && !document.hidden && camera.scale >= FAR_ZOOM;
    if (play && video.paused) void video.play().catch(() => {});
    else if (!play && !video.paused) video.pause();
  };
  sync();
  if (!autoplay || !visible) return;
  let far = camera.scale < FAR_ZOOM;
  const off = onCamera((c) => {
    if (far === (c.scale < FAR_ZOOM)) return;
    far = c.scale < FAR_ZOOM;
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  return () => {
    off();
    document.removeEventListener("visibilitychange", sync);
  };
}
