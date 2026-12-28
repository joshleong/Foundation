/**
 * The window a room screen follows (lead.ts): it publishes the part of the grid it shows, and the picture
 * it has open full size, while a screen follows it, and says so over the grid, with Stop. Presenting hides the pill with the rest of the
 * chrome, and the screen follows each step, since Present moves this same view.
 */
import { useEffect } from "react";
import { shownPicture } from "../components/ImageView";
import { camera } from "../state/camera";
import { floorInsets, useUi } from "../state/ui";
import { useBoardTick } from "../shell/Presence";
import { listScreens } from "./api";
import { dropFollower, setLeadWindow, stopFollowing, useLead } from "./lead";
import { openView } from "./view";
import "./screens.css";

const PUBLISH_MS = 100;
const CHECK_MS = 5000;
/** a dropped connection takes this window off the grid for a moment: only this many misses in a row end it */
const MISSES = 5;

export function ScreenLead() {
  const board = useBoardTick();
  const { presenting } = useUi();
  const { window: at, screens } = useLead();
  const client = board?.doc.clientID;
  useEffect(() => {
    setLeadWindow(board && client !== undefined ? { board: board.boardId, client } : null);
    return () => setLeadWindow(null);
  }, [board, client]);

  const leading = screens.length > 0;
  useEffect(() => {
    if (!leading || !board) return;
    let last = "";
    const publish = () => {
      if (!camera.width) return;
      const v = openView(camera, floorInsets());
      const picture = shownPicture();
      const key = JSON.stringify([v, picture]);
      if (key === last) return;
      last = key;
      board.awareness.setLocalState({ ...board.awareness.getLocalState(), view: v, picture });
    };
    publish();
    const t = setInterval(publish, PUBLISH_MS);
    return () => {
      clearInterval(t);
      board.awareness.setLocalState({ ...board.awareness.getLocalState(), view: null, picture: null });
    };
  }, [leading, board]);

  // someone else can stop the screen or show it something else: then it no longer follows this window
  useEffect(() => {
    if (!screens.length || !at) return;
    const missed = new Map<string, number>();
    const check = async () => {
      const now = await listScreens().catch(() => null);
      if (!now) return;
      for (const s of screens) {
        const n = now.find((x) => x.id === s.id)?.showing?.follow === at.client ? 0 : (missed.get(s.id) ?? 0) + 1;
        missed.set(s.id, n);
        if (n >= MISSES) dropFollower(s.id);
      }
    };
    const t = setInterval(() => void check(), CHECK_MS);
    return () => clearInterval(t);
  }, [screens, at]);

  if (!leading || presenting) return null;
  return (
    <div className="crew-guide scr-lead f-glass" role="status">
      <span className="crew-guide-dot" />
      <span className="crew-guide-text">
        <b>{screens.map((s) => s.name).join(", ")}</b>
        <span className="crew-guide-note"> {screens.length > 1 ? "follow" : "follows"} your view</span>
      </span>
      <button type="button" className="f-pill crew-guide-back" onClick={() => void Promise.allSettled(screens.map((s) => stopFollowing(s.id)))}>
        Stop
      </button>
    </div>
  );
}
