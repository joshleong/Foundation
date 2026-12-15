import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

async function install(folder, repo, revision, hashes, extra = []) {
  const root = resolve(import.meta.dirname, "../../.tools", folder);
  await mkdir(resolve(root, "onnx"), { recursive: true });
  for (const file of ["config.json", "tokenizer.json", "tokenizer_config.json", ...extra, ...Object.keys(hashes)]) {
    const target = resolve(root, file);
    const valid = (data) => file.endsWith(".json") ? !!JSON.parse(data.toString()) : createHash("sha256").update(data).digest("hex") === hashes[file];
    if (await readFile(target).then(valid).catch(() => false)) continue;
    console.log("Downloading", repo, file);
    const response = await fetch("https://huggingface.co/" + repo + "/resolve/" + revision + "/" + file);
    if (!response.ok) throw new Error("Download failed: " + response.status);
    const data = Buffer.from(await response.arrayBuffer());
    if (!valid(data)) throw new Error("Invalid model file: " + file);
    await writeFile(target, data);
  }
  console.log(repo, "is ready in", root);
}

await install("meeting-voice", "onnx-community/Kokoro-82M-v1.0-ONNX", "1939ad2a8e416c0acfeecc08a694d14ef25f2231", {
  "onnx/model.onnx": "8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb",
});
await install("meeting-speech", "Xenova/whisper-base.en", "95bf40a508535962c6483ead40270b2e32267508", {
  "onnx/encoder_model_quantized.onnx": "d0d4e59e2842617b39787cece73d7e8f76f99b1697d3386c0e682eca2269f4a1",
  "onnx/decoder_model_merged_quantized.onnx": "a25afc5858a20aabb7652cb2d555996ebe10691a69bbdb423d5073d52f060325",
}, ["generation_config.json", "preprocessor_config.json"]);
