/**
 * The bar pinned to the clipboard's top. At rest it is one row of marks: capture, record, record a part of the screen, meet, and on its right what
 * the clipboard opens beside itself (the room's screens, other devices). Its options unfold under it, where the four
 * starts stand as cards over what a recording is made with (2026-12-28: "the capture should be smaller icons at the
 * top until it is expanded, as well as the send as feature"). Unfolding is one movement, the drawer's: the bar keeps its
 * height and every button on it its place, and the marks give way to the bar's name where they stand.
 *
 * The switches only say what will be opened. The microphone, the computer's sound and the screen
 * open on a press of Record or Meeting, in this window, and the browser asks which screen first:
 * nothing of ours is moved or folded until that is answered. The camera opens on its own press,
 * to be framed, and goes with the next recording.
 */
import { useEffect, useState } from "react";
import { Check, Drawer } from "./Bits";
import { useCamera } from "./CameraPreview";
import { COUNTDOWNS, engineFor, withChoices, type Choices } from "./choices";
import { CaptureGlyph, CountGlyph, MeetingGlyph, RecordAreaGlyph, SoundGlyph, UnfoldGlyph, VideoGlyph, WordsGlyph } from "./glyphs";
import { LiveControls } from "./LiveTake";
import { startSession, useLive } from "./session";
import { ENGINE_NAME, ENGINE_NOTE, findEngines, type Engine } from "./speech";
import { CameraGlyph, MicGlyph } from "../shell/glyphs";

const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

function Switch({ on, name, tip, glyph, onPress }: { on: boolean; name: string; tip: string; glyph: React.ReactNode; onPress: () => void }) {
  return (
    <button type="button" className={`cb-switch is-source${on ? " is-on" : ""}`} aria-pressed={on} aria-label={tip} data-tip={tip} onClick={onPress}>
      <span className="cb-switch-mark">{glyph}</span>
      <span>{name}</span>
    </button>
  );
}

export interface DeckProps {
  shown: boolean;
  native: boolean;
  /** its options are unfolded */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** a clip is open under it: the camera's picture waits until it is closed */
  aside: boolean;
  canCapture: boolean;
  hotkey: boolean;
  /** whether this window has the room to pull an area in */
  area: boolean;
  choices: Choices;
  choose: (patch: Partial<Choices>) => void;
  onCapture: () => void;
  /** the marks at the bar's right end, and what they unfold */
  beside?: React.ReactNode;
  children?: React.ReactNode;
}

export function Deck({ shown, native, open, onOpen, aside, canCapture, hotkey, area, choices, choose, onCapture, beside, children }: DeckProps) {
  const live = useLive();
  const camera = useCamera(shown && !live);
  const [engines, setEngines] = useState<Engine[] | null>(null);
  useEffect(() => {
    if (shown) void findEngines().then(setEngines);
  }, [shown]);
  if (live) return <LiveControls live={live} native={native} />;

  const engine = engineFor(choices, engines ?? []);
  const start = (kind: "video" | "audio", part = false) => {
    const seat = camera.take();
    if (kind === "audio") seat?.track.stop();
    startSession(withChoices(choices, engines, { kind, area: part, camera: kind === "video" ? seat : undefined }));
  };
  const nextCount = COUNTDOWNS[(COUNTDOWNS.indexOf(choices.countdown) + 1) % COUNTDOWNS.length];
  const heard = choices.mic ? (choices.sound ? "your microphone and the computer's sound" : "your microphone") : choices.sound ? "the computer's sound" : "no sound";

  /** the starts: marks on the bar, or cards under it; `here` says which of the two they are now */
  const starts = (here: boolean) => (
    <div className="cb-starts">
      <button type="button" className="cb-start" onClick={() => (camera.off(), onCapture())} disabled={!canCapture} aria-label="Capture a picture of the screen" data-tip={open ? undefined : "Capture"} data-kbd={open || !hotkey ? undefined : "Win Shift S"} {...(here ? { "data-capture-new": "" } : {})}>
        <CaptureGlyph size={22} />
        <b>Capture</b>
        <span>{hotkey ? "Win Shift S" : "A picture"}</span>
      </button>
      <button type="button" className="cb-start is-record" onClick={() => start("video")} disabled={!canShare || !camera.ready} aria-label="Record your screen" data-tip={open ? undefined : `Record your screen, with ${heard}`} {...(here ? { "data-record": "" } : {})}>
        <VideoGlyph size={22} />
        <b>Record</b>
        <span>Your screen</span>
      </button>
      {area && (
        <button type="button" className="cb-start" onClick={() => start("video", true)} disabled={!canShare || !camera.ready} aria-label="Record a part of the screen" data-tip={open ? undefined : `Record a part of the screen, with ${heard}`} {...(here ? { "data-record-area": "" } : {})}>
          <RecordAreaGlyph size={22} />
          <b>Area</b>
          <span>Part of it</span>
        </button>
      )}
      <button type="button" className="cb-start" onClick={() => start("audio")} disabled={(!choices.mic && !choices.sound) || (!canShare && !choices.mic)} aria-label="Take notes on a meeting" data-tip={open ? undefined : "Meeting: notes, and what is said"} {...(here ? { "data-meeting": "" } : {})}>
        <MeetingGlyph size={22} />
        <b>Meeting</b>
        <span>Take notes</span>
      </button>
    </div>
  );

  return (
    <section className={`cb-deck${open ? " is-open" : ""}`} aria-label="Record">
      <div className="cb-bar">
        <div className="cb-bar-at">
          {starts(!open)}
          <b className="cb-bar-name" aria-hidden={!open}>
            Capture and record
          </b>
        </div>
        <button type="button" className={`cb-round cb-unfold${open ? " is-on" : ""}`} aria-expanded={open} aria-controls="cb-options" aria-label="Recording options" data-tip={open ? "Fold it away" : "Unfold the recording options"} onClick={() => onOpen(!open)}>
          <UnfoldGlyph />
        </button>
        <span className="cb-gap" />
        {beside}
      </div>
      <Drawer id="cb-options" open={open}>
        {starts(open)}
        <div className="cb-switches" role="group" aria-label="What to record with">
          <Switch on={choices.mic} name="Mic" tip="Your microphone" glyph={<MicGlyph />} onPress={() => choose({ mic: !choices.mic })} />
          <Switch on={choices.sound} name="Sound" tip="The computer's sound" glyph={<SoundGlyph />} onPress={() => choose({ sound: !choices.sound })} />
          <Switch on={camera.on} name="Camera" tip="Your camera, in recordings" glyph={<CameraGlyph />} onPress={camera.toggle} />
          <Switch on={choices.words} name="Words" tip="Write down what is said" glyph={<WordsGlyph />} onPress={() => choose({ words: !choices.words })} />
          <button type="button" className={`cb-switch${choices.countdown ? " is-on" : ""}`} aria-label={`Countdown: ${choices.countdown ? `${choices.countdown} seconds` : "off"}`} data-tip="Countdown before a recording" onClick={() => choose({ countdown: nextCount })}>
            <span className="cb-switch-mark" key={choices.countdown}>
              <CountGlyph />
            </span>
            <span>{choices.countdown ? `${choices.countdown} s` : "No wait"}</span>
          </button>
        </div>
        {choices.words && engines && (
          <div className="cb-engine" data-engine={engine ?? "none"}>
            <WordsGlyph size={14} />
            {engine ? (
              <span data-tip={ENGINE_NOTE[engine]}>
                Written down {ENGINE_NAME[engine]}.{engine === "browser" && " Your microphone goes to the browser's maker."}
              </span>
            ) : engines.includes("browser") ? (
              <span>Whisper isn't installed here. This browser can write down your microphone, and sends it to the browser's maker.</span>
            ) : (
              <span>Whisper isn't installed here, so nothing is written down. The sound is kept and can be written down later.</span>
            )}
            {!engine && engines.includes("browser") && (
              <button type="button" className="cb-act" onClick={() => choose({ browserWords: true })}>
                Use the browser's
              </button>
            )}
            {engine === "browser" && (
              <button type="button" className="cb-act" onClick={() => choose({ browserWords: false })}>
                Stop using it
              </button>
            )}
          </div>
        )}
        <Check on={choices.keepSound} onChange={(keepSound) => choose({ keepSound })}>
          Keep a meeting's sound
        </Check>
      </Drawer>
      {!aside && camera.controls}
      {children}
    </section>
  );
}
