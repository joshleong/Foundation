// Browser OAuth leaves this tab and returns to /?arrive. Keep only the grid
// identifiers or a place in ChatForm (its page, or the message an email or a notification named), never an arbitrary redirect or sign-in details.
import { chatPlace, chatWindow, CHAT_PATH } from "../chat/window";

const key = "foundation-meeting-return";

function meeting(query: string) {
  const params = new URLSearchParams(query);
  const board = params.get("board");
  const focus = params.get("focus");
  const id = /^[a-zA-Z0-9_-]{1,200}$/;
  return board && focus && id.test(board) && id.test(focus) ? "?" + new URLSearchParams({ board, focus }) : "";
}

export function rememberMeeting(openChat = false) {
  try {
    const target = meeting(window.location.search) || chatPlace(window.location.hash) || (openChat ? "#/chat" : "");
    if (target) sessionStorage.setItem(key, JSON.stringify({ target, chatWindow, until: Date.now() + 10 * 60_000 }));
    else sessionStorage.removeItem(key);
  } catch { /* Storage may be unavailable in a private tab. */ }
}

export function restoreMeeting() {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw) return "";
    const { target, until, chatWindow: standalone } = JSON.parse(raw);
    if (typeof target !== "string" || !(until > Date.now())) return "";
    const chat = chatPlace(target);
    if (chat && standalone === true) return CHAT_PATH + chat;
    return chat || meeting(target);
  } catch { return ""; }
}
