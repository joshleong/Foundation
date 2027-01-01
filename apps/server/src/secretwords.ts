/** anything that looks like a secret, out of words before they are shown or kept. Pure: the desktop app's sessions reader carries it too. */
export function scrub(s: string): string {
  return s
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-…")
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, "sk-…")
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, "AIza…")
    .replace(/ABSK[A-Za-z0-9+/=_-]{16,}/g, "ABSK…")
    .replace(/\b(Bearer|Basic)\s+[^\s"']+/gi, "$1 …")
    .replace(/((?:api[_-]?key|token|secret|password|authorization)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1…")
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, "…jwt…")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "…");
}
