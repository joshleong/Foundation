/**
 * What the built-in browser downloads (hostbrowser.ts), held until a person presses Keep. Josh, on whether an agent's
 * download may land in the archive: "Yes, with a press".
 *
 *  - The browser writes a download only into a holding folder of its own (`<work>/host-browser-downloads/<run>`), named
 *    by the id the browser gave it, never by the name the page gave. Nothing in it is ever opened or run.
 *  - It reaches a grid's files only by `keep`, which only a person's socket calls: the grid is the page card's own, or
 *    the one the person names, and they must see it and be able to write it. It is stored like any upload (archived,
 *    served as a type that can't run) and audited, and the held copy goes.
 *  - Thrown away, too big, not answered in HOLD_MS, or the browser ending: it is deleted. What a server that stopped
 *    hard left behind goes when the browser next starts.
 *  - An agent reads this list and gets a kept file's id on that file's grid. No tool keeps one.
 */

import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { UserInfo } from "@foundation/protocol";
import { audit } from "./audit.ts";
import { workFolder } from "./childenv.ts";
import { one } from "./db.ts";
import { storeFile } from "./files.ts";
import type { CardPage } from "./hostbrowser.ts";
import { canSeeBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";

/** the largest download held (a part's STL, a drawing's PDF); a bigger one is stopped */
export const DOWNLOAD_MAX = 200 * 1024 * 1024;
/** how long a finished download waits for a person's Keep */
export const HOLD_MS = Number(process.env.FOUNDATION_DOWNLOAD_HOLD_MS) || 15 * 60_000;
/** this many coming or held at once: a page that starts more is refused the rest */
export const HELD_AT_ONCE = 10;
/** remembered per run of the browser, the settled ones going first */
const REMEMBERED = 30;
/** a page's word that it is exporting a CSV, and the download it makes, come within this of each other */
const CLAIM_MS = 10_000;

export type DownloadState = "coming" | "held" | "kept" | "dropped" | "failed";
/** a download as people see it */
export interface DownloadInfo {
  id: string;
  name: string;
  /** the site it came from (a host, never the whole address) */
  from: string;
  state: DownloadState;
  got: number;
  total: number;
  at: number;
  /** when it is thrown away, if nobody keeps it */
  until?: number;
  /** the agent whose press began it */
  agent?: string;
  /** why it failed or went */
  note?: string;
  fileId?: string;
  board?: string;
  /** who kept it */
  by?: string;
}
/** whose a download is */
export interface DownloadFrom {
  card?: CardPage;
  agent?: string;
}
interface Download {
  info: DownloadInfo;
  guid: string;
  url: string;
  card?: CardPage;
  timer?: NodeJS.Timeout;
  /** when its progress was last said */
  toldAt?: number;
  /** its page card's CSV is being read as data: not shown until that is settled */
  claimed?: boolean;
  keeping?: boolean;
}
interface Claim {
  card: CardPage;
  url: string;
  name: string;
  at: number;
  kept: Promise<boolean>;
}

/** what an agent is told about a download it began */
export const DOWNLOAD_NOTE =
  "A download is held, not kept: a person must press Keep on the page before it reaches the grid's files, and you can't keep it yourself. Tell them it is waiting, then call browser_downloads with wait to learn when it is kept and get its file_id (add_cad takes a model's file_id).";

/** a download's name, as a file name: its last part, nothing a file system refuses, an ordinary length */
export function downloadName(raw: unknown): string {
  const n = basename(String(raw ?? "").replace(/\\/g, "/"))
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .trim();
  // cut from the middle of a long one: the ending says what it is
  const ext = extname(n).slice(0, 12);
  const short = n.length > 140 ? n.slice(0, 140 - ext.length) + ext : n;
  return short && short !== "." && short !== ".." ? short : "download";
}

const TYPES: Record<string, string> = {
  ".stl": "model/stl", ".obj": "model/obj", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".3mf": "model/3mf",
  ".step": "model/step", ".stp": "model/step", ".iges": "model/iges", ".igs": "model/iges",
  ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".csv": "text/csv", ".txt": "text/plain", ".json": "application/json", ".zip": "application/zip",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
/** the type a kept download is stored as, by its name; anything unknown, and anything a browser would run, is opaque bytes */
export const downloadMime = (name: string) => TYPES[extname(name).toLowerCase()] ?? "application/octet-stream";

function siteOf(url: string): string {
  try {
    const u = new URL(url.replace(/^blob:/i, ""));
    return u.host || "a page";
  } catch {
    return "a page";
  }
}

const HOLDING = "host-browser-downloads";
function empty(dir: string) {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* a file the browser still has open: it goes when the browser next starts */
  }
}

/** one run of the browser's downloads */
export class Downloads {
  /** where the browser writes them */
  readonly dir: string;
  /** how many have begun */
  count = 0;
  private all = new Map<string, Download>();
  private claims: Claim[] = [];
  private over = false;

  constructor(
    private cancel: (guid: string) => void,
    private changed: () => void,
  ) {
    empty(workFolder(HOLDING));
    this.dir = workFolder(HOLDING, randomBytes(6).toString("hex"));
    mkdirSync(this.dir, { recursive: true });
  }

  /** the ones someone may answer for, by the card each came from */
  list(mine: (card: CardPage | undefined) => boolean): DownloadInfo[] {
    return [...this.all.values()].filter((d) => !d.claimed && mine(d.card)).map((d) => ({ ...d.info }));
  }
  has(id: string, mine: (card: CardPage | undefined) => boolean): boolean {
    const d = this.all.get(id);
    return Boolean(d && !d.claimed && mine(d.card));
  }
  /** the ones an agent has begun since there were `count` */
  since(count: number, agent: string): Array<{ id: string; name: string; state: DownloadState }> {
    return [...this.all.values()].filter((d) => !d.claimed && d.info.agent === agent && Number(d.info.id.slice(1)) > count).map(({ info }) => ({ id: info.id, name: info.name, state: info.state }));
  }

  // ---------- what the browser says (CDP's Browser.downloadWillBegin and downloadProgress)

  begins(p: { guid?: unknown; url?: unknown; suggestedFilename?: unknown }, from: DownloadFrom) {
    const guid = String(p.guid ?? "");
    // it is a file's name in the holding folder: only ever an id
    if (!/^[A-Za-z0-9-]{8,64}$/.test(guid)) return;
    if (this.over || this.open().length >= HELD_AT_ONCE) {
      this.cancel(guid);
      if (!this.over) this.refused(guid, p, from);
      return;
    }
    const d = this.add(guid, p, from, "coming");
    const claim = this.claims.find((c) => this.matches(c, d));
    if (claim) this.settleClaim(claim, d);
    this.changed();
  }

  moves(p: { guid?: unknown; totalBytes?: unknown; receivedBytes?: unknown; state?: unknown }) {
    const d = [...this.all.values()].find((x) => x.guid === p.guid);
    if (!d || d.info.state !== "coming") return;
    d.info.got = Math.max(0, Number(p.receivedBytes) || 0);
    d.info.total = Math.max(0, Number(p.totalBytes) || 0);
    if (Math.max(d.info.got, d.info.total) > DOWNLOAD_MAX) {
      this.cancel(d.guid);
      return this.settle(d, "failed", `Bigger than ${DOWNLOAD_MAX / 1024 / 1024} MB, so it was stopped.`);
    }
    if (p.state === "canceled") return this.settle(d, "failed", "The download stopped before it finished.");
    if (p.state !== "completed") {
      if (Date.now() - (d.toldAt ?? 0) < 400) return;
      d.toldAt = Date.now();
      return this.changed();
    }
    d.info.state = "held";
    d.info.total = d.info.got = d.info.total || d.info.got;
    d.info.until = Date.now() + HOLD_MS;
    d.timer = setTimeout(() => d.info.state === "held" && !d.keeping && this.settle(d, "dropped", "Nobody kept it, so it was thrown away."), HOLD_MS);
    d.timer.unref();
    this.changed();
  }

  /**
   * A page card says it is exporting a CSV, which is being read as the card's data. The download the same press makes
   * waits unseen for that: read, it goes; not readable, it is held like any other. Either may be heard of first.
   */
  claim(c: { card: CardPage; url: string; name: string }, kept: Promise<boolean>) {
    const claim: Claim = { ...c, at: Date.now(), kept };
    this.claims = [...this.claims.filter((x) => Date.now() - x.at < CLAIM_MS), claim];
    const d = [...this.all.values()].find((x) => this.matches(claim, x));
    if (d) this.settleClaim(claim, d);
  }
  private matches(c: Claim, d: Download): boolean {
    if (d.claimed || d.keeping || (d.info.state !== "coming" && d.info.state !== "held")) return false;
    if (d.card?.board !== c.card.board || d.card.card !== c.card.card || Math.abs(d.info.at - c.at) > CLAIM_MS) return false;
    return d.url.split("#")[0] === c.url.split("#")[0] || d.info.name === downloadName(c.name);
  }
  private settleClaim(c: Claim, d: Download) {
    // a claim is for one download: the next press makes its own
    this.claims = this.claims.filter((x) => x !== c);
    d.claimed = true;
    void c.kept
      .catch(() => false)
      .then((kept) => {
        d.claimed = false;
        if (kept) {
          if (d.info.state === "coming") this.cancel(d.guid);
          this.all.delete(d.info.id);
          this.settle(d, "dropped");
        } else this.changed();
      });
  }

  // ---------- a person's answer

  /** into the files of the card's own grid, else the grid they name, if they may see and write it */
  async keep(id: string, person: UserInfo, asked: string | undefined): Promise<void> {
    const d = this.all.get(id);
    if (!d) throw new Error("That download isn't here any more.");
    if (d.info.state === "kept" || d.keeping) throw new Error("It's already kept.");
    if (d.info.state !== "held") throw new Error(d.info.state === "coming" ? "It hasn't finished downloading." : "It was thrown away.");
    const board = d.card?.board ?? asked;
    // their role as it is now, not as it was when they opened the browser
    const role = one<{ role: UserInfo["role"] }>("select role from users where id = ?", person.id)?.role;
    if (!board || !role || !one("select 1 from boards where id = ?", board) || !canSeeBoard({ ...person, role }, board)) throw new Error("Keep it on which grid? Open the grid you want it on.");
    requireWriter(person, board);
    d.keeping = true;
    try {
      const body = await readFile(this.path(d));
      const { name, from, agent } = d.info;
      const row = await storeFile(body, { name, mime: downloadMime(name), boardId: board, userId: person.id, about: `Downloaded from ${from} in the built-in browser${agent ? ` by ${agent}` : ""}` });
      Object.assign(d.info, { fileId: row.id, board, by: person.name });
      audit({ actor_kind: "person", actor_id: person.id, actor_name: person.name, board_id: board, door: "socket", action: "browser.download.keep", target: row.id, decision: "allowed", result: "ok", args: { name, from, size: body.length, agent: agent ?? null } });
      this.settle(d, "kept");
    } finally {
      d.keeping = false;
      // its time ran out while it was being kept, and keeping it failed
      if (d.info.state === "held" && Date.now() >= d.info.until!) this.settle(d, "dropped", "Nobody kept it, so it was thrown away.");
    }
  }

  drop(id: string) {
    const d = this.all.get(id);
    if (!d || d.keeping || (d.info.state !== "coming" && d.info.state !== "held")) return;
    if (d.info.state === "coming") this.cancel(d.guid);
    this.settle(d, "dropped", "Thrown away.");
  }

  /** the browser has ended: nothing held outlives it */
  end() {
    this.over = true;
    for (const d of this.open()) if (!d.keeping) this.settle(d, "dropped", "The browser closed before anyone kept it.");
    empty(this.dir);
    // the browser's process may hold a file a moment longer
    setTimeout(() => empty(this.dir), 3000).unref();
  }

  // ---------- an agent's look

  /** wait, at most `ms`, for one that is coming or held to be kept, thrown away or fail */
  async settled(ms: number) {
    const waiting = this.open().filter((d) => !d.claimed);
    const until = Date.now() + ms;
    while (waiting.length && Date.now() < until && !this.over && waiting.every((d) => d.info.state === "coming" || d.info.state === "held")) await new Promise((ok) => setTimeout(ok, 300));
  }
  told(board: string) {
    const all = [...this.all.values()].filter((d) => !d.claimed).reverse();
    return {
      downloads: all.map(({ info: d }) => ({
        id: d.id, name: d.name, from: d.from, state: d.state, bytes: d.total || d.got,
        ...(d.fileId ? (d.board === board ? { file_id: d.fileId, kept_by: d.by } : { kept_by: d.by, note: "It was kept on another grid." }) : {}),
        ...(d.agent ? { by_agent: d.agent } : {}),
        ...(d.note ? { note: d.note } : {}),
      })),
      note: !all.length ? "Nothing has been downloaded since the browser started." : all.some((d) => d.info.state === "held") ? DOWNLOAD_NOTE : "A kept download's file_id is in the grid's files: add_cad takes a model's.",
    };
  }

  // ---------- the parts

  private open = () => [...this.all.values()].filter((d) => d.info.state === "coming" || d.info.state === "held");
  private path = (d: Download) => join(this.dir, d.guid);

  private add(guid: string, p: { url?: unknown; suggestedFilename?: unknown }, from: DownloadFrom, state: DownloadState): Download {
    const url = String(p.url ?? "").slice(0, 100_000);
    const id = `d${++this.count}`;
    const site = siteOf(url);
    const d: Download = {
      guid,
      url,
      card: from.card,
      info: { id, name: downloadName(p.suggestedFilename), from: site === "a page" && from.card ? siteOf(from.card.url) : site, state, got: 0, total: 0, at: Date.now(), ...(from.agent ? { agent: from.agent } : {}) },
    };
    this.all.set(id, d);
    for (const [old, x] of this.all) {
      if (this.all.size <= REMEMBERED) break;
      if (x.info.state !== "coming" && x.info.state !== "held") this.all.delete(old);
    }
    return d;
  }
  private refused(guid: string, p: { url?: unknown; suggestedFilename?: unknown }, from: DownloadFrom) {
    this.add(guid, p, from, "failed").info.note = `${HELD_AT_ONCE} downloads are waiting already: keep or throw away some first.`;
    this.changed();
  }
  private settle(d: Download, state: DownloadState, note?: string) {
    clearTimeout(d.timer);
    d.info.state = state;
    d.info.until = undefined;
    d.info.note = note;
    void this.discard(d);
    this.changed();
  }
  /** its held copy goes; a browser just told to stop may hold the file a moment longer */
  private async discard(d: Download, tries = 5): Promise<void> {
    const gone = await unlink(this.path(d)).then(() => true, (e: NodeJS.ErrnoException) => e.code === "ENOENT");
    if (gone && tries < 5) return;
    if (tries > 0) setTimeout(() => void this.discard(d, tries - 1), 500).unref();
  }
}
