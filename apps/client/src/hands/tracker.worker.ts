/** Finds the hands in a camera's picture, off the page's thread and on this device (README.md). */
import { HandLandmarker } from "@mediapipe/tasks-vision";
import loaderUrl from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmUrl from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import modelUrl from "./hand_landmarker.task?url";
import type { Hand } from "./gesture";

export type ToTracker = { frame: ImageBitmap; t: number };
export type FromTracker = { ready: true } | { failed: string } | { hands: Hand[]; t: number };

const scope = self as unknown as { postMessage(m: FromTracker): void; onmessage: ((e: MessageEvent<ToTracker>) => void) | null; fetch: typeof fetch };
// its own files and nothing else: what the camera sees has no way out of here
const load = scope.fetch.bind(self);
scope.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), self.location.href);
  return url.origin === self.location.origin || url.protocol === "blob:" || url.protocol === "data:" ? load(input, init) : Promise.reject(new Error("The hand tracker reaches only Foundation's own files."));
};

const start = async () => {
  const at = (u: string) => new URL(u, self.location.href).href;
  // the loader leaves its factory on the worker, where the tracker looks for it
  const [model] = await Promise.all([scope.fetch(at(modelUrl)).then((r) => r.arrayBuffer()), import(/* @vite-ignore */ at(loaderUrl))]);
  return HandLandmarker.createFromOptions({ wasmLoaderPath: "", wasmBinaryPath: at(wasmUrl) }, {
    baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate: "CPU" },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
};

const tracker = start();
tracker.then(() => scope.postMessage({ ready: true }), (e: unknown) => scope.postMessage({ failed: e instanceof Error ? e.message : String(e) }));

scope.onmessage = async ({ data: { frame, t } }) => {
  try {
    const found = await tracker;
    const tall = frame.height / frame.width;
    const r = found.detectForVideo(frame, t);
    // the tracker names the hands of a mirrored picture; the camera's is not mirrored
    const hands = r.landmarks.map((points, i): Hand => ({ points, tall, side: r.handedness[i]?.[0]?.categoryName === "Left" ? "right" : "left" }));
    scope.postMessage({ hands, t });
  } catch (e) {
    scope.postMessage({ failed: e instanceof Error ? e.message : String(e) });
  } finally {
    frame.close();
  }
};
