import type { CSSProperties, ReactNode } from "react";
import { CardBar } from "../components/CardChrome";
import { LoopFace, LoopPress } from "../components/LoopFace";
import { RecordedPill } from "../panels/RecordedPage";
import loop from "./loop-specimen.webm";
import still from "./loop-specimen.webp";

/**
 * Recorded loops, on `#/design` ("Using a card"; components/LoopFace.tsx, panels/RecordedPage.tsx), drawn with the
 * parts the grid's cards wear. The page in them is made up (recorded with scripts/record-loop.mjs).
 */

const AT = new Date(new Date().getFullYear(), 11, 23).getTime();
const NAME = "Sample line";
const nothing = () => {};

function Card({ w = 420, h = 296, state, label, live, children }: { w?: number; h?: number; state: string; label: string; live?: boolean; children: ReactNode }) {
  return (
    <div className="oncall-cell" data-loop-specimen={state}>
      <div className="frame-anchor bar-rise oncall-static" style={{ width: w }}>
        <div className="frame-card panel-card kind-app">
          <CardBar title={NAME} />
          <div className="frame-body panel-body panel-app">
            <div className="panel-inner card-fill" style={{ "--h": `${h}px` } as CSSProperties}>
              <div className={`recorded-page${live ? " is-live" : ""}`}>{children}</div>
            </div>
          </div>
        </div>
      </div>
      <div className="effect-label">{label}</div>
    </div>
  );
}

const Face = ({ id, play = false }: { id: string; play?: boolean }) => <LoopFace id={`design-loop-${id}`} file={loop} still={still} name={NAME} from="top" auto={play} />;

export function LoopDemo() {
  return (
    <>
      <div className="oncall-row">
        <Card state="rest" label="A page at rest plays a short recording of itself and says so. The page isn't loaded.">
          <Face id="rest" play />
          <RecordedPill at={AT} state="rest" name={NAME} onUse={nothing} />
        </Card>
        <Card state="opening" label="Pressed: the page loads underneath, and the recording stays until it has come">
          <Face id="opening" />
          <RecordedPill at={AT} state="opening" name={NAME} />
        </Card>
        <Card state="live" live label="Live: the recording has faded away, and the ring says the pointer is the page's">
          <div className="live-frame is-engaged">
            <div className="frame-poster">
              <div className="frame-poster-name">{NAME}</div>
              <div className="frame-poster-domain">the page itself</div>
            </div>
          </div>
        </Card>
        <Card state="failed" label="The page didn't answer: the recording stays, and the card says why">
          <Face id="failed" />
          <RecordedPill at={AT} state="failed" why="line.example.com didn't answer" name={NAME} onUse={nothing} />
        </Card>
      </div>
      <div className="oncall-row">
        <Card state="narrow" w={240} h={184} label="Narrow: only that it is a recording, and from when">
          <Face id="narrow" />
          <RecordedPill at={AT} state="rest" name={NAME} onUse={nothing} />
        </Card>
        <Card state="reduced" label="For someone who asks for less motion: the still, and a press to play it">
          <Face id="reduced" />
          <LoopPress play={false} reduced press={nothing} name={NAME} />
          <RecordedPill at={AT} state="rest" name={NAME} onUse={nothing} />
        </Card>
        <div className="oncall-cell" data-loop-specimen="bare">
          <div className="frame-anchor chrome-icons oncall-static" style={{ width: 760 }}>
            <div className="frame-card media-card is-bare">
              <div className="frame-body media-body">
                <div className="media-host" style={{ width: 760, height: 220 }}>
                  <LoopFace id="design-loop-bare" file={loop} still={still} name="Sample line, a silent loop" />
                </div>
              </div>
            </div>
          </div>
          <div className="effect-label">A video laid as a loop: only the moving picture, across the top of a section</div>
        </div>
      </div>
    </>
  );
}
