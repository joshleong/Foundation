#!/usr/bin/env node
/**
 * WoodForm's editor, served in the machine (2026-12-13; `hosted.json` → start). Josh: the page beside the machine
 * "doesn't seem to work, or be visually connected to the VM". Vision's own browser edition keeps its designs in the
 * browser's storage and stopped at its first read of it in the page card's frame (which has no origin of its own), so
 * it never showed the machine's project. This page is the project itself:
 *
 *   GET /             the editor: the organiser drawn from above, its values, its checks
 *   GET /design.json  the project as the page draws it, computed by Vision's own package (lists.mjs) from
 *                     $VISION_PROJECT, read again whenever the file changes
 *
 * It writes nothing. An edit leaves the page through the grid: the page says its parameters to Foundation through the
 * frame's bridge (`foundation:output`, port `parameters`, rows of name and value), the page card's `parameters` wire
 * carries them into the machine's `parameters` port, Foundation's loader writes them as /foundation/in/parameters.csv
 * and runs import.mjs (WoodForm's schema, the old file kept under history/), and the page reads the project again.
 * Opened in a tab (no grid round it) it is the same drawing, and says that edits are made on the grid.
 *
 * Answers anyone (Access-Control-Allow-Origin: *): the frame has no origin of its own, and the machine's port is
 * published on 127.0.0.1 only. Only GET (and the preflight a read with headers of its own asks first). Environment: FOUNDATION_APP, VISION_PROJECT, HOST, PORT (the loader's).
 */
import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { listsOf } from "./lists.mjs";

const ROOT = process.env.FOUNDATION_APP || "/foundation/app";
const PROJECT = process.env.VISION_PROJECT || "/work/project.woodform.json";
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 1420);

await import(pathToFileURL(join(ROOT, "tools/foundation-tool/hooks.ts")).href);
const wf = await import(pathToFileURL(join(ROOT, "packages/woodform/src/index.ts")).href);

const r1 = (n) => Math.round(n * 10) / 10;

// ---------- the organiser from above: each part's footprint, from where WoodForm places it ----------

/** a point of a part (its own x along l, y along w) on the plan (x right, y back), by how the part stands */
function onPlan(p, [u, v]) {
  const { x, y, stand } = p.place;
  if (stand === "flaty") return [x - v, y + u];
  return [x + u, y + v];
}
const path = (pts) => `M${pts.map(([a, b]) => `${r1(a)} ${r1(b)}`).join("L")}Z`;

/** a pocket's outline in its tray's coordinates */
function pocketOutline(k) {
  const pts = [];
  const turn = (a, b) => {
    const t = (k.rot * Math.PI) / 180;
    return [k.x + a * Math.cos(t) - b * Math.sin(t), k.y + a * Math.sin(t) + b * Math.cos(t)];
  };
  if (k.shape === "free" && k.points?.length) return k.points;
  if (k.shape === "round") {
    for (let i = 0; i < 32; i++) pts.push(turn((k.l / 2) * Math.cos((i / 32) * 2 * Math.PI), (k.w / 2) * Math.sin((i / 32) * 2 * Math.PI)));
    return pts;
  }
  // a slot is a rect with ends as round as it is wide; a rect has its own corner radius
  const r = Math.min(k.shape === "slot" ? k.w / 2 : k.r || 0, k.w / 2, k.l / 2);
  const hl = k.l / 2 - r;
  const hw = k.w / 2 - r;
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      pts.push(turn(cx + r * Math.cos(a), cy + r * Math.sin(a)));
    }
  };
  corner(hl, hw, 0);
  corner(-hl, hw, Math.PI / 2);
  corner(-hl, -hw, Math.PI);
  corner(hl, -hw, (3 * Math.PI) / 2);
  return pts;
}

function planOf(parts) {
  const shapes = [];
  for (const p of [...parts].sort((a, b) => a.place.z - b.place.z)) {
    const { x, y, stand } = p.place;
    let outline;
    if (stand === "flat" || stand === "flaty") outline = p.outline.map((q) => onPlan(p, q));
    else if (stand === "x") outline = [[x, y], [x + p.l, y], [x + p.l, y + p.t], [x, y + p.t]];
    else if (stand === "y") outline = [[x, y], [x + p.t, y], [x + p.t, y + p.l], [x, y + p.l]];
    else outline = [[x, y - p.w], [x + p.t, y - p.w], [x + p.t, y], [x, y]];
    shapes.push({ kind: p.kind, name: p.name, d: path(outline) });
    if (p.kind === "tray") for (const k of p.pockets ?? []) shapes.push({ kind: "pocket", name: k.label || p.name, d: path(pocketOutline(k).map((q) => onPlan(p, q))) });
  }
  // the organiser's outside is its floor (a divider's tenon through a wall stands proud of it, and is drawn so)
  const xs = [];
  const ys = [];
  const floor = shapes.filter((s) => s.kind === "floor");
  for (const s of floor.length ? floor : shapes) for (const m of s.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) xs.push(Number(m[1])), ys.push(Number(m[2]));
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys), shapes };
}

// ---------- the project, as the page draws it ----------
let cache = null;
function design() {
  const st = statSync(PROJECT);
  if (cache && cache.mtime === st.mtimeMs && cache.size === st.size) return cache.body;
  const parsed = wf.parseDesign(JSON.parse(readFileSync(PROJECT, "utf8")));
  if (!parsed.ok) throw new Error(`${PROJECT} is not a WoodForm design: ${parsed.why}`);
  const d = parsed.design;
  const { lists, parts, nest, found } = listsOf(wf, d);
  const plan = planOf(parts);
  const t = wf.tally(found);
  const [, ...params] = lists.parameters;
  const body = JSON.stringify({
    name: d.name,
    at: st.mtimeMs,
    params: params.map(([name, label, value, unit]) => ({ name, label, value: String(value), unit })),
    stocks: d.stocks.map((s) => ({ id: s.id, name: s.name })),
    plan,
    height: Math.max(...parts.map((p) => p.place.z + (p.place.stand === "flat" || p.place.stand === "flaty" ? p.t : p.place.stand === "post" ? p.l : p.w))),
    parts: parts.length,
    sheets: nest.sheets.length,
    minutes: r1(lists.sheets.slice(1).reduce((m, r) => m + Number(r[8]), 0)),
    checks: found.map((c) => ({ level: c.level, name: c.name, detail: c.detail })),
    fail: t.fail,
    warn: t.warn,
  });
  cache = { mtime: st.mtimeMs, size: st.size, body };
  return body;
}

const send = (res, code, type, body) => {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" });
  res.end(body);
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://editor");
  // a read with headers of its own is asked about first (a CORS preflight): it may GET, nothing more
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "", "access-control-max-age": "600" });
    return res.end();
  }
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "text/plain", "GET only");
  if (url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", PAGE);
  if (url.pathname === "/design.json") {
    try {
      return send(res, 200, "application/json", design());
    } catch (e) {
      return send(res, 500, "application/json", JSON.stringify({ error: e.message }));
    }
  }
  send(res, 404, "text/plain", "not here");
}).listen(PORT, HOST, () => process.stdout.write(`WoodForm editor on ${HOST}:${PORT}, ${PROJECT}\n`));

// ---------- the page ----------
const PAGE = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WoodForm</title>
<style>
:root{--paper:#f6f5f2;--face:#fff;--ink:#1d1d1b;--soft:#5d5c58;--faint:#8f8d87;--line:#e3e1dc;--line2:#cfccc5;
--wood:#e8d9bf;--wood-edge:#b99a6b;--tray:#d9c4a0;--pocket:#f6f5f2;--accent:#2f6fde;--ok:#2f9e5b;--warn:#c98a12;--bad:#d1453b;--wire:#7d8fb3}
@media (prefers-color-scheme:dark){:root{--paper:#161615;--face:#1f1f1d;--ink:#ecebe7;--soft:#b3b1ab;--faint:#7c7a75;--line:#2e2d2a;--line2:#3d3c38;
--wood:#4a3f2e;--wood-edge:#a88a5c;--tray:#5c4d35;--pocket:#1f1f1d;--accent:#e8a33d;--wire:#8a97b0}}
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{font:13px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--paper);color:var(--ink);display:grid;grid-template-columns:minmax(0,1fr) 300px;min-height:100%}
main{padding:20px 20px 16px;display:flex;flex-direction:column;gap:12px;min-width:0}
aside{background:var(--face);border-left:1px solid var(--line);padding:16px;display:flex;flex-direction:column;gap:14px;overflow:auto}
h1{font-size:20px;font-weight:600;margin:0;letter-spacing:-.01em}
.sub{color:var(--soft);font-variant-numeric:tabular-nums}
.plan{flex:1;min-height:0;background:var(--face);border:1px solid var(--line);border-radius:10px;display:flex;align-items:center;justify-content:center;padding:28px}
.plan svg{width:100%;height:100%;overflow:visible}
.s-floor{fill:var(--wood);stroke:var(--wood-edge);stroke-width:1}
.s-wall,.s-divider,.s-runner,.s-wedge,.s-panel{fill:var(--wood-edge);stroke:none}
.s-tray{fill:var(--tray);stroke:var(--wood-edge);stroke-width:1}
.s-pocket{fill:var(--pocket);stroke:var(--wood-edge);stroke-width:.8}
.dim{stroke:var(--faint);stroke-width:1;fill:none}.dimt{fill:var(--soft);font-size:12px;font-variant-numeric:tabular-nums}
h2{font-size:11px;font-weight:600;color:var(--faint);text-transform:uppercase;letter-spacing:.06em;margin:0 0 6px}
.field{display:grid;grid-template-columns:1fr 92px 26px;align-items:center;gap:6px;padding:3px 0}
.field label{color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.field input{font:inherit;font-variant-numeric:tabular-nums;text-align:right;width:100%;padding:4px 7px;border:1px solid var(--line2);border-radius:6px;background:var(--paper);color:var(--ink)}
.field input:focus{outline:2px solid var(--accent);outline-offset:-1px;border-color:transparent}
.field.is-name{grid-template-columns:1fr}.field.is-name input{text-align:left}
.field .u{color:var(--faint);font-size:11px}
.field.is-moved input{border-color:var(--accent)}
.checks{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.checks li{display:grid;grid-template-columns:8px 1fr;gap:8px;align-items:baseline}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);transform:translateY(-1px)}.dot.is-warn{background:var(--warn)}.dot.is-fail{background:var(--bad)}
.checks .more{color:var(--faint);grid-template-columns:1fr;cursor:pointer}
.checks b{font-weight:500}.checks span{color:var(--soft)}
.wire{display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px;color:var(--soft);font-size:12px}
.wire i{width:18px;height:2px;background:var(--wire);border-radius:1px;flex:none;position:relative}
.wire i::after{content:"";position:absolute;right:-3px;top:-2px;width:6px;height:6px;border-radius:50%;background:var(--wire)}
.wire.is-sending i{background:var(--accent)}.wire.is-sending i::after{background:var(--accent)}
.wire.is-bad{color:var(--bad)}
.err{color:var(--bad)}
</style></head>
<body>
<main>
  <div><h1 id="name">WoodForm</h1><div class="sub" id="sub">Reading the project…</div></div>
  <div class="plan" id="plan"></div>
  <div class="wire" id="wire"><i></i><span id="wire-say"></span></div>
</main>
<aside>
  <section><h2>Values</h2><div id="fields"></div></section>
  <section><h2 id="checks-h">Checks</h2><ul class="checks" id="checks"></ul></section>
</aside>
<script>
const framed = window.parent !== window;
const $ = (id) => document.getElementById(id);
let shown = null; // the design as last read
let sent = null;
let openOk = false;
document.addEventListener("click", (e) => { if (e.target.id === "more") { openOk = true; if (shown) draw(shown); } }); // { values, at }: what this page said over the wire, until the project has it
const values = () => Object.fromEntries([...document.querySelectorAll("[data-name]")].map((i) => [i.dataset.name, i.value.trim()]));
const rowsOf = (v) => [["name", "value"], ...Object.entries(v)];
const say = (text, cls = "") => { $("wire").className = "wire " + cls; $("wire-say").textContent = text; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function drawPlan(p) {
  const pad = 46;
  const vb = [p.x - pad, p.y - pad, p.w + pad * 2, p.d + pad * 2];
  // the plan is drawn from above with the front at the bottom: y (back) goes up
  const shapes = p.shapes.map((s) => '<path class="s-' + s.kind + '" d="' + s.d + '"><title>' + esc(s.name) + "</title></path>").join("");
  const x0 = p.x, x1 = p.x + p.w, y0 = p.y, y1 = p.y + p.d;
  const dims =
    '<path class="dim" d="M' + x0 + " " + (y0 - 18) + "H" + x1 + "M" + x0 + " " + (y0 - 24) + "v12M" + x1 + " " + (y0 - 24) + 'v12"/>' +
    '<path class="dim" d="M' + (x1 + 18) + " " + y0 + "V" + y1 + "M" + (x1 + 12) + " " + y0 + "h12M" + (x1 + 12) + " " + y1 + 'h12"/>';
  const t1 = '<text class="dimt" text-anchor="middle" transform="translate(' + (x0 + p.w / 2) + " " + (y0 - 28) + ') scale(1 -1)">' + Math.round(p.w) + " mm</text>";
  const t2 = '<text class="dimt" text-anchor="middle" transform="translate(' + (x1 + 32) + " " + (y0 + p.d / 2) + ') scale(1 -1) rotate(-90)">' + Math.round(p.d) + " mm</text>";
  $("plan").innerHTML = '<svg viewBox="' + vb.join(" ") + '" preserveAspectRatio="xMidYMid meet"><g transform="translate(0 ' + (2 * p.y + p.d) + ') scale(1 -1)">' + shapes + dims + t1 + t2 + "</g></svg>";
}

function drawFields(d) {
  const focused = document.activeElement?.dataset?.name;
  const groups = [["Space", (n) => !n.startsWith("stock.")]];
  for (const s of d.stocks) groups.push([s.name, (n) => n.startsWith("stock." + s.id + ".")]);
  const short = (f) => f.label.replace(/^.*: /, "").replace(/^\w/, (c) => c.toUpperCase());
  const html = groups
    .map(([title, has]) => {
      const fs = d.params.filter((f) => has(f.name));
      return (title === "Space" ? "" : '<h2 style="margin-top:10px">' + esc(title) + "</h2>") +
        fs.map((f) => '<div class="field' + (f.name === "name" ? " is-name" : "") + '" data-for="' + esc(f.name) + '">' +
          (f.name === "name" ? "" : '<label for="f-' + esc(f.name) + '">' + esc(short(f)) + "</label>") +
          '<input id="f-' + esc(f.name) + '" data-name="' + esc(f.name) + '" value="' + esc(f.value) + '" ' + (f.name === "name" ? 'aria-label="Name"' : 'inputmode="decimal"') + (framed ? "" : " readonly") + ">" +
          (f.name === "name" ? "" : '<span class="u">' + esc(f.unit) + "</span>") + "</div>").join("");
    })
    .join("");
  // a field being typed in keeps what is typed: the rest follow the project
  if (!$("fields").children.length) $("fields").innerHTML = html;
  else for (const f of d.params) {
    const i = document.querySelector('[data-name="' + CSS.escape(f.name) + '"]');
    if (i && f.name !== focused && !(sent && sent.values[f.name] !== undefined && sent.values[f.name] !== f.value)) i.value = f.value;
  }
}

function draw(d) {
  shown = d;
  $("name").textContent = d.name;
  const t = d.fail ? d.fail + " fail" : d.warn ? d.warn + " warn" : "all checks ok";
  $("sub").textContent = Math.round(d.plan.w) + " × " + Math.round(d.plan.d) + " × " + Math.round(d.height) + " mm · " + d.parts + " parts on " + d.sheets + " sheet" + (d.sheets === 1 ? "" : "s") + " · " + d.minutes + " min cutting · " + t;
  drawPlan(d.plan);
  drawFields(d);
  // what needs looking at first; the checks that pass fold under one line until asked for
  const li = (c) => '<li><i class="dot is-' + c.level + '"></i><div><b>' + esc(c.name) + "</b> <span>" + esc(c.detail) + "</span></div></li>";
  const bad = d.checks.filter((c) => c.level !== "ok");
  const ok = d.checks.filter((c) => c.level === "ok");
  $("checks-h").textContent = "Checks · " + (bad.length ? bad.length + " to look at" : "all " + ok.length + " ok");
  $("checks").innerHTML = bad.map(li).join("") + (openOk ? ok.map(li).join("") : ok.length ? '<li class="more" id="more">' + (bad.length ? ok.length + " more pass" : "Show what each says") + "</li>" : "");
  for (const el of document.querySelectorAll(".field")) {
    const p = d.params.find((x) => x.name === el.dataset.for);
    const i = el.querySelector("input");
    el.classList.toggle("is-moved", Boolean(p && i && i.value.trim() !== p.value));
  }
}

async function read() {
  try {
    const r = await fetch("/design.json", { cache: "no-store" });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    draw(d);
    if (sent) {
      const back = d.params.every((p) => sent.values[p.name] === undefined || sent.values[p.name] === p.value);
      if (back) { sent = null; say("In the machine: WoodForm took it and drew it again", ""); }
      else if (Date.now() - sent.at > 20000) say("Sent, not back from the machine yet: is the wire into its parameters port still there?", "is-bad");
    } else if (!framed) say("Open on the grid to edit: there, edits go over the wire into the machine", "");
    else if (!$("wire-say").textContent) say("Edits go over the parameters wire into the machine", "");
  } catch (e) {
    $("sub").innerHTML = '<span class="err">' + esc(e.message) + "</span>";
  }
}

// an edit leaves through the grid: the page card's parameters port, then its wire into the machine (Foundation's bridge)
let timer = 0;
function emit() {
  if (!framed || !shown) return;
  const v = values();
  sent = { values: v, at: Date.now() };
  window.parent.postMessage({ type: "foundation:output", port: "parameters", value: rowsOf(v) }, "*");
  say("Sending over the parameters wire…", "is-sending");
}
document.addEventListener("input", (e) => {
  if (!e.target.dataset?.name) return;
  e.target.closest(".field")?.classList.toggle("is-moved", true);
  clearTimeout(timer);
  timer = setTimeout(emit, 700);
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset?.name) { clearTimeout(timer); emit(); } });

read().then(() => {
  // what the page holds goes on its port at once (the same rows as the project: the importer changes nothing)
  if (framed && shown) window.parent.postMessage({ type: "foundation:output", port: "parameters", value: rowsOf(values()) }, "*");
});
setInterval(read, 1500);
</script>
</body></html>`;
