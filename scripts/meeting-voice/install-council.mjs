// Optional on the computer inviting Council members. Verify the pinned model before enabling it.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../.tools/meeting-council");
const source = "https://huggingface.co/onnx-community/Qwen2.5-1.5B-Instruct/resolve/d54957e3af1be04546436e874a60fe386041b244/";
const digest = "ee8364373c6fb35644c67fd8127cbee6c3d98ac889f8bb32ea4ac04a29650787";
await mkdir(resolve(root, "onnx"), { recursive: true });
async function verified(file) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) hash.update(part);
  return hash.digest("hex") === digest;
}
for (const name of ["config.json", "tokenizer.json", "tokenizer_config.json", "generation_config.json", "onnx/model_quantized.onnx"]) {
  const file = resolve(root, name);
  if (name.endsWith(".onnx") && await verified(file).catch(() => false)) continue;
  console.log("Installing", name);
  const res = await fetch(source + name);
  if (!res.ok) throw new Error(name + " failed " + res.status);
  await pipeline(res.body, createWriteStream(file + ".part"));
  if (name.endsWith(".onnx") && !await verified(file + ".part")) throw new Error("Model checksum failed");
  await rename(file + ".part", file);
}
console.log("Qwen 2.5 1.5B installed for local Council turns.");
