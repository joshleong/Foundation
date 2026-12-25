/**
 * `#/design` → Cards → Screens in the room: the Clipboard's Screens pane fed a stand-in room (a
 * Vibe Board showing a grid, a TV at rest, a computer offline, the pairing form) at 560, 400 and
 * 260 px, and the display's own face before it has a grid (its code, then its name at rest). Nothing
 * here asks the server.
 */
import { useState } from "react";
import type { BoardRow } from "../lib/grids";
import type { Screen } from "../screens/api";
import { ScreenFace } from "../screens/ScreenPage";
import { ScreensView } from "../screens/ScreensPane";
import "../capture/capture.css";
import "../send/send.css";
import "../screens/screens.css";

const NOW = Date.now();
const GRIDS = [
  { id: "fan", name: "Fan programme", role: "member" },
  { id: "company", name: "Form Industries", role: "member" },
  { id: "rim", name: "Rim drive v3", role: "member" },
] as unknown as BoardRow[];
const SCREENS: Screen[] = [
  { id: "a", name: "Review wall", kind: "vibe_board", pairedBy: "Josh", pairedAt: NOW, online: true, lastSeen: NOW, showing: { board: "fan", boardName: "Fan programme", section: null, by: "Kai", at: NOW } },
  { id: "b", name: "Lobby TV", kind: "tv", pairedBy: "Josh", pairedAt: NOW, online: true, lastSeen: NOW, showing: null },
  { id: "c", name: "Bench Pi", kind: "browser", pairedBy: "Kai", pairedAt: NOW, online: false, lastSeen: NOW - 86_400_000, showing: null },
];

function Pane({ width, pairing = false, said = null }: { width: number; pairing?: boolean; said?: string | null }) {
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
        onStop={() => {}}
        onForget={() => {}}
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
          <Pane width={400} pairing />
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
