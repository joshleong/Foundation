import type { ChatPlace } from "@foundation/protocol";

/** A link from Copy link carries only ids. The reader always asks their own Foundation server. */
export function gridLinksIn(text: string, origin: string, server?: string): ChatPlace[] {
  if (!text.includes("board=")) return [];
  const plain = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, " ");
  const links: ChatPlace[] = [];
  for (const match of plain.matchAll(/(?:^|[\s<("'\[])((?:https?:\/\/|\/?\?board=)[^\s<>()"'`[\]]+)/gi)) {
    const raw = match[1].replace(/[.,;:!?]+$/, "");
    if (!raw.includes("board=") || raw.includes("\\") || raw.length > 1024) continue;
    let url: URL;
    try {
      url = new URL(raw, origin);
    } catch {
      continue;
    }
    if ((url.origin !== origin && url.origin !== server) || url.username || url.password) continue;
    if (!/^\/(?:index\.html|lobby\.html|chatform\/(?:index\.html)?)?$/.test(url.pathname) || (url.hash && url.hash !== "#/board")) continue;
    const board = url.searchParams.get("board");
    const focus = url.searchParams.get("focus");
    const id = /^[a-zA-Z0-9_-]{1,200}$/;
    if (!board || !id.test(board) || (focus !== null && !id.test(focus)) || url.searchParams.size !== (focus === null ? 1 : 2)) continue;
    if (links.some((p) => p.board === board && p.object === (focus ?? undefined))) continue;
    links.push({ board, ...(focus ? { object: focus } : {}), label: focus || board });
    if (links.length === 3) break;
  }
  return links;
}
