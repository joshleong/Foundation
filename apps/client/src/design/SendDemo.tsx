/**
 * `#/design` → Cards → Send to a device: the real rail, the card that asks and the Received rows
 * (send/), fed a stand-in team and stand-in transfers. Nothing here listens or sends: the shell
 * isn't asked, and every press only changes what is drawn.
 */
import { useState } from "react";
import { groupDevices, type Device, type TailnetPeer, type TeamDevice, type Transfer } from "../send/model";
import { RailView } from "../send/SendRail";
import { AskCard } from "../send/SendAsk";
import { ReceivedRow } from "../send/Received";
import "../capture/capture.css";
import "../send/send.css";

const NOW = Date.now();
const fp = (c: string) => c.repeat(64);
const SEEN: Device[] = [
  { fingerprint: fp("a"), alias: "Josh's iPhone", deviceModel: "iPhone", deviceType: "mobile", foundation: "0.3.0", addr: "192.168.1.20:53317", foundBy: "scan", encrypted: true, lastSeen: NOW },
  { fingerprint: fp("b"), alias: "OFFICE-PC", deviceModel: "Windows", deviceType: "desktop", foundation: "0.3.0", addr: "100.64.0.5:53317", foundBy: "tailnet", encrypted: true, lastSeen: NOW },
  { fingerprint: fp("c"), alias: "Pixel 8", deviceModel: "Google", deviceType: "mobile", foundation: null, addr: "192.168.1.31:53317", foundBy: "multicast", encrypted: true, lastSeen: NOW },
  { fingerprint: fp("d"), alias: "Living room TV", deviceModel: null, deviceType: "headless", foundation: null, addr: "192.168.1.40:53317", foundBy: "multicast", encrypted: false, lastSeen: NOW },
];
const owner = (name: string, color: string, id = name) => ({ id, name, color });
const TEAM: TeamDevice[] = [
  { fingerprint: fp("a"), alias: "iPhone", deviceType: "mobile", port: 53317, addresses: ["192.168.1.20"], owner: owner("Josh", "var(--viz-1)"), mine: true, updatedAt: NOW },
  { fingerprint: fp("b"), alias: "Office PC", deviceType: "desktop", port: 53317, addresses: ["100.64.0.5"], owner: owner("Josh", "var(--viz-1)"), mine: true, updatedAt: NOW },
  { fingerprint: fp("e"), alias: "Kai's MacBook", deviceType: "desktop", port: 53317, addresses: ["100.64.0.9"], owner: owner("Kai", "var(--viz-3)"), mine: false, updatedAt: NOW - 86_400_000 },
];
const TAILNET: TailnetPeer[] = [{ isSelf: false, name: "workshop-nuc", dns: "workshop-nuc.tailb45fad.ts.net", os: "linux", online: true, ip: "100.64.0.12" }];

const out = (to: string, state: Transfer["state"], sent: number, total: number, error: string | null = null): Transfer => ({
  id: `out-${to}`, direction: "out", peer: { fingerprint: fp(to), alias: "", deviceType: "desktop" },
  items: [{ id: "1", name: "bracket-rev-c.step", size: total, mime: "application/step", text: null, saved: null }],
  state, sent, total, error, savedTo: [], at: NOW,
});
const OUTGOING: Record<string, Transfer> = { [fp("a")]: out("a", "moving", 18_400_000, 42_000_000), [fp("c")]: out("c", "declined", 0, 1_200_000) };

const ASK: Transfer = {
  id: "ask", direction: "in", peer: { fingerprint: fp("a"), alias: "Josh's iPhone", deviceType: "mobile" },
  items: [
    { id: "p1", name: "IMG_4012.HEIC", size: 2_900_000, mime: "image/heic", text: null, saved: null },
    { id: "p2", name: "IMG_4013.HEIC", size: 3_100_000, mime: "image/heic", text: null, saved: null },
    { id: "p3", name: "IMG_4014.HEIC", size: 2_700_000, mime: "image/heic", text: null, saved: null },
  ],
  state: "asking", sent: 0, total: 8_700_000, error: null, savedTo: [], at: NOW,
};
const WORDS: Transfer = {
  ...ASK, id: "words", state: "done", peer: { fingerprint: fp("e"), alias: "Kai's MacBook", deviceType: "desktop" },
  items: [{ id: "t", name: "words.txt", size: 64, mime: "text/plain", text: "Supplier says the rev C brackets ship Thursday; tracking is 1Z 999 AA1 0123 4567 84", saved: null }],
};
const FILES: Transfer = {
  ...ASK, id: "files", state: "done", at: NOW - 3_600_000,
  items: [
    { id: "f1", name: "quote-0412.pdf", size: 412_000, mime: "application/pdf", text: null, saved: "C:\\Users\\josh\\Downloads\\Foundation\\quote-0412.pdf" },
    { id: "f2", name: "bracket.step", size: 1_800_000, mime: "application/step", text: null, saved: "C:\\Users\\josh\\Downloads\\Foundation\\bracket (2).step" },
  ],
};
const MOVING: Transfer = { ...ASK, id: "moving", state: "moving", sent: 5_100_000 };

function Rail({ width, alone }: { width: number; /** no device answers: still asking, or asked them all */ alone?: "looking" | "looked" }) {
  const [receiving, setReceiving] = useState(true);
  const [said, setSaid] = useState<string | null>(width === 560 ? "Kai's MacBook didn't answer. It may be asleep, or its Receive is off." : null);
  return (
    <div style={{ width }} className="send-demo-pane">
      <RailView
        alias={width === 260 ? "Josh's MacBook Pro" : "Josh's laptop"}
        receiving={receiving}
        looking={alone ? alone === "looking" : width === 400}
        look={{ asked: alone === "looked" ? 253 : 132, of: 253, networks: ["192.168.1.0/24"] }}
        looked
        groups={alone ? groupDevices([], [], [], null, NOW) : groupDevices(SEEN, TEAM, TAILNET, null, NOW)}
        outgoing={alone ? {} : OUTGOING}
        said={said}
        onReceive={setReceiving}
        onLook={() => {}}
        onSend={() => {}}
        onPick={() => {}}
        onAdd={() => {}}
        onRename={() => {}}
        onDismiss={() => setSaid(null)}
      />
      <span className="adapt-w">{width}px</span>
    </div>
  );
}

export function SendDemo() {
  return (
    <>
      {/* in the Clipboard: on its glass, in Today's room */}
      <div className="clipboard-board f-room send-demo" data-send-demo="room">
        <div className="cb-room" aria-hidden />
        <div className="send-demo-row">
          <Rail width={560} />
          <Rail width={400} />
          <Rail width={260} />
        </div>
        <div className="send-demo-row">
          <Rail width={400} alone="looking" />
          <Rail width={400} alone="looked" />
          <div className="cb-rows" style={{ width: 400 }}>
            <ReceivedRow t={MOVING} from="Josh's iPhone" onOpen={() => {}} onCancel={() => {}} />
            <ReceivedRow t={WORDS} from="Kai's MacBook (Kai)" onOpen={() => {}} onCancel={() => {}} />
            <ReceivedRow t={FILES} from="Josh's iPhone" onOpen={() => {}} onCancel={() => {}} />
          </div>
        </div>
      </div>
      {/* over the app, wherever the person is */}
      <div className="send-demo-row" data-send-demo="ask">
        <div style={{ width: 380 }}>
          <AskCard t={ASK} from="Josh's iPhone" onAnswer={() => {}} />
        </div>
        <div style={{ width: 380 }}>
          <AskCard t={{ ...WORDS, state: "asking" }} from="Kai's MacBook (Kai)" onAnswer={() => {}} />
        </div>
      </div>
    </>
  );
}
