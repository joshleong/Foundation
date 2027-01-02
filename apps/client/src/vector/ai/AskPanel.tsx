/**
 * The editor's AI tab: what an ask is about, where it may change, what to ask for, what is in the picture, and what came
 * of each ask. Every press that costs says what it costs first. What comes back is always a layer over what was there.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { pictureCost, PICTURE_SIZES, type PictureReady, type PictureSize } from "@foundation/protocol";
import { toast, useUi } from "../../state/ui";
import { activeBoard } from "../../sync/board";
import { IconBtn, Part, Seg, type Option } from "../controls";
import { Icon, type IconName } from "../icons";
import { openDrawing } from "../drawings";
import type { Editor } from "../PluginPanel";
import type { Area, AreaBy, Found } from "./area";
import { ask, askReady, dropJob, findIn, lift, thumb, useJobs, type Asked, type Job } from "./asks";
import type { Subject } from "./place";
import { subjectOf } from "./subject";
import "./ask.css";

/** what the tab and the sheet both have a hand on (VectorEditor.tsx) */
export interface AreaDesk {
  area: Area;
  setArea(a: Area): void;
  by: AreaBy;
  /** the area tool taken up, by hand or as a box */
  take(by: AreaBy): void;
  /** the tool is in hand */
  on: boolean;
  found: readonly Found[];
  setFound(f: Found[]): void;
  /** the found thing pointed at in the list */
  setOver(name: string | null): void;
}

const BYS: ReadonlyArray<Option<AreaBy>> = [{ value: "hand", icon: "lasso", name: "Draw round it by hand", word: "By hand" }, { value: "box", icon: "marquee", name: "Draw a box round it", word: "Box" }];
const SIZES: ReadonlyArray<Option<PictureSize>> = PICTURE_SIZES.map((s) => ({ value: s, name: s, word: s }));
/** dollars, to the nearest cent: what is sent adds a little, as the foot says */
export const price = (d: number) => `$${d.toFixed(2)}`;

export function AskPanel({ ed, desk, known }: { ed: Editor; desk: AreaDesk; /** whether it can be asked, where no server says (#/design) */ known?: PictureReady }) {
  const [ready, setReady] = useState<PictureReady | null>(known ?? null);
  const [lost, setLost] = useState(false);
  const [text, setText] = useState("");
  const [size, setSize] = useState<PictureSize>("2K");
  const [finding, setFinding] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const jobs = useJobs().filter((j) => j.card === ed.card.id);
  const board = activeBoard()?.boardId;
  const see = () => {
    setLost(false);
    if (board && !known) void askReady(board).then(setReady, () => setLost(true));
  };
  useEffect(see, [board]); // eslint-disable-line react-hooks/exhaustive-deps
  const { nodes, picked, art } = ed;
  const subject = useMemo(() => subjectOf(nodes, picked, art), [nodes, picked, art]);
  const { area, found } = desk;
  useEffect(() => setChosen((was) => was.filter((n) => found.some((f) => f.name === n))), [found]);

  const go = (a: Omit<Asked, "subject" | "size"> & Partial<Pick<Asked, "subject" | "size">>) => void ask(ed.card.id, art, { subject, size, ...a });
  const off = ed.viewer || !ready?.ready;
  const cost = (what: Parameters<typeof pictureCost>[0], n = 1, s = size) => pictureCost(what, s, n)!;
  const words = text.trim();
  const change = () => {
    if (!words || off) return;
    go({ what: subject ? "edit" : "make", says: words, ...(subject && area.length ? { area } : {}) });
  };
  const find = async () => {
    if (!subject) return;
    setFinding(true);
    try {
      const things = await findIn(subject, "");
      desk.setFound(things);
      if (!things.length) toast("Nothing in it was told apart", "warn");
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setFinding(false);
    }
  };
  const pickFound = (f: Found, more: boolean) => {
    const next = more ? (chosen.includes(f.name) ? chosen.filter((n) => n !== f.name) : [...chosen, f.name]) : chosen.length === 1 && chosen[0] === f.name ? [] : [f.name];
    setChosen(next);
    desk.setArea(found.filter((x) => next.includes(x.name)).map((x) => ({ pts: x.pts })));
  };

  return (
    <aside className="vector-side vector-ask-side" aria-label="AI" data-vector-ask-panel>
      {ready && !ready.ready && <Shut why={ready.why} />}
      {lost && <p className="v-note is-in">Foundation’s server didn’t say whether this can be used. <button type="button" className="v-link" onClick={see}>Ask again</button></p>}
      <Part name="About" note={area.length ? "only in the area" : undefined}>
        <About subject={subject} />
        {subject && (
          <>
            <div className="v-with">
              <Seg name="An area of it" value={desk.by} mixed={!desk.on} of={BYS} off={ed.viewer} onSet={desk.take} />
              <IconBtn icon="close" name="Clear the area" tip="Clear the area" off={!area.length} onClick={() => (desk.setArea([]), setChosen([]))} />
            </div>
            <p className="v-note">{area.length ? "Only what is inside changes. Shift adds to it, Alt takes away." : "Draw round a part to change only that."}</p>
          </>
        )}
      </Part>

      <Part name={subject ? "Change it" : "Make a picture"}>
        <textarea className="v-words" aria-label={subject ? "What should change" : "What to make"} rows={3} value={text} disabled={off} placeholder={subject ? (area.length ? "A blue ceramic cup" : "Make it evening, with warm light from the left") : "A coffee bag on a stone counter, morning light"} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) (e.preventDefault(), change());
        }} />
        <div className="v-pair">
          <Seg name="How large it comes back" value={size} of={SIZES} off={off} onSet={(v: PictureSize) => setSize(v)} />
          <button type="button" className="f-pill is-primary v-go" disabled={off || !words} onClick={change} data-vector-ask="change">{subject ? "Change" : "Make"} <small>{price(cost("edit"))}</small></button>
        </div>
        {subject && <button type="button" className="v-link" disabled={off || !words} onClick={() => go({ what: "make", says: words, subject: null })}>Or make a new picture from these words</button>}
      </Part>

      {jobs.length > 0 && (
        <Part name="Asked">
          <ul className="v-jobs">{[...jobs].reverse().map((j) => <JobRow key={j.id} job={j} ed={ed} />)}</ul>
        </Part>
      )}

      {subject && (
        <Part name="What is in it" note={found.length ? String(found.length) : undefined} acts={!off && found.length > 0 && <><IconBtn icon="search" name="Look again" off={finding} onClick={() => void find()} /><IconBtn icon="close" name="Put the list away" onClick={() => (desk.setFound([]), setChosen([]))} /></>}>
          {found.length === 0 ? (
            <Row icon="search" name={finding ? "Looking…" : "Find what is in it"} says="Each thing by name, to pick and take out" tag="a few cents" off={off || finding} onClick={() => void find()} id="find" />
          ) : (
            <>
              <ul className="v-found">
                {found.map((f) => (
                  <li key={f.name}>
                    <button type="button" aria-pressed={chosen.includes(f.name)} onPointerEnter={() => desk.setOver(f.name)} onPointerLeave={() => desk.setOver(null)} onFocus={() => desk.setOver(f.name)} onBlur={() => desk.setOver(null)} onClick={(e) => pickFound(f, e.shiftKey || e.ctrlKey || e.metaKey)}>{f.name}</button>
                  </li>
                ))}
              </ul>
              <div className="vector-acts">
                <button type="button" className="f-pill" disabled={off || !chosen.length || chosen.length > 8} onClick={() => go({ what: "cut", says: `Take out ${chosen.join(", ")}`, things: chosen })} data-vector-ask="cut">Take out{chosen.length > 1 ? ` ${chosen.length}` : ""} <small>{price(cost("cut", chosen.length))}</small></button>
              </div>
            </>
          )}
        </Part>
      )}

      {subject && (
        <Part name="In one press">
          {area.length > 0 && <Row icon="lift" name="Lift the area to a layer" says="A copy of what is there" tag="free" off={ed.viewer} id="lift" onClick={() => void lift(ed.card.id, subject, area).then((id) => id && ed.pick([id]), (e: Error) => toast(e.message, "bad"))} />}
          {area.length > 0 && <Row icon="wipe" name="Clear it out of the picture" says="What was behind it is painted in" tag={price(cost("edit"))} off={off} id="clear" onClick={() => go({ what: "edit", says: "Clear it out", words: "Remove what is in the marked area completely, and paint in what would be behind it, so nothing shows it was there.", area })} />}
          <Row icon="cutout" name="Take the background away" says="The main subject, alone" tag={price(cost("cut"))} off={off} id="background" onClick={() => go({ what: "cut", says: "Without its background", things: ["the main subject"] })} />
          <Row icon="layers" name="Split into layers" says="3 to 6 of them, back to front" tag={`up to ${price(cost("layers"))}`} off={off} id="layers" onClick={() => go({ what: "layers", says: "Split into layers", words: "" })} />
          <Row icon="enlarge" name="Make it larger" says="The same picture, in 4K" tag={price(cost("enlarge", 1, "4K"))} off={off} id="enlarge" onClick={() => go({ what: "enlarge", says: "Made larger", size: "4K" })} />
        </Part>
      )}

      <p className="v-note is-foot">What it is about goes to Google when you press. Prices are Google’s for the picture it makes; reading what is sent adds a little. Pictures it makes carry its invisible mark (SynthID).</p>
    </aside>
  );
}

function Shut({ why }: { why: PictureReady["why"] }) {
  const admin = useUi().role === "admin";
  return (
    <div className="v-shut" role="status">
      {why === "viewer" ? "You can look at this drawing, not change it." : why === "elsewhere" ? "Asking costs money, so it works only at the computer this grid’s server runs on." : (
        <>
          <b>It needs a Google key</b>
          <span>{admin ? "Gemini’s key in Settings → Agents, with billing on: the image model has no free use." : "An admin adds Gemini’s key in Settings → Agents."}</span>
          {admin && <a className="f-pill" href="#/settings/agents" onClick={() => openDrawing(null)}>Open Settings</a>}
        </>
      )}
    </div>
  );
}

function About({ subject }: { subject: Subject | null }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let gone = false;
    const t = setTimeout(() => subject && void thumb(subject, 96).then((c) => !gone && box.current?.replaceChildren(c), () => {}), 200);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [subject]);
  if (!subject) return <p className="v-note">The sheet is empty. Say what to make and it goes here.</p>;
  return (
    <div className="v-about">
      <span ref={box} aria-hidden />
      <div>
        <b>{subject.name}</b>
        <small>{subject.ids.length ? "What is picked, as it looks" : "Nothing is picked, so all of it"}</small>
      </div>
    </div>
  );
}

function Row({ icon, name, says, tag, off, id, onClick }: { icon: IconName; name: string; says: string; tag: string; off: boolean; id: string; onClick(): void }) {
  return (
    <button type="button" className="v-row" disabled={off} onClick={onClick} data-vector-ask={id}>
      <Icon of={icon} />
      <span><b>{name}</b><small>{says}</small></span>
      <em>{tag}</em>
    </button>
  );
}

function JobRow({ job: j, ed }: { job: Job; ed: Editor }) {
  const [, tick] = useState(0);
  const going = j.state === "going";
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [going]);
  const made = ed.nodes.filter((n) => j.made.includes(n.id));
  const hidden = made.length > 0 && made.every((n) => n.hidden);
  // before and after: the layer and what it put out of sight change places
  const flip = () => void ed.write({ put: [...made.map((n) => ({ ...n, hidden: hidden ? undefined : true })), ...ed.nodes.filter((n) => j.hid.includes(n.id)).map((n) => ({ ...n, hidden: hidden ? true : undefined }))] });
  return (
    <li className="v-job" data-state={j.state} data-vector-job>
      <div>
        <b>{j.says}</b>
        <small role={going ? undefined : "status"}>{going ? `${Math.floor((Date.now() - j.from) / 1000)} s. It can take a few minutes` : j.state === "failed" ? j.error : made.length ? (hidden ? "Hidden: this is how it was" : "On the sheet, as a layer") : "Its layer was removed"}</small>
      </div>
      {j.state === "done" && made.length > 0 && (
        <>
          <IconBtn icon={hidden ? "eyeOff" : "eye"} name={hidden ? "Show the change" : "Show how it was"} on={hidden} off={ed.viewer} onClick={flip} />
          <IconBtn icon="shapes" name="Pick its layer" onClick={() => ed.pick(j.made)} />
        </>
      )}
      {!going && <IconBtn icon="again" name="Ask the same again" tip="Ask the same again, and pay for it again" off={ed.viewer} onClick={() => void ask(j.card, ed.art, j.ask)} />}
      {!going && <IconBtn icon="close" name="Take this off the list" onClick={() => dropJob(j.id)} />}
    </li>
  );
}
