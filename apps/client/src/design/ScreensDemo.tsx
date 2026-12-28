/**
 * `#/design` → Cards → Screens in the room: the Clipboard's Screens pane fed a stand-in room (a
 * Vibe Board showing a grid, a TV at rest, a projector following this window, a computer offline, the
 * pairing form as the tray draws it, without Follow me; grids open in windows to stream: marked, not yet, reconnecting) at 560, 400 and 260 px, and the display's own face before it has a grid (its code, then its name at rest). Nothing
 * here asks the server.
 */
import { useState } from "react";
import type { BoardRow } from "../lib/grids";
import type { Screen } from "../screens/api";
import type { Output } from "../presentation/streamStatus";
import { ScreenFace } from "../screens/ScreenPage";
import { ScreensView } from "../screens/ScreensPane";
import "../capture/capture.css";
import "../send/send.css";
import "../screens/screens.css";

const SECTIONS: Record<string, Array<{ id: string; name: string }>> = { fan: [{ id: "s1", name: "Rotor" }, { id: "s2", name: "Test results" }] };
const sectionsOf = async (board: string) => SECTIONS[board] ?? [];
const NOW = Date.now();
const GRIDS = [
  { id: "fan", name: "Fan programme", role: "member" },
  { id: "company", name: "Form Industries", role: "member" },
  { id: "rim", name: "Rim drive v3", role: "member" },
] as unknown as BoardRow[];
const SCREENS: Screen[] = [
  { id: "a", name: "Review wall", kind: "vibe_board", pairedBy: "Josh", pairedAt: NOW, online: true, lastSeen: NOW, showing: { board: "fan", boardName: "Fan programme", section: "s2", follow: null, by: "Kai", at: NOW } },
  { id: "b", name: "Lobby TV", kind: "tv", pairedBy: "Josh", pairedAt: NOW, online: true, lastSeen: NOW, showing: null },
  { id: "d", name: "Meeting room", kind: "projector", pairedBy: "Josh", pairedAt: NOW, online: true, lastSeen: NOW, showing: { board: "rim", boardName: "Rim drive v3", section: null, follow: 7, by: "Josh", at: NOW } },
  { id: "c", name: "Bench Pi", kind: "browser", pairedBy: "Kai", pairedAt: NOW, online: false, lastSeen: NOW - 86_400_000, showing: null },
];

const WINDOWS: Array<{ name: string; output: Output }> = [
  { name: "Form Industries", output: { id: "w1", boardId: "company", live: true } },
  { name: "Rim drive v3", output: { id: "w2", boardId: "rim", live: false } },
  { name: "Fan programme", output: { id: "w3", boardId: "fan", live: false, reconnecting: true } },
];

function Pane({ width, pairing = false, said = null, lead = true }: { width: number; pairing?: boolean; said?: string | null; lead?: boolean }) {
  const [p, setP] = useState(pairing);
  const [s, setS] = useState(said);
  return (
    <div style={{ width }} className="send-demo-pane">
      <ScreensView
        screens={SCREENS}
        grids={GRIDS}
        current="fan"
        pairing={p}
        busy={null}
        said={s}
        onPairStart={() => setP(true)}
        onPairCancel={() => setP(false)}
        onPair={() => setP(false)}
        onShow={() => {}}
        sectionsOf={sectionsOf}
        onStop={() => {}}
        leading={lead ? ["d"] : null}
        onFollow={() => {}}
        onForget={() => {}}
        windows={lead ? WINDOWS : []}
        stream={lead ? { name: "Fan programme", open() {} } : null}
        onDismiss={() => setS(null)}
      />
      <span className="adapt-w">{width}px</span>
    </div>
  );
}

export function ScreensDemo() {
  return (
    <>
      <div className="clipboard-board f-room send-demo" data-screens-demo="pane">
        <div className="cb-room" aria-hidden />
        <div className="send-demo-row">
          <Pane width={560} said="No screen is showing that code. Check the code on the screen; it changes every 10 minutes." />
          <Pane width={400} pairing lead={false} />
          <Pane width={260} />
        </div>
      </div>
      <div className="send-demo-row" data-screens-demo="faces">
        <div className="scr-demo-face">
          <ScreenFace demo phase={{ at: "pending", code: "K7P3QX", expires: NOW + 9 * 60_000 }} />
        </div>
        <div className="scr-demo-face">
          <ScreenFace demo phase={{ at: "rest", name: "Review wall" }} />
        </div>
      </div>
    </>
  );
}
