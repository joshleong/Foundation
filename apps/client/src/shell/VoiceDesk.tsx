import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { localVoice, type VoiceAccess, type VoiceFrame, type VoicePreview, type VoiceProvider, type VoiceRegion } from "@foundation/protocol";
import type { CouncilSeat } from "../characters/Council";
import { RegionPicker } from "./VoiceRegion";
import { DrawButton, PictureTask, VoiceStart } from "./VoiceStart";
import { VoiceClaudeSetup } from "./AgentSetup";
import { api } from "../lib/api";
import { listen, voiceAvailable, type Listening } from "../lib/voice";
import { activeBoard } from "../sync/board";
import { requestSnap } from "../state/store";
import { cropStill, describeChoice, frameTarget, gridPicture, gridTargets, type GridTarget, type Still } from "./voiceTargets";
import { JevSetup } from "./JevSetup";
import { VoiceOpenAISetup } from "./VendorSetup";
import "./voice-desk.css";

type Step =
  | { state: "edit" | "listening" }
  | { state: "busy"; label: string; commit?: "apply" | "key" | "pick" }
  | { state: "answer"; name: string; answer: string }
  | { state: "notice"; message: string; error?: boolean }
  | ({ state: "preview"; target?: GridTarget; ms: number } & VoicePreview);

type Scope = { kind: "grid"; frame?: Still; clipped?: boolean } | { kind: "window"; frame?: VoiceFrame; windowId?: string; clipped?: boolean };
type Props = { board: string; seats: CouncilSeat[]; initial?: string; initialProvider?: VoiceProvider; close(): void; ask(text: string): boolean };
const edit = { state: "edit" } as const;
const modelNames = { local: "Local rules", jev: "Jev · TypeSafe", openai: "OpenAI Decisions", claude: "Claude · Anthropic" };
const shortName = { local: "Local rules", jev: "Jev", openai: "OpenAI", claude: "Claude" };
const sample: GridTarget = { kind: "section", name: "Suppliers", id: "example" };

/** With no board this is the offline specimen. It never opens a device or starts a run. */
export function VoiceDesk({ board, seats = [], ask, close, initial = "", initialProvider = "local" }: Props | { [K in keyof Props]?: never }) {
  const demo = !board;
  const ref = useRef<HTMLDialogElement>(null);
  const request = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    request.current?.focus({ preventScroll: true });
    // Close while the dialog is still attached so Escape also returns the keyboard to the bar.
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  const [access, setAccess] = useState<VoiceAccess>();
  const [restriction, setRestriction] = useState("");
  const [scope, setScope] = useState<Scope>({ kind: "grid" });
  const [provider, setProvider] = useState<VoiceProvider>(initialProvider);
  const [text, setText] = useState(initial.slice(0, 1000));
  const [step, setStep] = useState<Step>(edit);
  const [windows, setWindows] = useState<{id:string; title:string}[]>([]);
  const [keyOpen, setKeyOpen] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [readerId, setReaderId] = useState("");
  const readers = seats.filter(s => s.seatId && !s.shared && !s.offline && (s.agentKey === "claude-api" || s.agentKey === "api:openai"));
  const reader = readers.find(s => s.seatId === readerId) ?? readers[0];
  const [savingVendor, setSavingVendor] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const mic = useRef<Listening | null>(null);
  const beforeSpeech = useRef("");
  const [pictureQuestion, setPictureQuestion] = useState(false);
  const base = "/api/boards/" + encodeURIComponent(board ?? "") + "/voice";
  const desktop = scope.kind === "window";
  const image = scope.frame?.image;
  const asking = !!image && pictureQuestion;
  const busy = step.state === "busy" || savingVendor;
  const listening = step.state === "listening";
  const locked = busy || listening;
  const local = provider === "local";
  const ready = local || !!access?.[provider];
  const canPoint = desktop && local && !asking && !!image && (!text.trim() || /^click \d+ \d+$/i.test(text));
  const showExamples = local && !desktop && !image && !text.trim() && !locked;
  const idea = step.state === "preview" ? step : null;
  const choice = idea?.choice;
  const canApply = idea && (desktop ? !!idea.approval : !!idea.target || choice?.kind === "fit" || choice?.kind === "ask");

  useEffect(() => {
    if (demo) return;
    const ctrl = new AbortController();
    api<VoiceAccess>(base, { signal: ctrl.signal }).then(setAccess).catch(e => {
      if (!ctrl.signal.aborted) setRestriction(e.message);
    });
    return () => {
      ctrl.abort();
      operation.current?.abort();
      mic.current?.cancel();
    };
  }, [base, demo]);

  useEffect(() => {
    if (!idea?.approval) return;
    const timer = setTimeout(() => setStep({ state: "notice", message: "Preview expired. Capture again to check the target." }), 30_000);
    return () => clearTimeout(timer);
  }, [idea]);

  function reset() {
    operation.current?.abort();
    operation.current = null;
    mic.current?.cancel();
    mic.current = null;
    setStep(edit);
  }

  function job<T>(label: string, run: (signal: AbortSignal) => Promise<T>, finish: (value: T) => void, commit?: "apply" | "key" | "pick") {
    if (!board || activeBoard()?.boardId !== board || operation.current) return;
    const ctrl = new AbortController();
    operation.current = ctrl;
    setStep({ state: "busy", label, commit });
    run(ctrl.signal).then(value => {
      if (!ctrl.signal.aborted && activeBoard()?.boardId === board) finish(value);
    }).catch(e => {
      if (ctrl.signal.aborted) return;
      if (commit === "apply") {
        setStep({ state: "notice", message: "Couldn’t confirm the result. Check the app before trying again. " + e.message, error: true });
      } else setStep({ state: "notice", message: e.message, error: true });
    }).finally(() => {
      if (operation.current === ctrl) operation.current = null;
    });
  }

  function post<T>(path: string, fields: object, signal: AbortSignal, method = "POST") {
    return api<T>(base + "/" + path, { method, signal, json: { request_id: crypto.randomUUID(), ...fields } });
  }

  function setKey(key: string | null) {
    if (key === null && !window.confirm(provider === "openai" ? "Forget the separate Decisions key for everyone on this server? Previews will use the shared OpenAI key if available." : "Forget the TypeSafe key for everyone on this server?")) return;
    job("Saving…", signal => post<VoiceAccess>("key", {provider, ...(key === null ? { confirm: true } : { key })}, signal, key === null ? "DELETE" : "PUT"),
      next => {
        setAccess(next);
        setKeyOpen(false);
        setStep({ state: "notice", message: key === null ? "Key removed." : "Key saved. Try a sample or preview your own request." });
      }, "key");
  }

  function testProvider() {
    if (local || !ready || locked) return;
    job("Testing the sample…", signal => post<VoicePreview>("preview", {
      provider, text: "Fit the grid", targets: [],
    }, signal), ({ choice }) => {
      const matched = choice.kind === "fit";
      setStep({
        state: "notice",
        message: matched ? "Test passed. Your key works. Speak or type your own request." :
          "The model answered but missed the sample. Try a clearer request or use Local rules.",
        error: !matched,
      });
    });
  }

  function chooseWindow() {
    reset();
    setCropping(false);
    setWindows([]);
    setScope({ kind: "window" });
    job("Looking for windows…", signal => post<{windows:typeof windows}>("windows", {}, signal), result => {
      setWindows(result.windows);
      setStep(result.windows.length ? edit : {state:"notice",message:"No supported windows found. Open an app and refresh."});
    });
  }

  function capture(windowId: string) {
    reset();
    setCropping(false);
    setScope({ kind: "window" });
    if (windowId) job("Capturing…", signal => post<VoiceFrame>("capture", { windowId }, signal),
      frame => { setScope({ kind: "window", frame, windowId }); setStep(edit); });
  }

  function pick() {
    reset();
    // A cancelled redraw keeps the previous crop. Whole-window frames cannot be restored.
    if (!scope.clipped || !desktop) setScope({kind:"window"});
    job("Drag inside one app. Press Esc to cancel.", signal => post<VoiceFrame>("pick", {}, signal),
      frame => { setScope({kind:"window", frame, clipped:true}); setStep(edit); }, "pick");
  }

  function crop(region?: VoiceRegion) {
    if (!region || !scope.frame) { setCropping(false); return; }
    if (!desktop) {
      const original = scope.frame;
      job("Cropping…", signal => cropStill(original, region, signal), frame => {
        setScope({ kind:"grid", frame, clipped:true });
        setCropping(false);
        setStep(edit);
      });
      return;
    }
    const frameId = scope.frame.frameId;
    job("Checking the area…", signal => post<VoiceFrame>("region", { frameId, region }, signal), frame => {
      setScope({ ...scope, frame, clipped:true });
      setCropping(false);
      setStep(edit);
    });
  }

  function inspect() {
    if (!asking || !reader || !image || !text.trim() || locked) return;
    const name = reader.alias || reader.name;
    const source = desktop ? { frameId: scope.frame!.frameId } : { image };
    job("Asking " + name + "…", signal => post<{ answer: string }>("inspect", {
      ...source, seat: reader.seatId, provider: reader.agentKey === "claude-api" ? "claude" : "openai", text, confirm: true,
    }, signal), ({ answer }) => setStep({ state: "answer", answer, name }));
  }

  function preview(words: string) {
    if (asking || !words.trim() || busy) return;
    const start = performance.now();
    const items = desktop ? [] : demo ? [sample] : gridTargets();
    const targets = local ? items.map(t => t.name) : items.slice(0, 50).map(t => t.name.slice(0, 160));
    const show = (result: VoicePreview) => {
      const target = result.choice.kind === "focus" ? items[result.choice.index] : undefined;
      setStep({ state: "preview", ...result, target, ms: Math.round(performance.now() - start) });
    };
    if (local && !desktop) return show({choice: localVoice(words, targets, "grid")});
    if (demo || !ready || (desktop && !scope.frame)) return;
    const data = desktop ? { frameId: scope.frame!.frameId } : { targets, image };
    job("Checking the next step…", signal => post<VoicePreview>("preview", { provider, text: words, ...data }, signal), show);
  }

  function startExample(words: string) {
    setText(words);
    preview(words);
    request.current?.focus();
    request.current?.select();
  }

  function point(e: React.MouseEvent<HTMLButtonElement>) {
    if (!canPoint || locked) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = (offset: number, size: number) => e.detail === 0 ? 50 : Math.max(0, Math.min(99, Math.round(offset * 100 / size)));
    const words = "Click " + pct(e.clientX - rect.left, rect.width) + " " + pct(e.clientY - rect.top, rect.height);
    setText(words);
    preview(words);
  }

  function record() {
    if (mic.current) return mic.current.stop();
    reset();
    beforeSpeech.current = text;
    setText("");
    setStep({state:"listening"});
    mic.current = listen({
      heard: t => setText(t.slice(0, 1000)),
      done: t => {
        mic.current = null;
        setStep(edit);
        setText(t && t.length <= 1000 ? t : beforeSpeech.current);
        if (t.length > 1000) return setStep({ state: "notice", message: "Try a shorter request.", error: true });
        if (t && !asking && local && !desktop) preview(t);
      },
      failed: message => { mic.current = null; setText(beforeSpeech.current); setStep({ state: "notice", message, error: true }); },
    });
  }

  function apply() {
    if (!idea || !board || activeBoard()?.boardId !== board) return;
    if (desktop) {
      if (!idea.approval) return;
      setScope(scope.clipped ? {kind:"window", clipped:true} : {kind:"window", windowId: scope.windowId});
      job("Applying…", signal => post("apply", { approval: idea.approval, confirm: true }, signal), () => {
        setStep({state:"notice",message:scope.clipped ? "Step sent. Redraw the area to check the result." : "Step sent. Capture the window again to check the result."});
      }, "apply");
      return;
    }
    if (idea.target) {
      if (!frameTarget(idea.target)) return setStep({state:"notice", message:"That item changed. Preview again.", error:true});
    } else if (choice?.kind === "fit") requestSnap({kind:"all"});
    else if (choice?.kind !== "ask" || !ask?.(text)) return;
    close?.();
  }

  const showKey = !demo && !asking && (provider === "jev" && !ready || keyOpen);
  const Setup = provider === "claude" ? VoiceClaudeSetup : VoiceOpenAISetup;
  const disabled = !(asking ? reader : ready) || !text.trim() || locked || (desktop && !scope.frame);
  const caption = choice && describeChoice(choice, idea?.target);
  const committing = savingVendor || (step.state === "busy" && !!step.commit);
  const panel = (
    <section className="voice-desk" data-voice-desk onKeyDown={e => e.stopPropagation()}>
      <header><strong>
        <svg aria-hidden className="voice-wave" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M2 11v2m4-6v10m4-14v18m4-13v8m4-11v14m4-9v4"/>
        </svg>
        {cropping ? "Choose an area" : "Voice control"}</strong>
        {demo ? <span>Offline example</span> : <button type="button" className="f-pill" disabled={committing} onClick={close}>Close <span className="f-kbd">Esc</span></button>}
      </header>
      {image && !cropping && <PictureTask asking={asking} disabled={locked} change={next => {
        if (asking === next) return;
        reset();
        setKeyOpen(false);
        setPictureQuestion(next);
      }} />}
      {!cropping && <div className="voice-options">
        <label>Target<b aria-hidden>{desktop ? "Desktop window" : "This grid"}</b>
          <select aria-label="Target" value={scope.kind} disabled={locked || !access?.desktop} onChange={e => {
            setPictureQuestion(false);
            setKeyOpen(false);
            if (e.target.value === "window") chooseWindow();
            else { reset(); setWindows([]); setScope({kind:"grid"}); }
          }}>
            <option value="grid">This grid</option>
            {access?.desktop && <option value="window">Desktop window</option>}
          </select>
        </label>
        {asking ? <label>Answer from<b aria-hidden>{reader ? reader.alias || reader.name : "No API seat"}</b>
          <select aria-label="Council reader" value={reader?.seatId ?? ""} disabled={locked || !reader} onChange={e => { reset(); setReaderId(e.target.value); }}>
            {readers.map(s => <option key={s.seatId} value={s.seatId}>{s.alias || s.name} · {s.agentKey === "claude-api" ? "Claude" : "ChatGPT"}</option>)}
          </select>
        </label> : <label>Decision model<b aria-hidden>{modelNames[provider]}</b>
          <select aria-label="Decision model" value={provider} disabled={locked || demo} onChange={e => {
            reset(); setProvider(e.target.value as VoiceProvider); setKeyOpen(false);
          }}>
            {Object.entries(modelNames).map(([id,label]) => <option key={id} value={id}>{label}{access && id !== "local" && !access[id as Exclude<VoiceProvider, "local">] ? " · Set up" : ""}</option>)}
          </select>
        </label>}
      </div>}
      {!demo && !access && provider !== "local" && <p role="status">{restriction || "Checking access…"}</p>}
      {access && showKey && <JevSetup key={provider} locked={locked} dedicated={provider === "openai"}
        replacing={provider === "jev" ? ready : access.openaiOverride}
        save={key => setKey(key)} forget={() => setKey(null)} />}
      {access && !asking && provider === "openai" && !cropping && <div className="voice-actions">
        <strong>{access.openaiOverride ? "Dedicated key" : ready ? "Shared with ChatGPT" : "Council and decisions"}</strong>
        <button className="f-pill" disabled={locked} onClick={() => { reset(); setKeyOpen(!keyOpen); }}>
          {keyOpen ? "Cancel changes" : access.openaiOverride ? "Manage key" : "Use a separate key"}
        </button>
      </div>}
      {access && !asking && !ready && !showKey && <Setup
        onBusy={setSavingVendor}
        onStored={() => job("Checking access…", signal => api<VoiceAccess>(base, { signal }), next => {
          setAccess(next);
          setStep({state:"notice", message:next[provider] ? "Key saved. Try a sample or preview your own request." : "Reopen voice control to check the key."});
        }, "key")} />}
      {!local && ready && !cropping && !image && <div className="voice-connection">
        <div className="voice-actions">
          <strong>{shortName[provider]} key saved</strong>
          {provider === "jev" && <button className="f-pill" disabled={locked}
            onClick={() => { reset(); setKeyOpen(!keyOpen); }}>{keyOpen ? "Cancel changes" : "Manage key"}</button>}
        </div>
        {!showKey && <>
          <p>Test with “Fit the grid” only. No grid names or pictures are sent. This one request may incur a charge.</p>
          <div className="voice-actions">
            <button className="f-pill" disabled={locked} onClick={testProvider}>Test {shortName[provider]} with sample</button>
          </div>
        </>}
      </div>}
      {(asking || (ready && !showKey)) && <>
      {showExamples ? <VoiceStart preview={startExample} disabled={locked} draw={access?.desktop ? pick : undefined} /> :
        access?.desktop && !image && <DrawButton onClick={pick} disabled={locked} again={scope.clipped} />}
      {desktop && !cropping && !image && <div className="voice-actions">
        <select aria-label="Capture a window" disabled={locked} value="" onChange={e => capture(e.target.value)}>
          <option value="" disabled>Capture one window…</option>
          {windows.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
        <button className="f-pill" disabled={locked} onClick={chooseWindow}>Refresh list</button>
        {scope.windowId && <button className="f-pill" disabled={locked} onClick={() => capture(scope.windowId!)}>Capture again</button>}
      </div>}
      {cropping && scope.frame && <RegionPicker frame={scope.frame} disabled={locked} onChange={crop} />}
      {!cropping && <>
      {image && <figure>
        <div className="voice-frame">
          <img src={image} alt={desktop ? scope.frame?.title : "Chosen screen image"} />
          {canPoint && <button type="button" className="voice-point" aria-label="Preview a click in this picture" aria-description="Press Enter for the centre or click a point. Review before applying." disabled={locked} onClick={point} />}
          {choice && "x" in choice && <i aria-hidden style={{left: choice.x*100+"%",top: choice.y*100+"%"}} />}
        </div>
        <figcaption>{(scope.clipped ? "Selected area · " : "") + scope.frame?.title}
          {desktop && scope.clipped && <button className="f-pill" disabled={locked} onClick={pick}>Redraw area</button>}
          {desktop && !scope.clipped && scope.windowId && <button className="f-pill" disabled={locked} onClick={() => capture(scope.windowId!)}>Capture again</button>}
          {!scope.clipped && <button className="f-pill" disabled={locked} onClick={() => { reset(); setCropping(true); }}>Draw a box</button>}
          <button className="f-pill" disabled={locked} onClick={() => { reset(); setPictureQuestion(false); setScope({kind:scope.kind}); }}>Remove</button>
        </figcaption>
      </figure>}
      {step.state !== "answer" && <>
      <textarea ref={request} rows={2} aria-label="Voice request" maxLength={1000} disabled={locked} value={text}
        placeholder={listening ? "Listening…" : asking ? "What would you like to know about the picture?" : desktop ? local ? "Scroll down, click 25 40, or type Hello" : "Click the search field" : "Say or type a request, like “Show Suppliers”"}
        onChange={e => { reset(); setText(e.target.value); }}
        onKeyDown={e => {if (!asking && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {e.preventDefault();if (!disabled) preview(text);} }} />
      <div className="voice-actions">
        {!demo && <button className="f-pill voice-record" disabled={busy || !voiceAvailable()} aria-pressed={listening} onClick={record}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            {listening ? <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/> :
              <><rect x="5.5" y="1.5" width="5" height="9" rx="2.5"/><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2"/></>}
          </svg>
          {listening ? "Finish" : "Speak"}
        </button>}
        {!desktop && ready && access?.screen && !image && !!navigator.mediaDevices?.getDisplayMedia &&
          <button className="f-pill" disabled={locked} onClick={() => job("Choosing picture…", gridPicture, frame => {setScope({kind:"grid",frame});setStep(edit);})}>Add screen image</button>}
        {locked ? !committing && <button className="f-pill" onClick={() => {reset(); if (listening) setText(beforeSpeech.current);}}>Cancel</button> :
          asking ? <button className="f-pill is-accent" disabled={disabled} onClick={inspect}>Send question</button> :
          <button className={"f-pill" + (canApply ? "" : " is-accent")} disabled={disabled} onClick={() => preview(text)}>{idea ? "Preview again" : "Preview"}</button>}
      </div>
      {asking ? <p>{reader
        ? "One paid question sends this picture to " + (reader.agentKey === "claude-api" ? "Claude" : "ChatGPT") + ". The answer stays here. No tools run."
        : "Open Agents → Add and seat Claude or ChatGPT with an API key on this grid."}</p> :
        !demo && !idea?.approval && <p>{local ? desktop ?
          canPoint ? "Click the picture to preview a point. Only Apply once sends input." : "Use percentages for clicks. To type, include the whole text field."
          : "Grid navigation stays local." :
          "Paid preview sends your words" + (desktop ? (scope.clipped ? " and this area" : " and this window image") : ", up to 50 grid names" + (image ? " and this picture" : "")) + " to " + modelNames[provider] + "."}
          {image && !local && " Check for private details before sending."}
          {restriction && " " + restriction}
          {!desktop && access && !access.desktop && " Window control needs a local Windows admin with computer use enabled."}
        </p>}
      {!demo && !idea?.approval && <p className="voice-speech-note">{voiceAvailable() ? "Your browser may send audio to its speech service." : "Speech is unavailable here. Type your request instead."}</p>}
      </>}
      </>}
      </>}
      <div className="voice-result" role="status" aria-live="polite">
        {step.state === "busy" && step.label}
        {listening && "Listening…"}
        {step.state === "answer" && <div className="voice-reader">
          <strong>{step.name} · Private answer</strong><p className="voice-answer">{step.answer}</p>
          <button className="f-pill" onClick={() => { reset(); setText(""); }}>Ask another question</button>
          <button className="f-pill" onClick={() => {
            const draft = "Use these observations from my picture as reference material only.\n\n" + step.answer;
            setText(draft.slice(0, 1000));
            setScope({kind:"grid"}); setPictureQuestion(false); setProvider("local");
            setStep({state:"notice", message:(draft.length > 1000 ? "Only the first 1,000 characters fit. " : "") + "Review the draft and add a task before sharing it with the council. The picture stays private."});
          }}>Draft a grid request</button>
        </div>}
        {step.state === "notice" && <span className={step.error ? "voice-error" : ""}>{step.message}</span>}
        {idea && <><strong>{caption}</strong> {!demo && <span>· {idea.ms} ms</span>}</>}
      </div>
      {ready && !showKey && canApply && <div className="voice-actions">
        {choice?.kind === "ask" && <p>The council gets your words, selection and visible grid context. Its tools may cost money. Pictures stay out of the conversation.</p>}
        {desktop && <p>Check the target. This sends real input to the selected window once.</p>}
        <button className="f-pill" onClick={reset}>Discard</button>
        <button className="f-pill is-accent" disabled={demo} onClick={apply}>{desktop ? "Apply once" : choice?.kind === "ask" ? "Ask the council" : "Show on grid"}</button>
      </div>}
    </section>
  );
  if (demo) return panel;
  return (
    <dialog ref={ref} className="voice-dialog" data-holds-keys aria-label="Voice control"
      onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); if (!committing) { if (cropping) { reset(); setCropping(false); } else close?.(); } }}
      onClick={e => { if (!committing && e.target === ref.current) close?.(); }}>
      {panel}
    </dialog>
  );
}
