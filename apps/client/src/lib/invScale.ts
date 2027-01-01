/**
 * Marks that keep their size on the screen (cursors, the crew's, a build's): their layer says one over the camera's
 * scale, for them to be drawn back to size. Written only while the layer holds something: on an empty one it was a
 * restyle and a repaint of the layer on every frame of every zoom.
 */
import { useEffect, type RefObject } from "react";
import { camera, onCamera } from "../state/camera";

export function useInvScale(layer: RefObject<HTMLElement | null>, any: boolean) {
  useEffect(() => {
    if (!any) return;
    const write = (c: { scale: number }) => layer.current?.style.setProperty("--inv-scale", String(1 / c.scale));
    write(camera);
    return onCamera(write);
  }, [layer, any]);
}
