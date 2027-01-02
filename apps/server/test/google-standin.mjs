/**
 * A stand-in for Google's Interactions API (pictureai.ts): it answers each kind of ask with a picture made here, and
 * keeps what it was sent. Nothing leaves this computer and nothing is paid. The browser checks run it by itself:
 *   node google-standin.mjs <port>      (GET /_seen: what it was asked, pictures as their sizes)
 */
import { createServer } from "node:http";
import { deflateSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};
/** a PNG `w` by `h`, each pixel what `at(x, y)` says: [red, green, blue, how much] */
export function pngOf(w, h, at) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0, i = 0; y < h; y++) {
    raw[i++] = 0;
    for (let x = 0; x < w; x++) for (const v of at(x, y)) raw[i++] = v;
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const sizeOf = (data) => {
  const b = Buffer.from(data, "base64");
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

/** how the stand-in answers: a full picture, a shape on nothing, or a list */
function answerTo(body) {
  const images = body.input.filter((p) => p.type === "image");
  const { w, h } = images.length ? sizeOf(images[0].data) : { w: 640, h: 360 };
  // half as large as it was sent: what comes back is never counted on to be the same size
  const [W, H] = [Math.round(w / 2), Math.round(h / 2)];
  const give = (...list) => ({ id: "i_1", status: "completed", steps: [{ type: "thought", summary: [{ type: "image", mime_type: "image/png", data: pngOf(4, 4, () => [1, 2, 3, 255]).toString("base64") }] }, { type: "model_output", content: list.map((b) => ({ type: "image", mime_type: "image/png", data: b.toString("base64") })) }] });
  const disc = (cx, cy, r, ink) => pngOf(W, H, (x, y) => (Math.hypot(x / W - cx, ((y / H - cy) * H) / W) < r ? [...ink, 255] : [0, 0, 0, 0]));
  const sky = pngOf(W, H, (x, y) => [236 - Math.round((y / H) * 70), 140 + Math.round((x / W) * 60), 70, 255]);
  const text = body.input.filter((p) => p.type === "text").map((p) => p.text).join(" ");
  if (/refuse this/i.test(text)) return { id: "i_1", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: "I can't make that picture." }] }] };
  if (body.response_format.type === "text") return { id: "i_1", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ boxes: [{ box_2d: [250, 125, 750, 500], mask: [[125, 250], [500, 250], [500, 750], [125, 750]], label: "blue mark" }, { box_2d: [350, 560, 650, 900], mask: [[1, 1], [2, 1], [2, 2]], label: "company name" }, { box_2d: ["x"], label: "broken" }] }) }] }] };
  if (body.response_format.background === "transparent") {
    const many = Number(/Return (\d+) separate/.exec(text)?.[1] ?? 1);
    return give(...Array.from({ length: many }, (_, i) => disc(0.3 + i * 0.3, 0.5, 0.12, [50, 91 + i * 60, 180])));
  }
  if (/Decompose/.test(text)) return give(sky, disc(0.3, 0.5, 0.15, [47, 125, 79]), disc(0.7, 0.5, 0.1, [122, 92, 192]));
  return give(sky);
}

export function googleStandin() {
  const seen = [];
  const server = createServer((req, res) => {
    if (req.url === "/_seen") return res.end(JSON.stringify(seen));
    const parts = [];
    req.on("data", (b) => parts.push(b)).on("end", () => {
      const say = (status, json) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(json)));
      // an admin's key is checked against the chat models when it is stored (vendors.ts)
      if (req.method === "GET" && req.url.endsWith("/models")) return say(200, { data: [{ id: "models/gemini-test" }] });
      const body = JSON.parse(Buffer.concat(parts).toString() || "{}");
      seen.push({ url: req.url, key: req.headers["x-goog-api-key"], revision: req.headers["api-revision"], body: { ...body, input: body.input?.map((p) => (p.type === "image" ? { ...p, data: sizeOf(p.data) } : p)) } });
      if (/too many/i.test(JSON.stringify(body.input?.filter((p) => p.type === "text")))) return say(429, { error: { message: "quota" } });
      setTimeout(() => say(200, answerTo(body)), 250);
    });
  });
  return { server, seen };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) googleStandin().server.listen(Number(process.argv[2]), "127.0.0.1");
