/**
 * One of the company's own apps hosted in a machine in a section (2026-12-09, Josh: "run our other applications on
 * this computer like creation or control or vision inside VMs inside foundation. pulling out data into primitives
 * and being to input them back in for projects"). The architecture is docs/hosted-apps.md.
 *
 * A recipe is `hosted/<name>/hosted.json` in Foundation's own folder: which sibling checkout it copies in, the image
 * it starts from, the shell lines that prepare it once, the line that serves it and on which port, and the lists it
 * gives (`out`, CSV files under /foundation/out) and takes (`in`, CSV files under /foundation/in). The server reads
 * recipes as untrusted input (parseHostedApp): a recipe names files only by their bare names, inside its own folder,
 * and a sibling only by its folder's name.
 *
 * A machine card that hosts one says which (`MachineState.hosted`). What runs comes from the recipe on disk, never
 * from the card: the card names a recipe, the server looks it up.
 *
 * Pure, so the server, the client and the tests read a recipe the same way.
 */

/** one list an app gives or takes: a CSV file with a header row */
export interface HostedList {
  /** its name on the card and on its port: "flows", "recipes" */
  name: string;
  /** the file under /foundation/out (or /foundation/in): a bare name, "flows.csv" */
  file: string;
  /** what a row is, in words */
  about?: string;
}

export interface HostedApp {
  /** the recipe's folder name: hosted/<name>/hosted.json */
  name: string;
  /** what a person calls it: "Creation" */
  title: string;
  /** the sibling checkout copied into the machine, by its folder's name ("Creation"); absent: the recipe's folder is the app */
  sibling?: string;
  /** the image the machine is prepared from ("node:22-bookworm") */
  image: string;
  /** shell lines run once, in order, in /foundation/app, when the machine is first prepared */
  setup: string[];
  /** the shell line that serves the app, run in /foundation/app each time the machine starts */
  start: string;
  /** the port it serves on inside the machine */
  port: number;
  /** the path that answers 200 once it serves ("/") */
  health: string;
  out: HostedList[];
  in: HostedList[];
  /** runs in the machine and writes each `out` file under /foundation/out: a bare file name beside hosted.json */
  exporter?: string;
  /** runs in the machine, reads each `in` file under /foundation/in and applies it to the app's data */
  importer?: string;
  /** what of the sibling not to copy in: paths inside it ("docs/evidence", "src-tauri") */
  exclude?: string[];
  /** a sentence on what it is, for the menu */
  about?: string;
  /**
   * What the app's own page sends back over the grid (2026-12-13): each name is one of its `in` lists. The page card
   * gets an out port of that name, wired into the machine's in port of the same name when it is laid, and the page
   * says its rows through the frame's bridge (`foundation:output`). The machine's `page` port is wired into the page
   * card, so the card and its machine are joined both ways on the grid.
   */
  page?: { gives: string[] };
}

/** the machine card's out port that carries its page's address, and the page card's in port it is wired into */
export const HOSTED_PAGE_PORT = "page";

/** where things are inside a hosted machine */
export const HOSTED_APP_DIR = "/foundation/app";
export const HOSTED_RECIPE_DIR = "/foundation/hosted";
export const HOSTED_OUT_DIR = "/foundation/out";
export const HOSTED_IN_DIR = "/foundation/in";
/** an outlet id for a hosted app's out list */
export const hostedOutlet = (name: string) => `hosted:${name}`;

/**
 * A machine card's hosted app: which recipe, and how it is going. The card names the recipe; the server writes the
 * rest from what it did (machines.ts and hostedapps.ts).
 */
export interface MachineHosted {
  /** the recipe's name (hosted/<app>/) */
  app: string;
  title: string;
  /** the port the app serves on inside the machine */
  port: number;
  /** ready: prepared, not started; building: its image is being prepared; starting: waiting for it to answer; serving: it answers */
  state: "ready" | "building" | "starting" | "serving" | "error";
  detail?: string;
  /** the prepared image it runs (foundation-hosted-<app>:<key>) */
  image?: string;
  /** the page card beside it, showing the app */
  page?: string;
  /** what was last sent in: the list, how many rows, when, and what the importer said */
  sent?: { list: string; rows: number; at: number; said?: string; ok: boolean };
  at?: number;
}

const NAME = /^[a-z][a-z0-9-]{0,39}$/;
const LIST = /^[a-z][a-z0-9-]{0,39}$/;
const CSV_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.csv$/;
const SCRIPT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.(mjs|js|cjs|sh)$/;
const SIBLING = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const IMAGE = /^[a-z0-9]+([._-][a-z0-9]+)*(\/[a-z0-9]+([._-][a-z0-9]+)*)*(:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?$/;
/** a path inside the sibling: plain segments, no "..", no leading slash, no git pathspec magic */
const INSIDE = /^(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9_.][A-Za-z0-9._\-/]{0,199}$/;

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

function lists(v: unknown, what: string): HostedList[] | string {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 8) return `${what} must be a list of at most 8`;
  const out: HostedList[] = [];
  for (const x of v) {
    const o = x as Record<string, unknown>;
    const name = str(o?.name, 40);
    const file = str(o?.file, 84);
    if (!name || !LIST.test(name)) return `each of ${what} needs a name of lower-case letters, digits and dashes`;
    if (!file || !CSV_FILE.test(file)) return `${what} “${name}”: its file must be a bare .csv name, no folders`;
    if (out.some((l) => l.name === name || l.file === file)) return `${what} “${name}” is named twice`;
    const about = o.about === undefined ? undefined : str(o.about, 200);
    out.push({ name, file, ...(about ? { about } : {}) });
  }
  return out;
}

/**
 * A recipe as read from `hosted/<folder>/hosted.json`, checked: the app, or why it is refused. Nothing in it may name
 * a path outside its own folder or its sibling: files are bare names, the sibling a folder name, `exclude` paths
 * inside the sibling. The server checks again that the scripts exist in the folder (hostedapps.ts).
 */
export function parseHostedApp(raw: unknown, folder: string): { ok: true; app: HostedApp } | { ok: false; why: string } {
  const no = (why: string) => ({ ok: false as const, why });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return no("hosted.json isn't an object");
  const o = raw as Record<string, unknown>;
  const name = str(o.name, 40);
  if (!name || !NAME.test(name)) return no("name must be lower-case letters, digits and dashes");
  if (name !== folder) return no(`name “${name}” isn't its folder's name “${folder}”`);
  const title = str(o.title, 80);
  if (!title) return no("title is missing");
  let sibling: string | undefined;
  if (o.sibling !== undefined) {
    const s = str(o.sibling, 80);
    if (!s || !SIBLING.test(s) || s === "." || s === "..") return no("sibling must be a folder's name, nothing more");
    sibling = s;
  }
  const image = str(o.image, 200);
  if (!image || !IMAGE.test(image)) return no("image isn't an image name an engine takes");
  if (!Array.isArray(o.setup) || o.setup.length > 40 || !o.setup.every((l) => typeof l === "string" && l.length <= 4000)) return no("setup must be a list of shell lines (at most 40)");
  const setup = (o.setup as string[]).map((l) => l.trim()).filter(Boolean);
  const start = str(o.start, 4000);
  if (!start) return no("start is missing");
  const port = o.port;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) return no("port must be a whole number from 1 to 65535");
  const health = o.health === undefined ? "/" : str(o.health, 200);
  if (!health || !health.startsWith("/") || /\s/.test(health)) return no("health must be a path starting with /");
  const out = lists(o.out, "out");
  if (typeof out === "string") return no(out);
  const inn = lists(o.in, "in");
  if (typeof inn === "string") return no(inn);
  const script = (k: "exporter" | "importer"): string | undefined | null => {
    if (o[k] === undefined) return undefined;
    const s = str(o[k], 84);
    return s && SCRIPT.test(s) ? s : null;
  };
  const exporter = script("exporter");
  const importer = script("importer");
  if (exporter === null) return no("exporter must be a bare file name beside hosted.json (.mjs, .js, .cjs or .sh)");
  if (importer === null) return no("importer must be a bare file name beside hosted.json (.mjs, .js, .cjs or .sh)");
  if (out.length && !exporter) return no("out lists need an exporter to write them");
  if (inn.length && !importer) return no("in lists need an importer to apply them");
  let exclude: string[] | undefined;
  if (o.exclude !== undefined) {
    if (!Array.isArray(o.exclude) || o.exclude.length > 40) return no("exclude must be a list of paths inside the sibling");
    for (const p of o.exclude) if (typeof p !== "string" || !INSIDE.test(p)) return no(`exclude: “${String(p).slice(0, 60)}” isn't a path inside the sibling`);
    exclude = (o.exclude as string[]).map((p) => p.replace(/\/+$/, ""));
  }
  const about = o.about === undefined ? undefined : str(o.about, 300);
  let page: { gives: string[] } | undefined;
  if (o.page !== undefined) {
    const p = o.page as Record<string, unknown> | null;
    if (!p || typeof p !== "object" || Array.isArray(p) || !Array.isArray(p.gives) || p.gives.length > 8) return no("page must be { gives: [names of in lists] }");
    const gives: string[] = [];
    for (const g of p.gives) {
      if (typeof g !== "string" || !inn.some((l) => l.name === g)) return no(`page gives “${String(g).slice(0, 40)}”, which isn't one of its in lists`);
      if (!gives.includes(g)) gives.push(g);
    }
    page = { gives };
  }
  return {
    ok: true,
    app: { name, title, ...(sibling ? { sibling } : {}), image, setup, start, port, health, out, in: inn, ...(exporter ? { exporter } : {}), ...(importer ? { importer } : {}), ...(exclude?.length ? { exclude } : {}), ...(about ? { about } : {}), ...(page?.gives.length ? { page } : {}) },
  };
}

/**
 * What an importer said, in words for the card (2026-12-13): a recipe's script may print a line of JSON (Vision's says
 * `{ changed: [{ name, from, to }] }` or `{ error }`); that reads as "height 130 → 160", "no change" or the error.
 * Anything else is shown as it was printed.
 */
export function hostedSaid(said: string | undefined): string | undefined {
  if (!said) return said;
  try {
    const o = JSON.parse(said) as { error?: unknown; changed?: Array<{ name?: unknown; from?: unknown; to?: unknown }> };
    if (typeof o?.error === "string") return o.error;
    if (Array.isArray(o?.changed)) return o.changed.length ? o.changed.map((c) => `${String(c.name)} ${String(c.from)} → ${String(c.to)}`).join(", ") : "no change";
  } catch {
    /* plain words */
  }
  return said;
}

/**
 * Rows as a hosted app's CSV: the first row is the header, CRLF between rows, a field quoted when it holds a comma, a
 * quote or a line break. Rows are a table's as a person sees them (machineio.ts tableRows).
 */
export function rowsToCsv(rows: unknown[][]): string {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
