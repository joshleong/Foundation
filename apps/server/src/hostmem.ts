import { childOptions, execFileSyncChild, type ExecFileSyncOptions } from "./child.ts";
import { freemem } from "node:os";

/**
 * The memory a new process could be given, in bytes, from what `vm_stat` prints: the pages that are free, inactive,
 * speculative or purgeable. Null when the text isn't vm_stat's.
 */
export function availableFromVmStat(out: string): number | null {
  const page = Number(/page size of (\d+) bytes/.exec(out)?.[1]);
  if (!Number.isFinite(page) || page <= 0) return null;
  const pages = (name: string) => Number(new RegExp(`^Pages ${name}:\\s+(\\d+)\\.`, "m").exec(out)?.[1] ?? NaN);
  const free = pages("free");
  if (!Number.isFinite(free)) return null;
  const more = ["inactive", "speculative", "purgeable"].map(pages).filter(Number.isFinite);
  return (free + more.reduce((a, b) => a + b, 0)) * page;
}

/**
 * The memory this computer could give a new process. On a Mac `os.freemem()` counts only untouched pages (a few
 * hundred MB on a 64 GB Mac with most of it reclaimable), so there it is read from vm_stat.
 */
export function availableMemory(): number {
  if (process.platform === "darwin") {
    try {
      const n = availableFromVmStat(String(execFileSyncChild("/usr/bin/vm_stat", [], childOptions<ExecFileSyncOptions>({ extras: [] }, { encoding: "utf8", timeout: 2000 }))));
      if (n !== null) return n;
    } catch {
      // no vm_stat: the count below
    }
  }
  return freemem();
}
