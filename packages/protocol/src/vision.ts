import type { Port } from "./index.ts";

export const VISION_NATIVE = "vision-native";
export const VISION_CAD_EXT = [".stl", ".step", ".stp", ".iges", ".igs", ".obj", ".glb", ".3mf"];
export const VISION_LISTS = ["projects", "systems", "cad"] as const;

/** Only these published tables travel on the board. The window and token stay with the person. */
export function visionPorts(): Port[] {
  return VISION_LISTS.map((id) => ({ id, name: id, dir: "out", type: "table", outlet: id }));
}

interface VisionProject {
  id: string;
  title: string;
  updatedMs?: number;
}

export interface VisionLive {
  format: "vision-foundation/1";
  projects: VisionProject[];
  systems: (VisionProject & { components?: number; connections?: number })[];
}
