/**
 * Node's own load step for a test's `registerHooks`. Node 22.18 gives a CommonJS package (react) no source there and
 * then refuses that, so a hook that only passes it on fails: this hands it the file.
 */
import { readFileSync } from "node:fs";
import type { LoadFnOutput, LoadHookContext, LoadHookSync } from "node:module";
import { fileURLToPath } from "node:url";

export function loadNext(url: string, ctx: LoadHookContext, next: Parameters<LoadHookSync>[2]): LoadFnOutput {
  try {
    return next(url, ctx);
  } catch (e) {
    if ((e as { code?: string }).code !== "ERR_INVALID_RETURN_PROPERTY_VALUE" || !url.startsWith("file:")) throw e;
    return { format: "commonjs", source: readFileSync(fileURLToPath(url)), shortCircuit: true };
  }
}
