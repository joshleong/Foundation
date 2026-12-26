/**
 * A picture, a film or a 3D object of a game's art book, as a card (`panel: "artcard"`, docs/art-books.md). The card
 * holds only which item it draws; the item, its verdict and what was said of it are the book's, read live
 * (art/artLive.ts), so a new version or an answer given in the game changes it where it stands.
 *
 * What it shows: the art, whole (its name is on the card's bar); the verdict and who gave it; the last thing said. Its pill (ArtPill) gives
 * a verdict, opens the line for a note or a redraw, and collects it with others; full screen has the same in words.
 * A note is typed or said: the microphone opens on a press, and what was heard goes in the line to be read first.
 */

import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ART_ABOUT, ART_BOOKS, ART_KINDS, ART_NOTE_MAX, artSourceOf, type ArtBookId, type ArtItem, type ArtKind, type ArtVerdict } from "@foundation/protocol";
import { answer, bringMore, clearCollected, collect, collectWith, tell, useArtBook, useArtSight, useCollected, useFresh, useTelling, type ArtBookLive, type ArtSight } from "../art/artLive";
import { CardButton } from "../components/CardChrome";
import { useFullscreenCard } from "../components/Fullscreen";
import { BEARER, fetchFile, serverUrl } from "../lib/api";
import { listen, type Listening } from "../lib/voice";
import { ago } from "../settings/plan";
import { CloseGlyph, MicGlyph, PenGlyph, PlayGlyph, PlusGlyph, RestartGlyph, TickGlyph } from "../shell/glyphs";
import { getState, type PanelMeta } from "../state/store";
import { toast, useUi } from "../state/ui";
import { activeBoard, onBoardChange } from "../sync/board";
import "./artcard.css";

const CadPreview = lazy(() => import("../cad/CadPreview").then((m) => ({ default: m.CadPreview })));

const VERDICT: Record<Exclude<ArtVerdict, "">, string> = { approved: "Approved", disapproved: "Disapproved", redraw: "Redraw asked" };
export const ART_KIND: Record<ArtKind, { one: string; many: string }> = { picture: { one: "Picture", many: "Pictures" }, film: { one: "Film", many: "Films" }, model: { one: "3D object", many: "3D objects" } };

export function ArtCardBody({ panel, isActive }: { panel: PanelMeta; isActive: boolean }) {
  const at = artSourceOf(panel.source);
  if (!at) return <div className="art is-gone">This card names no art.</div>;
  return at.item === ART_ABOUT ? <AboutBook book={at.book} /> : <LiveArt panel={panel} isActive={isActive} book={at.book} id={at.item} />;
}

function LiveArt({ panel, isActive, book, id }: { panel: PanelMeta; isActive: boolean; book: ArtBookId; id: string }) {
  const live = useArtBook(book);
  const item = live.items.get(id) ?? null;
  const picked = useCollected().includes(panel.id);
  const telling = useTelling();
  const full = useFullscreenCard() === panel.id;
  const sight = useArtSight();
  const isNew = useFresh(panel.source!);
  // the line belongs to the selected card: it goes when another is chosen
  const line = telling?.panel === panel.id ? telling : null;
  useEffect(() => {
    if (!isActive && !full && line) tell(null);
  }, [isActive, full, line]);
  if (!item)
    return (
      <div className="art is-gone" data-artcard={panel.source} data-artcard-state={live.failed ? "failed" : live.loaded ? "gone" : "loading"}>
        <p>{live.failed ?? (live.loaded ? "No longer in the art book" : "Opening the art book…")}</p>
        {live.loaded && <p className="art-gone-name">{panel.name}</p>}
      </div>
    );
  return (
    <ArtFace
      item={item}
      file={(size) => `/api/art/books/${book}/items/${encodeURIComponent(item.id)}/file?v=${encodeURIComponent(item.v)}&size=${size}`}
      sight={full ? "close" : sight}
      active={isActive || full}
      picked={picked}
      isNew={isNew}
      clay={ART_BOOKS[book].clay}
      lost={live.state?.state === "lost"}
      onShift={() => collectWith(panel.id)}
      foot={
        <>
          {full && <ArtActs panel={panel} />}
          {(line || full) && (
            <TellLine
              key={line?.redraw ? "redraw" : "note"}
              redraw={!!line?.redraw}
              autoFocus={!!line}
              about={line?.redraw ? live.state?.redraw : undefined}
              onSend={async (note) => {
                const done = await answer([panel.source!], line?.redraw ? { verdict: "redraw", note } : { note });
                if (done) tell(null);
                return !!done;
              }}
              onClose={full && !line ? undefined : () => tell(null)}
            />
          )}
        </>
      }
    />
  );
}

export interface ArtFaceProps {
  item: ArtItem;
  /** where its file is: the small still, the large one, or the thing itself */
  file(size: "small" | "large" | "full"): string;
  sight: ArtSight;
  active?: boolean;
  picked?: boolean;
  isNew?: boolean;
  clay?: boolean;
  /** the book isn't answering: what is shown is what was last read */
  lost?: boolean;
  onShift?(): void;
  foot?: React.ReactNode;
}

/** an art card as the grid draws it; #/design draws the same face with made-up art */
export function ArtFace({ item, file, sight, active, picked, isNew, lost, clay, onShift, foot }: ArtFaceProps) {
  const last = item.note.split(/\n\n+/).filter(Boolean).at(-1);
  return (
    <div
      className={`art${picked ? " is-picked" : ""}${sight === "far" ? " is-far" : ""}${item.verdict ? ` is-${item.verdict}` : ""}${active ? " is-open" : ""}`}
      data-artcard={item.id}
      data-artcard-verdict={item.verdict}
      data-artcard-v={item.v}
      onPointerDown={(e) => {
        if (!e.shiftKey || (e.target as HTMLElement).closest("button, input, form, video")) return;
        e.stopPropagation();
        onShift?.();
      }}
    >
      <div className="art-stage">
        {item.kind === "picture" ? <Still path={file(!item.small ? "full" : sight === "close" ? "large" : "small")} alt={item.title} /> : item.kind === "film" ? <Film key={item.v} item={item} file={file} /> : <Model key={item.v} item={item} file={file} active={!!active} clay={clay} />}
        {(isNew || lost) && <span className={`art-flag${lost ? " is-lost" : ""}`}>{lost ? "Art book closed" : "New"}</span>}
        {picked && <span className="art-flag is-picked">Collected</span>}
        {/* from far off the verdict is a filled mark: green, red or amber is a state, and has its shape too */}
        {sight === "far" && item.verdict && <VerdictMark verdict={item.verdict} big />}
      </div>
      {sight !== "far" && (
        <div className="art-foot">
          <div className="art-line">
            <p className="art-about" data-tip={item.say || undefined}>
              {item.say || ART_KIND[item.kind].one}
            </p>
            {item.verdict && (
              <span className={`art-verdict is-${item.verdict}`} data-tip={item.at ? `${item.by || "In the art book"} · ${ago(item.at)}` : item.by || undefined}>
                <VerdictMark verdict={item.verdict} />
                {VERDICT[item.verdict]}
                {item.by && <span className="art-by"> · {item.by}</span>}
              </span>
            )}
          </div>
          {last && (
            <p className="art-note" data-tip={item.note}>
              {last}
            </p>
          )}
          {foot}
        </div>
      )}
    </div>
  );
}

function VerdictMark({ verdict, big }: { verdict: Exclude<ArtVerdict, "">; big?: boolean }) {
  const inner = big ? 22 : 10;
  return (
    <span className={`art-mark is-${verdict}${big ? " is-big" : ""}`} aria-hidden>
      {verdict === "approved" ? <TickGlyph size={inner} /> : verdict === "disapproved" ? <CloseGlyph size={inner} /> : <RestartGlyph size={inner} />}
    </span>
  );
}

// ---------- the art itself ----------

/** a file at its address: on the cookie, straight; with a bearer, fetched and handed over as a blob */
function useArtSrc(path: string | null): string | undefined {
  const [blob, setBlob] = useState<string>();
  useEffect(() => {
    if (!BEARER || !path?.startsWith("/api/")) return;
    let url: string | undefined;
    const stop = new AbortController();
    void fetchFile(path, { signal: stop.signal })
      .then(async (r) => {
        if (!r.ok) return;
        const body = await r.blob();
        if (!stop.signal.aborted) setBlob((url = URL.createObjectURL(body)));
      })
      .catch(() => {});
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return !path ? undefined : !path.startsWith("/api/") ? path : BEARER ? blob : serverUrl(path);
}

/** a picture, whole; the one before it stays until the next is drawn, so a sharper copy never blinks */
function Still({ path, alt }: { path: string; alt: string }) {
  const src = useArtSrc(path);
  const [shown, setShown] = useState<string>();
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (bad) return <p className="art-none">This picture didn't open.</p>;
  return (
    <>
      {shown && shown !== src && <img src={shown} alt="" draggable={false} aria-hidden />}
      {src && <img src={src} alt={alt} loading="lazy" decoding="async" draggable={false} onLoad={() => setShown(src)} onError={() => setBad(true)} />}
    </>
  );
}

/** a film: its still until it is played, then the film, through this server in parts */
function Film({ item, file }: { item: ArtItem; file: ArtFaceProps["file"] }) {
  const [on, setOn] = useState(false);
  const src = useArtSrc(on ? file("full") : null);
  if (on && src) return <video src={src} controls autoPlay playsInline loop onError={() => (toast("This film didn't play.", "bad"), setOn(false))} />;
  return (
    <>
      {item.small ? <Still path={file("small")} alt={item.title} /> : <p className="art-none">Film</p>}
      <button type="button" className="art-play" aria-label={`Play ${item.title}`} onClick={() => setOn(true)} data-artcard-play>
        <PlayGlyph size={20} />
      </button>
    </>
  );
}

/** objects open one after another, so a section of them never reads and draws all at once */
let turn: Promise<void> = Promise.resolve();
const TURN_MS = 400;
/** one larger than this waits to be selected */
const HEAVY = 8 * 1024 * 1024;

/**
 * An object: the book's still of it, and the object itself, to be turned, once the card is selected. One the book has
 * no still of is opened when it is on screen: the 3D view then draws its own still and lets go (cad/CadPreview.tsx).
 */
function Model({ item, file, active, clay }: { item: ArtItem; file: ArtFaceProps["file"]; active: boolean; clay?: boolean }) {
  const [on, setOn] = useState(active);
  const ground = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // the book's still has the game's own colours: it is back once the card is let go
    if (active || item.small) setOn(active);
  }, [active, item.small]);
  useEffect(() => {
    const el = ground.current;
    if (on || item.small || item.size > HEAVY || !el) return;
    let seen = false;
    let asked = false;
    const eye = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (!seen || asked) return;
      asked = true;
      turn = turn.then(() => {
        asked = false;
        if (!seen) return;
        setOn(true);
        return new Promise((r) => setTimeout(r, TURN_MS));
      });
    });
    eye.observe(el);
    return () => {
      seen = false;
      eye.disconnect();
    };
  }, [on, item]);
  if (on)
    return (
      <Suspense fallback={<p className="art-none">Opening the object…</p>}>
        <CadPreview url={file("full")} name={`${item.title}.glb`} look="shaded" clay={clay} onFacts={quiet} />
      </Suspense>
    );
  return item.small ? <Still path={file("small")} alt={item.title} /> : <p ref={ground} className="art-none">{item.size > HEAVY ? "Select it to open the object" : "3D object"}</p>;
}
const quiet = () => {};

// ---------- what a person can say ----------

/** the pill's own part: the verdicts, a note, a redraw, and into the group */
export function ArtPill({ panel }: { panel: PanelMeta }) {
  const at = artSourceOf(panel.source);
  return !at || at.item === ART_ABOUT ? null : <ArtActs panel={panel} pill />;
}

function ArtActs({ panel, pill }: { panel: PanelMeta; pill?: boolean }) {
  const at = artSourceOf(panel.source)!;
  const item = useArtBook(at.book).items.get(at.item);
  const picked = useCollected().includes(panel.id);
  const telling = useTelling();
  const viewer = useUi().role === "viewer";
  if (!item || viewer) return null;
  const give = (verdict: ArtVerdict) => void answer([panel.source!], { verdict: item.verdict === verdict ? "" : verdict });
  const line = (redraw: boolean) => tell(telling?.panel === panel.id && telling.redraw === redraw ? null : { panel: panel.id, redraw });
  const open = telling?.panel === panel.id ? telling : null;
  const acts = [
    { id: "approve", label: "Approve", tip: item.verdict === "approved" ? "Take the approval back" : "Approve", on: item.verdict === "approved", icon: <TickGlyph />, run: () => give("approved") },
    { id: "disapprove", label: "Disapprove", tip: item.verdict === "disapproved" ? "Take it back" : "Disapprove", on: item.verdict === "disapproved", icon: <CloseGlyph size={16} />, run: () => give("disapproved") },
    { id: "note", label: "Add a note", tip: "Add a note: type it or say it", on: !!open && !open.redraw, icon: <PenGlyph />, run: () => line(false) },
    { id: "redraw", label: "Ask for a redraw", tip: "Ask for a redraw", on: item.verdict === "redraw" || !!open?.redraw, icon: <RestartGlyph />, run: () => line(true) },
    { id: "collect", label: "Collect", tip: picked ? "Take it out of the group" : "Collect it, to answer several at once", on: picked, icon: <PlusGlyph size={16} />, run: () => collect(panel.id) },
  ];
  if (pill)
    return (
      <>
        {acts.map((a) => (
          <CardButton key={a.id} label={a.label} tip={a.tip} aria-pressed={a.on} data-art-act={a.id} onClick={a.run}>
            {a.icon}
          </CardButton>
        ))}
      </>
    );
  return (
    <div className="art-acts">
      {acts.map((a) => (
        <button key={a.id} type="button" className="f-pill" aria-pressed={a.on} data-art-act={a.id} onClick={a.run}>
          {a.icon} {a.label}
        </button>
      ))}
    </div>
  );
}

/** say it: the microphone opens on the press, and closes by itself when the person stops talking */
function useSaid(onWords: (words: string) => void) {
  const [hearing, setHearing] = useState<string | null>(null);
  const on = useRef<Listening | null>(null);
  useEffect(() => () => on.current?.cancel(), []);
  return {
    hearing,
    toggle() {
      if (on.current) return on.current.stop();
      setHearing("");
      const end = () => {
        on.current = null;
        setHearing(null);
      };
      on.current = listen({
        heard: setHearing,
        done: (t) => {
          end();
          if (t) onWords(t);
        },
        failed: (m) => {
          end();
          toast(m, "bad");
        },
      });
      if (!on.current) setHearing(null);
    },
  };
}

export function TellLine({ redraw, about, many, autoFocus, inert, onSend, onClose, words: given }: { redraw?: boolean; about?: string; many?: number; autoFocus?: boolean; inert?: boolean; onSend(note: string): Promise<boolean>; onClose?(): void; words?: { text: string; set(t: string): void } }) {
  const [own, setOwn] = useState("");
  const text = given?.text ?? own;
  const setText = given?.set ?? setOwn;
  const latest = useRef(text);
  latest.current = text;
  const [busy, setBusy] = useState(false);
  const said = useSaid((w) => setText([latest.current.trim(), w].filter(Boolean).join(" ").slice(0, ART_NOTE_MAX)));
  const hint = redraw ? "What should change?" : many ? `Tell all ${many}…` : "Add a note…";
  const send = async () => {
    if (busy || inert || (!text.trim() && !redraw)) return;
    setBusy(true);
    if (await onSend(text.trim())) setText("");
    setBusy(false);
  };
  return (
    <form
      className="art-say"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {redraw && about && <p className="art-say-about">{about}</p>}
      <input
        value={said.hearing ?? text}
        readOnly={inert || said.hearing !== null}
        maxLength={ART_NOTE_MAX}
        placeholder={said.hearing !== null ? "Listening…" : hint}
        aria-label={hint}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") onClose?.();
        }}
        data-art-say
      />
      <button type="button" className={`art-mic${said.hearing !== null ? " is-on" : ""}`} aria-label={said.hearing !== null ? "Stop listening" : "Say it"} data-tip={said.hearing !== null ? "Stop listening" : "Say it: the words come here first"} onClick={inert ? undefined : said.toggle} data-art-mic>
        <MicGlyph />
      </button>
      <button type="submit" className="f-pill is-accent" disabled={busy || inert || said.hearing !== null || (!text.trim() && !redraw)} data-art-send>
        {redraw ? "Ask for a redraw" : "Send"}
      </button>
    </form>
  );
}

// ---------- several, answered together ----------

/** over the grid while any art is collected: one verdict or one note for all of them */
export function ArtGroupLine() {
  const ids = useCollected();
  const board = useSyncExternalStore(onBoardChange, () => activeBoard()?.boardId ?? null);
  useEffect(() => clearCollected, [board]);
  if (!ids.length) return null;
  return <GroupOf ids={ids} />;
}
function GroupOf({ ids }: { ids: readonly string[] }) {
  const viewer = useUi().role === "viewer";
  const cards = useMemo(() => ids.map((id) => getState().panels[id]).filter((p): p is PanelMeta => !!p?.source), [ids]);
  if (viewer || !cards.length) return null;
  return createPortal(<ArtGroupBar names={cards.map((c) => c.name)} onAnswer={async (said) => {
    const done = await answer(cards.map((c) => c.source!), said);
    if (done) {
      toast(`${done} answered`, "ok");
      clearCollected();
    }
    return !!done;
  }} />, document.body);
}

export function ArtGroupBar({ names, inert, onAnswer }: { names: string[]; inert?: boolean; onAnswer(said: { verdict?: ArtVerdict; note?: string }): Promise<boolean> }) {
  const [text, set] = useState("");
  const [busy, setBusy] = useState(false);
  const n = names.length;
  /** the words in the line go along with the verdict */
  const give = async (verdict: ArtVerdict) => {
    if (inert || busy) return;
    setBusy(true);
    if (await onAnswer({ verdict, ...(text.trim() && { note: text.trim() }) })) set("");
    setBusy(false);
  };
  return (
    <div className={`art-group${inert ? " is-specimen" : ""}`} role="region" aria-label={`${n} collected`} data-art-group={n} onPointerDown={(e) => e.stopPropagation()}>
      <div className="art-group-head">
        <b>{n} collected</b>
        <span className="art-group-names" data-tip={names.join(" · ")}>
          {names.slice(0, 3).join(" · ")}
          {n > 3 ? ` · +${n - 3}` : ""}
        </span>
        <button type="button" className="icon-btn" aria-label="Let them go" data-tip="Let them go" onClick={inert ? undefined : clearCollected}>
          <CloseGlyph />
        </button>
      </div>
      <TellLine many={n} inert={inert} words={{ text, set }} onSend={(note) => onAnswer({ note })} />
      <div className="art-acts">
        <button type="button" className="f-pill" disabled={busy} data-art-all="approved" onClick={() => void give("approved")}>
          <TickGlyph /> Approve all
        </button>
        <button type="button" className="f-pill" disabled={busy} data-art-all="disapproved" onClick={() => void give("disapproved")}>
          <CloseGlyph size={16} /> Disapprove all
        </button>
        <button type="button" className="f-pill" disabled={busy} data-art-all="redraw" onClick={() => void give("redraw")}>
          <RestartGlyph /> Redraw all
        </button>
      </div>
    </div>
  );
}

// ---------- the book itself ----------

function AboutBook({ book }: { book: ArtBookId }) {
  return <ArtBookFace book={book} live={useArtBook(book)} viewer={useUi().role === "viewer"} onMore={(kind) => bringMore(book, kind)} />;
}

export function ArtBookFace({ book, live, viewer, onMore }: { book: ArtBookId; live: ArtBookLive; viewer?: boolean; onMore(kind: ArtKind): Promise<number> }) {
  const [busy, setBusy] = useState<ArtKind | null>(null);
  const s = live.state;
  const judged = useMemo(() => {
    const n = { approved: 0, disapproved: 0, redraw: 0, "": 0 };
    for (const i of live.items.values()) n[i.verdict]++;
    return n;
  }, [live.items]);
  if (!s)
    return (
      <div className="art is-gone" data-artbook={book} data-artbook-state="off">
        <p>{live.failed ?? "Opening the art book…"}</p>
        {live.failed && <a className="f-pill" href="#/settings/places">Settings → Places</a>}
      </div>
    );
  return (
    <div className="art-book" data-artbook={book} data-artbook-state={s.state}>
      <p className="art-book-state">
        <span className={`f-dot ${s.state === "live" ? "is-ok" : "is-warn"}`} />
        {s.state === "live" ? "Live from the game" : s.state === "off" ? "Not connected" : s.state === "connecting" ? "Opening the art book…" : (s.error ?? "Not answering")}
      </p>
      <p className="art-book-big">
        {judged[""]} <span>to look at</span>
      </p>
      <p className="art-book-sum">
        {judged.approved} approved · {judged.disapproved} disapproved · {judged.redraw} to redraw
      </p>
      <ul>
        {ART_KINDS.map((k) => (
          <li key={k}>
            <span>{ART_KIND[k].many}</span>
            <b>{s.counts[k]}</b>
            {s.waiting[k] > 0 && !viewer ? (
              <button
                type="button"
                className="f-pill"
                disabled={busy !== null}
                data-artbook-more={k}
                onClick={() => {
                  setBusy(k);
                  void onMore(k)
                    .catch((e: Error) => toast(e.message, "bad"))
                    .finally(() => setBusy(null));
                }}
              >
                Bring in older ({s.waiting[k]})
              </button>
            ) : (
              <span className="art-book-all">{s.waiting[k] ? `${s.waiting[k]} older` : "all here"}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
