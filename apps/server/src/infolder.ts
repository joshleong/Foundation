/**
 * A file inside a folder, by its real path: the one check the plan grid's evidence route and a Vision tool's result
 * share. A path's text being inside the folder isn't enough, since a folder on the way may be a link (a symlink, or a
 * Windows junction, which Node reports as one) to somewhere else.
 */

import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

/**
 * The real path of `rel` under `root` when it is a plain file there: every part of the way (each folder and the file)
 * is itself, not a link, and the real path is inside the folder's own real path. Else null (it isn't there, or it
 * leaves the folder).
 */
export function fileInFolder(root: string, rel: string): string | null {
  const base = resolve(root);
  const path = resolve(base, rel);
  const inside = relative(base, path);
  if (!inside || inside.startsWith("..") || isAbsolute(inside)) return null;
  try {
    let at = base;
    const parts = inside.split(sep);
    for (let i = 0; i < parts.length; i++) {
      at = join(at, parts[i]);
      const st = lstatSync(at);
      if (st.isSymbolicLink()) return null;
      if (i === parts.length - 1 ? !st.isFile() : !st.isDirectory()) return null;
    }
    const real = realpathSync(path);
    return real.startsWith(realpathSync(base) + sep) ? real : null;
  } catch {
    return null;
  }
}
