import { openGrid } from "./grids";
import { goToPlace } from "./goPlace";
import { joinedRoom, onJoinedChange } from "./huddle";
import { getState, requestSnap, subscribe } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard, onBoardChange } from "../sync/board";
import { GRID, closeTimeline, getTimeline, openGridTimeline, openMeetingTimeline, subscribeTimelines, type Timeline } from "../timeline/model";

const waitMs = 15_000;
const unavailable = "This saved review is unavailable. Check your Grid access.";
const onGrid = () => window.location.hash.startsWith("#/board");
function inCall() {
  const room = joinedRoom();
  return !!document.querySelector(".team-room") || !!room && !["closed", "error"].includes(room.snapshot().status);
}

/** Open the Grid itself even when the original portal is gone. The normal
 * timeline reads this Grid's authorized saves. Never resume an old player. */
export function openSavedHuddles(board: string) {
  if (inCall()) return toast("Finish your call before opening saved Huddles.", "warn");
  if (!board) return;
  openGrid(board);
  if (activeBoard()?.boardId !== board) return toast(unavailable, "warn");
  closeTimeline(GRID);
  openGridTimeline("huddles");
}

/** Only Today’s Play button calls this. Keep the request in this window while
 * the Grid and its own timeline load. No replay intent travels in a URL. */
export function replayActiveReview(board: string, portal: string, review: { id: string; at: number }) {
  if (inCall()) return toast("Finish your call before playing a saved review.", "warn");
  const { id, at } = review;
  if (!board || !portal || !id || !Number.isFinite(at)) return toast(unavailable, "warn");

  // The shell switches the board synchronously. Its document can arrive much
  // later, so don't frame a matching card left over from the previous Grid.
  const navigation = goToPlace(board);
  const target = activeBoard();
  if (target?.boardId !== board) return toast(unavailable, "warn");
  const expires = Date.now() + waitMs;
  const watch = new AbortController();
  const { signal } = watch;
  let request: Timeline["requestedMeeting"];
  let offTimeline: (() => void) | undefined;
  const stop = () => {
    if (signal.aborted) return;
    watch.abort();
    clearTimeout(timeout);
    offBoard();
    offCall();
    offSync();
    offCards();
    offTimeline?.();
    if (request && getTimeline(GRID)?.requestedMeeting === request) closeTimeline(GRID);
  };
  const timeout = setTimeout(() => {
    stop();
    toast("Couldn’t load this review. Check your connection and Grid access.", "warn");
  }, waitMs);
  const current = () => !signal.aborted && !navigation.aborted && activeBoard() === target &&
    onGrid() && !inCall() && Date.now() < expires;
  const hasPortal = () => {
    const card = getState().panels[portal];
    return card?.panel === "huddle" && !card.transcriptOf && card.home !== "chat" && !card.meeting?.private && !card.meeting?.teamSection;
  };
  const accept = (tl: Timeline) => {
    if (!current()) return false;
    const saved = tl.saved?.get(id);
    if (tl.sliceState === "ok" && hasPortal() && saved?.session.board === board &&
        saved.session.huddleId === portal && saved.lines.some(line => line.at === at)) return true;
    toast(unavailable, "warn");
    return false;
  };
  const ready = () => {
    if (!current()) return stop();
    if (target.status !== "live" || !hasPortal()) return;
    offSync();
    offCards();
    requestSnap({ kind: "object", id: portal });
    request = openMeetingTimeline(board, id, at, true, accept);
    if (!request) return stop();
    offTimeline = subscribeTimelines(() => {
      if (getTimeline(GRID)?.requestedMeeting !== request) stop();
    });
  };
  const offBoard = onBoardChange(stop);
  const offCall = onJoinedChange(stop);
  const offSync = target.subscribe(ready);
  const offCards = subscribe(ready);
  navigation.addEventListener("abort", stop, { signal });
  window.addEventListener("foundation:board", stop, { signal });
  window.addEventListener("foundation:open-team-section", stop, { signal });
  window.addEventListener("pagehide", stop, { signal });
  window.addEventListener("hashchange", e => {
    if (!onGrid() || e.newURL && !new URL(e.newURL).hash.startsWith("#/board")) stop();
  }, { signal });
  ready();
}
