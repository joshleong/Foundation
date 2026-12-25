/**
 * The deck pinned to the clipboard's top: capture, record, meet, and what a recording is made with.
 *
 * The switches only say what will be opened. The microphone, the computer's sound and the screen
 * open on a press of Record or Meeting, in this window, and the browser asks which screen first:
 * nothing of ours is moved or folded until that is answered. The camera opens on its own press,
 * to be framed, and goes with the next recording.
 */
import { useEffect, useState } from "react";
import { useCamera } from "./CameraPreview";
import { COUNTDOWNS, engineFor, type Choices } from "./choices";
import { CaptureGlyph, CountGlyph, MeetingGlyph, RegionGlyph, SoundGlyph, VideoGlyph, WordsGlyph } from "./glyphs";
import { LiveControls } from "./LiveTake";
import { startSession, useLive } from "./session";
import { ENGINE_NAME, ENGINE_NOTE, findEngines, type Engine } from "./speech";
import { CameraGlyph, MicGlyph } from "../shell/glyphs";

const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

function Switch({ on, name, tip, glyph, onPress }: { on: boolean; name: string; tip: string; glyph: React.ReactNode; onPress: () => void }) {
  return (
    <button type="button" className={`cb-switch${on ? " is-on" : ""}`} aria-pressed={on} aria-label={tip} data-tip={tip} onClick={onPress}>
      {glyph}
      <span>{name}</span>
    </button>
  );
}

export function Deck({ shown, native, compact, canCapture, hotkey, area, choices, choose, onCapture }: { shown: boolean; native: boolean; /** a clip is open under it: only the starts, on one line */ compact: boolean; canCapture: boolean; hotkey: boolean; /** whether this window has the room to pull an area in */ area: boolean; choices: Choices; choose: (patch: Partial<Choices>) => void; onCapture: () => void }) {
  const live = useLive();
  const camera = useCamera(shown && !live);
  const [engines, setEngines] = useState<Engine[] | null>(null);
  useEffect(() => {
    if (shown) void findEngines().then(setEngines);
  }, [shown]);
  if (live) return <LiveControls live={live} native={native} />;

  const engine = engineFor(choices, engines ?? []);
  const start = (kind: "video" | "audio") => {
    const seat = camera.take();
    if (kind === "audio") seat?.track.stop();
    startSession({ kind, mic: choices.mic, sound: choices.sound, camera: kind === "video" ? seat : undefined, engine, keepSound: choices.keepSound, countdown: choices.countdown, area: area && choices.area });
  };
  const nextCount = COUNTDOWNS[(COUNTDOWNS.indexOf(choices.countdown) + 1) % COUNTDOWNS.length];

  return (
    <section className={`cb-deck${compact ? " is-compact" : ""}`} aria-label="Record">
      <div className="cb-starts">
        <button type="button" className="cb-start" onClick={() => (camera.off(), onCapture())} disabled={!canCapture} data-capture-new>
          <CaptureGlyph size={22} />
          <b>Capture</b>
          <span>{hotkey ? "Win Shift S" : "A picture"}</span>
        </button>
        <button type="button" className="cb-start is-record" onClick={() => start("video")} disabled={!canShare || !camera.ready} data-record>
          <VideoGlyph size={22} />
          <b>Record</b>
          <span>Your screen</span>
        </button>
        <button type="button" className="cb-start" onClick={() => start("audio")} disabled={(!choices.mic && !choices.sound) || (!canShare && !choices.mic)} data-meeting>
          <MeetingGlyph size={22} />
          <b>Meeting</b>
          <span>Take notes</span>
        </button>
      </div>
      {!compact && <div className="cb-switches" role="group" aria-label="What to record with">
        <Switch on={choices.mic} name="Mic" tip="Your microphone" glyph={<MicGlyph />} onPress={() => choose({ mic: !choices.mic })} />
        <Switch on={choices.sound} name="Sound" tip="The computer's sound" glyph={<SoundGlyph />} onPress={() => choose({ sound: !choices.sound })} />
        <Switch on={camera.on} name="Camera" tip="Your camera, in recordings" glyph={<CameraGlyph />} onPress={camera.toggle} />
        <Switch on={choices.words} name="Words" tip="Write down what is said" glyph={<WordsGlyph />} onPress={() => choose({ words: !choices.words })} />
        {area && <Switch on={choices.area} name="Area" tip="Record a part of the screen" glyph={<RegionGlyph />} onPress={() => choose({ area: !choices.area })} />}
        <button type="button" className={`cb-switch${choices.countdown ? " is-on" : ""}`} aria-label={`Countdown: ${choices.countdown ? `${choices.countdown} seconds` : "off"}`} data-tip="Countdown before a recording" onClick={() => choose({ countdown: nextCount })}>
          <CountGlyph />
          <span>{choices.countdown ? `${choices.countdown} s` : "No wait"}</span>
        </button>
      </div>}
      {camera.controls}
      {!compact && choices.words && engines && (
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
      {!compact && (
        <label className="cb-keep">
          <input type="checkbox" checked={choices.keepSound} onChange={(e) => choose({ keepSound: e.target.checked })} />
          <span>Keep a meeting's sound</span>
        </label>
      )}
    </section>
  );
}
