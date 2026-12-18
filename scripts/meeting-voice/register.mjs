// Register an existing offline installation on this computer. Nothing runs at login.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
for (const file of ["scripts/meeting-voice/node_modules/@huggingface/transformers/package.json",
  ".tools/meeting-council/onnx/model_quantized.onnx"]) {
  if (!existsSync(join(root, file))) throw new Error("Install the Council model and its dependencies first.");
}
const dir = join(homedir(), ".foundation");
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(join(dir, "meeting-models.json"), JSON.stringify({ root, node: process.execPath }), { mode: 0o600 });
console.log("Foundation can now start these local meeting models when you invite a Council member.");
