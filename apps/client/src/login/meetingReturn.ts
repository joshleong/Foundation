// Browser OAuth leaves this tab and returns to /?arrive. Keep only the grid
// identifiers or a place in ChatForm (its page, or the message an email or a notification named), never an arbitrary redirect or sign-in details.
const key = "foundation-meeting-return";

function meeting(query: string) {
  const params = new URLSearchParams(query);
  const board = params.get("board");
  const focus = params.get("focus");
  const id = /^[a-zA-Z0-9_-]{1,200}$/;
  return board && focus && id.test(board) && id.test(focus) ? "?" + new URLSearchParams({ board, focus }) : "";
}

/** ChatForm's own page, one conversation in it, or one message of that conversation */
const chatPlace = (hash: string) => (/^#\/chat(\/[a-zA-Z0-9_-]{1,80}){0,8}$/.test(hash) ? hash : "");

export function rememberMeeting(openChat = false) {
  try {
    const target = meeting(window.location.search) || chatPlace(window.location.hash) || (openChat ? "#/chat" : "");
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
    if (typeof target !== "string" || !(until > Date.now())) return "";
    return chatPlace(target) || meeting(target);
  } catch { return ""; }
}
