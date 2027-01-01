/**
 * A card of Foundation's plan on the Plan grid (2026-12-05, `panel: "plancard"`). It holds only which plan card it
 * draws (`source`); its words, its column and its issue are read live from the server's file (plan/planLive.ts), so a
 * sync or a pull changes it where it stands.
 *
 * What it shows: the kind and area as quiet chips, the milestone, the issue as a link and whether it has moved since
 * the last sync; three lines of its body that open in place; the pictures and videos its slice left as evidence (a
 * press opens one full); a count of its feedback, amber while a person's waits on an answer; and a line at its foot to
 * tell it something, typed or said (Record: the microphone opens only then).
 *
 * A press picks it; Shift-press picks several, and one line then tells them all (PlanTellLine). The Done column's card
 * (`source: PLAN_SUMMARY`) sums the plan up instead, with Sync with GitHub for an admin.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PLAN_FEEDBACK_MAX, PLAN_GRID, PLAN_SUMMARY, type Plan, type PlanCard, type PlanEvidence, type PlanFeedback } from "@foundation/protocol";
import { BEARER, fetchFile, serverUrl, uploadFile } from "../lib/api";
import { useFileSrc } from "../lib/fileSrc";
import { listen, voiceAvailable, type Listening } from "../lib/voice";
import { browserEnv, clock, NoteRecording, type Clip } from "../notes/recorder";
import { MicGlyph } from "../shell/glyphs";
import { toast, useUi } from "../state/ui";
import { activeBoard, onBoardChange } from "../sync/board";
import { ago, issueUrl } from "../settings/plan";
import { clearPlanPick, pickPlanCard, resolveFeedback, sendFeedback, syncPlan, useFeedbackRows, usePlanLive, usePlanNear, usePlanPick, useRefusal } from "../plan/planLive";
import { getState, type PanelMeta } from "../state/store";
import { countRender } from "../state/renders";
import "./plancard.css";

const KIND: Record<PlanCard["kind"], string> = { bug: "Bug", plan: "Plan", hookup: "Needs a person" };

export function PlanCardBody({ panel }: { panel: PanelMeta }) {
  const live = usePlanLive();
  if (panel.source === PLAN_SUMMARY) return <PlanSummary plan={live.plan} canMove={live.canMove} column={panel.sectionId} />;
  const card = live.plan?.cards.find((c) => c.id === panel.source) ?? null;
  return (
    <PlanCardFace
      panelId={panel.id}
      cardId={panel.source ?? ""}
      card={card}
      plan={live.plan}
      loaded={live.loaded}
      feedback={live.feedback[panel.source ?? ""]}
      evidence={live.evidence[panel.source ?? ""] ?? []}
    />
  );
}

export interface PlanCardFaceProps {
  panelId: string;
  cardId: string;
  card: PlanCard | null;
  plan: Plan | null;
  loaded: boolean;
  feedback?: { open: number; waiting: boolean };
  evidence: PlanEvidence[];
  /** the design page draws it with rows of its own and nothing sent */
  specimen?: { rows: PlanFeedback[]; open?: boolean; picked?: boolean; refused?: string; recording?: boolean };
}

/** a plan card as the grid draws it; the design page draws the same face with rows of its own */
export function PlanCardFace({ panelId, cardId, card, plan, loaded, feedback, evidence, specimen }: PlanCardFaceProps) {
  countRender("PlanCardFace");
  const picks = usePlanPick();
  const refusal = useRefusal(panelId);
  const [bodyOpen, setBodyOpen] = useState(false);
  const [listOpen, setListOpen] = useState(!!specimen?.open);
  const [full, setFull] = useState<number | null>(null);
  const liveRows = useFeedbackRows(listOpen && !specimen ? cardId : null);
  const rows = specimen ? specimen.rows : liveRows;
  const picked = specimen?.picked ?? picks.includes(panelId);
  const why = specimen?.refused ?? refusal;
  // a viewer's line is hidden by the page's is-viewer (the server refuses their feedback in any case): no card here
  // follows the whole UI state, which changes while the grid pans
  const nearCam = usePlanNear();
  const near = !!specimen || nearCam;

  if (!card)
    return (
      <div className="pc is-gone" data-plancard={cardId} data-plancard-state={loaded ? "gone" : "loading"}>
        <p className="pc-gone">{loaded ? "No longer on the plan" : "Reading the plan…"}</p>
        {loaded && <p className="pc-gone-id">{cardId}</p>}
      </div>
    );

  const waiting = !!feedback?.waiting;
  const count = feedback?.open ?? 0;
  // far off, its words can't be read: the title large and the feedback count, nothing else to draw
  if (!near)
    return (
      <div className={`pc is-far${picked ? " is-picked" : ""}`} data-plancard={card.id} data-plancard-column={card.status} onPointerDown={(e) => pickPlanCard(panelId, e.shiftKey)}>
        <h3 className="pc-title">{card.title}</h3>
        <div className="pc-foot">
          <span className={`pc-count${waiting ? " is-waiting" : ""}${count ? "" : " is-none"}`} data-plancard-count={count} data-plancard-waiting={waiting ? "1" : "0"}>
            {count ? `${count} feedback` : card.issue ? `#${card.issue}` : "no issue yet"}
          </span>
          {why && (
            <span className="pc-refusal" role="status">
              {why}
            </span>
          )}
        </div>
      </div>
    );
  return (
    <div
      className={`pc${picked ? " is-picked" : ""}${why ? " is-refused" : ""}`}
      data-plancard={card.id}
      data-plancard-column={card.status}
      onPointerDown={(e) => {
        if (specimen || (e.target as HTMLElement).closest("button, a, input, textarea, audio, video")) return;
        pickPlanCard(panelId, e.shiftKey);
      }}
    >
      <div className="pc-meta">
        <span className={`pc-chip pc-kind is-${card.kind}`}>{KIND[card.kind]}</span>
        <span className="pc-chip">{card.area}</span>
        <span className="pc-milestone">{plan?.milestones.find((m) => m.id === card.milestone)?.name ?? card.milestone}</span>
        <span className="pc-gap" />
        {card.moved && (
          <span className="pc-moved" data-tip={`${card.moved.by} moved it from ${plan?.columns.find((c) => c.id === card.moved!.from)?.name ?? card.moved.from}; GitHub hears on the next sync`}>
            moved
          </span>
        )}
        {card.issue && plan ? (
          <a className="pc-issue" href={issueUrl(plan, card.issue)} target="_blank" rel="noopener" data-plancard-issue={card.issue}>
            #{card.issue}
          </a>
        ) : (
          <span className="pc-issue is-none" data-tip="It becomes an issue on the next sync">
            no issue yet
          </span>
        )}
      </div>
      <h3 className="pc-title">{card.title}</h3>
      <p className={`pc-body${bodyOpen ? " is-open" : ""}`} onClick={() => setBodyOpen((o) => !o)} title={bodyOpen ? "Fold it" : "Read it all"}>
        {card.body}
      </p>
      {evidence.length > 0 && (
        <div className="pc-strip" role="list" aria-label="Evidence">
          {evidence.slice(0, 8).map((e, i) => (
            <button key={`${e.folder}/${e.name}`} type="button" role="listitem" className={`pc-thumb is-${e.kind}`} onClick={() => setFull(i)} aria-label={`Open ${e.name}`} data-plancard-evidence={e.name}>
              {e.kind === "image" ? <EvidenceImage e={e} /> : <span className="pc-play" aria-hidden>▶</span>}
            </button>
          ))}
          {evidence.length > 8 && <span className="pc-more">+{evidence.length - 8}</span>}
        </div>
      )}
      <div className="pc-foot">
        <button type="button" className={`pc-count${waiting ? " is-waiting" : ""}${count ? "" : " is-none"}`} aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)} data-plancard-count={count} data-plancard-waiting={waiting ? "1" : "0"}>
          {count ? `${count} feedback` : "Feedback"}
          {waiting && <span className="pc-wait-word"> · waiting</span>}
        </button>
        {why && (
          <span className="pc-refusal" role="status">
            {why}
          </span>
        )}
      </div>
      {listOpen && <FeedbackRows card={card.id} rows={rows} canResolve={!specimen} />}
      <TellLine cards={[card.id]} placeholder="Tell this card…" recording={specimen?.recording} inert={!!specimen} />
      {full !== null && <EvidenceFull items={evidence} at={full} onAt={setFull} onClose={() => setFull(null)} />}
    </div>
  );
}

function FeedbackRows({ card, rows, canResolve }: { card: string; rows: PlanFeedback[] | null; canResolve: boolean }) {
  if (!rows) return <p className="pc-rows-empty">Reading…</p>;
  if (!rows.length) return <p className="pc-rows-empty">Nothing yet. What you say here, people and agents read before they work the card.</p>;
  return (
    <ol className="pc-rows" data-plancard-rows={card}>
      {rows.map((f) => (
        <li key={f.id} className={`pc-row${f.by_user ? " is-person" : " is-agent"}${f.resolved_at ? " is-resolved" : ""}`} data-feedback-id={f.id}>
          <span className="pc-row-who">
            {!f.by_user && <span className="pc-agent-mark" aria-hidden />}
            {f.by_name}
            <time>{ago(f.at)}</time>
          </span>
          {f.text && <span className="pc-row-text">{f.text}</span>}
          {f.file_id && <VoiceNote fileId={f.file_id} />}
          {canResolve && !f.resolved_at ? (
            <button type="button" className="pc-tick" aria-label="Mark it dealt with" data-tip="Dealt with" onClick={() => void resolveFeedback(card, f.id).catch((e: Error) => toast(e.message, "bad"))}>
              ✓
            </button>
          ) : f.resolved_at ? (
            <span className="pc-ticked" data-tip={`Dealt with by ${f.resolved_by ?? "someone"}`}>
              ✓
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function VoiceNote({ fileId }: { fileId: string }) {
  const src = useFileSrc(`/files/${fileId}`);
  return src ? <audio className="pc-voice" controls preload="none" src={src} /> : null;
}

/** the voice-note recorder for one line: the microphone opens only on the person's press of Record */
function useVoice(onWords: (w: string) => void) {
  const [state, setState] = useState<"idle" | "recording" | "held">("idle");
  const [ms, setMs] = useState(0);
  const rec = useRef<NoteRecording | null>(null);
  const words = useRef<Listening | null>(null);
  const clip = useRef<Clip | null>(null);
  useEffect(
    () => () => {
      rec.current?.close();
      words.current?.cancel();
    },
    [],
  );
  const start = async () => {
    rec.current?.close();
    const r = new NoteRecording(browserEnv(), "audio");
    rec.current = r;
    clip.current = null;
    r.subscribe((s) => {
      setMs(s.elapsed);
      if (s.state === "recording") setState("recording");
      if (s.state === "review" && s.clip) {
        clip.current = s.clip;
        setState("held");
      }
      if (s.state === "failed") {
        toast(s.failure?.text ?? "The microphone didn't open", "bad");
        setState("idle");
      }
    });
    await r.record();
    // the words too, where the browser can hear them (speech recognition): they go in the line, to be read
    if (r.snap.state === "recording" && voiceAvailable())
      words.current = listen({ heard: () => {}, done: (t) => t && onWords(t), failed: () => {} });
  };
  const stop = () => {
    rec.current?.stop();
    words.current?.stop();
    words.current = null;
  };
  const drop = () => {
    rec.current?.discard();
    words.current?.cancel();
    clip.current = null;
    setState("idle");
    setMs(0);
  };
  return { state, ms, start, stop, drop, take: () => clip.current };
}

/** the line at a card's foot, and the one floating line for several: words, or Record, and Send */
function TellLine({ cards, placeholder, recording, inert, onSent }: { cards: string[]; placeholder: string; recording?: boolean; inert?: boolean; onSent?(): void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const voice = useVoice((w) => setText((t) => (t ? `${t} ${w}` : w)));
  const rec = recording || voice.state === "recording";
  const send = async () => {
    const words = text.trim();
    const clip = voice.take();
    if ((!words && !clip) || busy || inert) return;
    setBusy(true);
    try {
      let fileId: string | undefined;
      if (clip) {
        const ext = /mp4/.test(clip.mime) ? "m4a" : /ogg/.test(clip.mime) ? "ogg" : "webm";
        const up = await uploadFile(new File([clip.blob], `plan-feedback-${Date.now()}.${ext}`, { type: clip.mime }), PLAN_GRID.id);
        fileId = up.id;
      }
      await sendFeedback(cards, words, fileId);
      setText("");
      voice.drop();
      onSent?.();
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className={`pc-say${rec ? " is-recording" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <input
        className="pc-say-text"
        value={text}
        maxLength={PLAN_FEEDBACK_MAX}
        placeholder={rec ? "Listening…" : placeholder}
        aria-label={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        readOnly={inert}
        data-plancard-say
      />
      {voice.state === "held" && (
        <button type="button" className="pc-clip" onClick={voice.drop} data-tip="Drop the voice note" aria-label="Drop the voice note">
          {clock(voice.ms)} ×
        </button>
      )}
      <button
        type="button"
        className={`pc-mic${rec ? " is-on" : ""}`}
        aria-label={rec ? "Stop recording" : "Record a voice note"}
        data-tip={rec ? `Stop · ${clock(voice.ms)}` : "Record: say it"}
        onClick={() => (inert ? undefined : rec ? voice.stop() : void voice.start())}
      >
        {rec ? <span className="pc-rec-dot" aria-hidden /> : <MicGlyph size={14} />}
      </button>
      <button type="submit" className="pc-send" disabled={busy || inert || (!text.trim() && voice.state !== "held")} data-plancard-send>
        Send
      </button>
    </form>
  );
}

// ---------- several picked: one line tells them all ----------

/** over the grid while two or more plancards are picked: "Tell these 3 cards" */
export function PlanTellLine() {
  const picks = usePlanPick();
  const board = useSyncExternalStore(onBoardChange, () => activeBoard()?.boardId ?? null);
  const ui = useUi();
  const live = usePlanLive();
  useEffect(() => {
    if (board !== PLAN_GRID.id) clearPlanPick();
  }, [board]);
  // the plan cards the picked grid cards draw (a card shown twice is told once)
  const cards = useMemo(() => [...new Set(picks.map((id) => getState().panels[id]?.source).filter((s): s is string => !!s && s !== PLAN_SUMMARY))], [picks]);
  if (board !== PLAN_GRID.id || cards.length < 2 || ui.role === "viewer") return null;
  return createPortal(<PlanTellBar cards={cards} titles={cards.map((c) => live.plan?.cards.find((x) => x.id === c)?.title ?? c)} />, document.body);
}

export function PlanTellBar({ cards, titles, inert }: { cards: string[]; titles: string[]; inert?: boolean }) {
  return (
    <div className={`pc-tell${inert ? " is-specimen" : ""}`} role="region" aria-label={`Tell these ${cards.length} cards`} data-plan-tell={cards.length}>
      <div className="pc-tell-head">
        <b>Tell these {cards.length} cards</b>
        <span className="pc-tell-names" title={titles.join("\n")}>
          {titles.slice(0, 3).join(" · ")}
          {titles.length > 3 ? ` · +${titles.length - 3}` : ""}
        </span>
        {!inert && (
          <button type="button" className="pc-tell-close" aria-label="Let them go" onClick={clearPlanPick}>
            ×
          </button>
        )}
      </div>
      <TellLine
        cards={cards}
        placeholder={`Tell these ${cards.length} cards…`}
        inert={inert}
        onSent={() => {
          toast(`Told ${cards.length} cards`, "ok");
          clearPlanPick();
        }}
      />
    </div>
  );
}

// ---------- Done, in sum ----------

function PlanSummary({ plan, canMove, column }: { plan: Plan | null; canMove: boolean; column: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!plan) return <div className="pc is-gone">Reading the plan…</div>;
  const done = plan.cards.filter((c) => c.status === "done").length;
  const moved = plan.cards.filter((c) => c.moved).length;
  const fresh = plan.cards.filter((c) => !c.issue).length;
  return (
    <div className="pc pc-summary" data-plancard="@summary" data-plancard-column={column}>
      <p className="pc-big">
        {done} <span>done</span>
      </p>
      <ul className="pc-cols">
        {plan.columns
          .filter((c) => c.id !== "done")
          .map((c) => (
            <li key={c.id}>
              <span>{c.name}</span>
              <b>{plan.cards.filter((x) => x.status === c.id).length}</b>
            </li>
          ))}
      </ul>
      <p className="pc-synced">
        {plan.syncedAt ? `Synced with GitHub ${ago(plan.syncedAt)}.` : "Not synced with GitHub yet."} {moved + fresh > 0 && <b className="pc-waiting-sync">{[moved ? `${moved} moved` : "", fresh ? `${fresh} new` : ""].filter(Boolean).join(", ")} wait for the next sync.</b>}
      </p>
      <div className="pc-summary-acts">
        {canMove && (
          <button
            type="button"
            className="f-pill"
            disabled={busy}
            data-plan-sync
            onClick={async () => {
              setBusy(true);
              try {
                setSaid(await syncPlan());
              } catch (e) {
                toast((e as Error).message, "bad");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Syncing…" : "↻ Sync with GitHub"}
          </button>
        )}
        <a className="f-pill" href={`https://github.com/${plan.repo}/issues?q=label%3Aplan+is%3Aclosed`} target="_blank" rel="noopener">
          What's done, on GitHub ↗
        </a>
      </div>
      {said && <p className="pc-said">{said}</p>}
    </div>
  );
}

// ---------- evidence ----------

const evidencePath = (e: PlanEvidence) => `/api/plan/evidence/${encodeURIComponent(e.folder)}/${encodeURIComponent(e.name)}`;

/** the file at its address: on the cookie, straight; with a bearer, fetched and handed over as a blob */
function useEvidenceSrc(e: PlanEvidence): string | undefined {
  const path = evidencePath(e);
  const [blob, setBlob] = useState<string | undefined>();
  useEffect(() => {
    if (!BEARER) return;
    let url: string | undefined;
    let live = true;
    void fetchFile(path).then(async (r) => {
      if (!r.ok || !live) return;
      url = URL.createObjectURL(await r.blob());
      if (live) setBlob(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return BEARER ? blob : serverUrl(path);
}

function EvidenceImage({ e }: { e: PlanEvidence }) {
  const src = useEvidenceSrc(e);
  return src ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : null;
}

function EvidenceFull({ items, at, onAt, onClose }: { items: PlanEvidence[]; at: number; onAt(i: number): void; onClose(): void }) {
  const e = items[at];
  const src = useEvidenceSrc(e);
  useEffect(() => {
    const key = (k: KeyboardEvent) => {
      if (k.key === "Escape") onClose();
      else if (k.key === "ArrowRight") onAt((at + 1) % items.length);
      else if (k.key === "ArrowLeft") onAt((at - 1 + items.length) % items.length);
      else return;
      k.stopPropagation();
      k.preventDefault();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [at, items.length, onAt, onClose]);
  return createPortal(
    <div className="pc-full" role="dialog" aria-modal="true" aria-label={e.name} onPointerDown={(p) => p.target === p.currentTarget && onClose()} data-plan-full={e.name}>
      <figure>
        {src && (e.kind === "image" ? <img src={src} alt={e.name} /> : <video src={src} controls autoPlay playsInline />)}
        <figcaption>
          <span>
            {e.folder} / {e.name}
          </span>
          <span className="pc-full-at">
            {at + 1} of {items.length}
          </span>
          <button type="button" className="f-pill" onClick={onClose}>
            Close
          </button>
        </figcaption>
      </figure>
    </div>,
    document.body,
  );
}
