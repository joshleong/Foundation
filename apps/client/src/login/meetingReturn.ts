// Browser OAuth leaves this tab and returns to /?arrive. Keep only the two
// grid identifiers here, never a redirect URL, guest list or sign-in details.
const key = "foundation-meeting-return";

function meeting(query: string) {
  const params = new URLSearchParams(query);
  const board = params.get("board");
  const focus = params.get("focus");
  const id = /^[a-zA-Z0-9_-]{1,200}$/;
  return board && focus && id.test(board) && id.test(focus) ? "?" + new URLSearchParams({ board, focus }) : "";
}

export function rememberMeeting() {
  try {
    const target = meeting(window.location.search);
    if (target) sessionStorage.setItem(key, JSON.stringify({ target, until: Date.now() + 10 * 60_000 }));
    else sessionStorage.removeItem(key);
  } catch { /* Storage may be unavailable in a private tab. */ }
}

export function restoreMeeting() {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw) return "";
    const { target, until } = JSON.parse(raw);
    return typeof target === "string" && until > Date.now() ? meeting(target) : "";
  } catch { return ""; }
}
