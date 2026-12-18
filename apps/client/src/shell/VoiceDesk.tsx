import { useEffect, useRef, useState } from "react";
import { localVoice, type VoiceAccess, type VoiceFrame, type VoicePreview, type VoiceProvider } from "@foundation/protocol";
import { api } from "../lib/api";
import { listen, voiceAvailable, type Listening } from "../lib/voice";
import { activeBoard } from "../sync/board";
import { requestSnap } from "../state/store";
import { describeChoice, frameTarget, gridPicture, gridTargets, type GridTarget } from "./voiceTargets";
import { JevSetup } from "./JevSetup";
import { VoiceOpenAISetup } from "./VendorSetup";
import "./voice-desk.css";

type Step =
  | { state: "edit" | "listening" }
  | { state: "busy"; label: string; commit?: "apply" | "key" }
  | { state: "notice"; message: string; error?: boolean }
  | ({ state: "preview"; target?: GridTarget; ms: number } & VoicePreview);

type Scope = { kind: "grid"; image?: string } | { kind: "window"; frame?: VoiceFrame; windowId?: string };
type Props = { board: string; initial?: string; initialProvider?: VoiceProvider; close(): void; ask(text: string): boolean };
const edit = { state: "edit" } as const;
const modelNames = { local: "Local rules", jev: "Jev · TypeSafe", openai: "OpenAI Decisions" };
const sample: GridTarget = { kind: "section", name: "Suppliers", id: "example" };

/** With no board this is the offline specimen. It never opens a device or starts a run. */
export function VoiceDesk({ board, ask, close, initial = "", initialProvider = "local" }: Props | { [K in keyof Props]?: never }) {
  const demo = !board;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const [access, setAccess] = useState<VoiceAccess>();
  const [restriction, setRestriction] = useState("");
  const [scope, setScope] = useState<Scope>({ kind: "grid" });
  const [provider, setProvider] = useState<VoiceProvider>(initialProvider);
  const [text, setText] = useState(demo ? "Show Suppliers" : initial.slice(0, 1000));
  const [step, setStep] = useState<Step>(edit);
  const [windows, setWindows] = useState<{id:string; title:string}[]>([]);
  const [keyOpen, setKeyOpen] = useState(false);
  const [savingVendor, setSavingVendor] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const mic = useRef<Listening | null>(null);
  const base = "/api/boards/" + encodeURIComponent(board ?? "") + "/voice";
  const desktop = scope.kind === "window";
  const image = desktop ? scope.frame?.image : scope.image;
  const busy = step.state === "busy" || savingVendor;
  const listening = step.state === "listening";
  const locked = busy || listening;
  const local = provider === "local";
  const ready = local || !!access?.[provider];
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

  function job<T>(label: string, run: (signal: AbortSignal) => Promise<T>, finish: (value: T) => void, commit?: "apply" | "key") {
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
    if (key === null && !window.confirm("Forget the TypeSafe key for everyone on this server?")) return;
    job("Saving…", signal => post<VoiceAccess>("key", key === null ? { confirm: true } : { key }, signal, key === null ? "DELETE" : "PUT"),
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
    setWindows([]);
    setScope({ kind: "window" });
    job("Looking for windows…", signal => post<{windows:typeof windows}>("windows", {}, signal), result => {
      setWindows(result.windows);
      setStep(result.windows.length ? edit : {state:"notice",message:"No supported windows found. Open an app and refresh."});
    });
  }

  function capture(windowId: string) {
    reset();
    setScope({ kind: "window" });
    if (windowId) job("Capturing…", signal => post<VoiceFrame>("capture", { windowId }, signal),
      frame => { setScope({ kind: "window", frame, windowId }); setStep(edit); });
  }

  function preview(words: string) {
    if (!words.trim() || busy) return;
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

  function record() {
    if (mic.current) return mic.current.stop();
    reset();
    setText("");
    setStep({state:"listening"});
    mic.current = listen({
      heard: t => setText(t.slice(0, 1000)),
      done: t => {
        mic.current = null;
        setStep(edit);
        setText(t.slice(0, 1000));
        if (t.length > 1000) return setStep({ state: "notice", message: "Try a shorter request.", error: true });
        if (t && local && !desktop) preview(t);
      },
      failed: message => { mic.current = null; setStep({ state: "notice", message, error: true }); },
    });
  }

  function apply() {
    if (!idea || !board || activeBoard()?.boardId !== board) return;
    if (desktop) {
      if (!idea.approval) return;
      setScope({kind:"window", windowId: scope.windowId});
      job("Applying…", signal => post("apply", { approval: idea.approval, confirm: true }, signal), () => {
        setStep({state:"notice",message:"Step sent. Capture the window again to check the result."});
      }, "apply");
      return;
    }
    if (idea.target) {
      if (!frameTarget(idea.target)) return setStep({state:"notice", message:"That item changed. Preview again.", error:true});
    } else if (choice?.kind === "fit") requestSnap({kind:"all"});
    else if (choice?.kind !== "ask" || !ask?.(text)) return;
    close?.();
  }

  const missing = !ready && provider === "jev";
  const showKey = !demo && provider === "jev" && (missing || keyOpen);
  const disabled = !ready || !text.trim() || locked || (desktop && !scope.frame);
  const caption = choice && describeChoice(choice, idea?.target);
  const committing = savingVendor || (step.state === "busy" && !!step.commit);
  const panel = (
    <section className="voice-desk" data-voice-desk onKeyDown={e => e.stopPropagation()}>
      <header><strong>Voice control</strong>
        {demo ? <span>Offline example</span> : <button type="button" className="f-pill" disabled={committing} onClick={close}>Close <span className="f-kbd">Esc</span></button>}
      </header>
      <div className="voice-options">
        <label>Target
          <select value={scope.kind} disabled={locked || !access?.desktop} onChange={e => {
            if (e.target.value === "window") chooseWindow();
            else { reset(); setWindows([]); setScope({kind:"grid"}); }
          }}>
            <option value="grid">This grid</option>
            {access?.desktop && <option value="window">Desktop window</option>}
          </select>
        </label>
        <label>Decision model
          <select value={provider} disabled={locked || demo} onChange={e => {
            reset(); setProvider(e.target.value as VoiceProvider); setKeyOpen(false);
            if (!desktop) setScope({kind:"grid"});
          }}>
            {Object.entries(modelNames).map(([id,label]) => <option key={id} value={id}>{label}{access && id !== "local" && !access[id as "jev" | "openai"] ? " · Set up" : ""}</option>)}
          </select>
        </label>
      </div>
      {!demo && !access && provider !== "local" && <p role="status">{restriction || "Checking access…"}</p>}
      {access && provider === "jev" && showKey && <JevSetup locked={locked} replacing={!missing}
        save={key => setKey(key)} forget={() => setKey(null)} />}
      {access && !ready && provider === "openai" && <VoiceOpenAISetup
        onBusy={setSavingVendor}
        onStored={() => job("Checking access…", signal => api<VoiceAccess>(base, { signal }), next => {
          setAccess(next);
          setStep({state:"notice", message:next.openai ? "Key saved. Try a sample or preview your own request." : "Reopen voice control to check the OpenAI key."});
        }, "key")} />}
      {!local && ready && <div className="voice-connection">
        <div className="voice-actions">
          <strong>{provider === "jev" ? "Jev" : "OpenAI"} key saved</strong>
          {provider === "jev" && <button className="f-pill" disabled={locked}
            onClick={() => { reset(); setKeyOpen(!keyOpen); }}>{keyOpen ? "Cancel changes" : "Manage key"}</button>}
        </div>
        {!showKey && <>
          <p>Test with “Fit the grid” only. No grid names or pictures are sent. This one request may incur a charge.</p>
          <div className="voice-actions">
            <button className="f-pill" disabled={locked} onClick={testProvider}>Test {provider === "jev" ? "Jev" : "OpenAI"} with sample</button>
          </div>
        </>}
      </div>}
      {ready && !showKey && <>
      {desktop && <div className="voice-actions">
        <select aria-label="Capture a window" disabled={locked} value="" onChange={e => capture(e.target.value)}>
          <option value="" disabled>Capture one window…</option>
          {windows.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
        <button className="f-pill" disabled={locked} onClick={chooseWindow}>Refresh list</button>
        {scope.windowId && <button className="f-pill" disabled={locked} onClick={() => capture(scope.windowId!)}>Capture again</button>}
      </div>}
      {image && <figure>
        <div className="voice-frame">
          <img src={image} alt={desktop ? scope.frame?.title : "Chosen screen image"} />
          {choice && "x" in choice && <i aria-hidden style={{left: choice.x*100+"%",top: choice.y*100+"%"}} />}
        </div>
        <figcaption>{desktop ? scope.frame?.title : "One still"}<button className="f-pill" disabled={locked} onClick={() => {reset();setScope({kind:scope.kind})}}>Remove</button></figcaption>
      </figure>}
      <textarea rows={2} aria-label="Voice request" maxLength={1000} disabled={locked} value={text} autoFocus={!demo}
        placeholder={listening ? "Listening…" : desktop ? local ? "Scroll down, click 25 40, or type Hello" : "Click the search field" : "Show Suppliers, fit the grid, or ask the council"}
        onChange={e => { reset(); setText(e.target.value); }}
        onKeyDown={e => {if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {e.preventDefault();if (!disabled) preview(text);} }} />
      <div className="voice-actions">
        {!demo && <button className="f-pill" disabled={busy || !voiceAvailable()} aria-pressed={listening} onClick={record}>{listening ? "Finish" : "Speak"}</button>}
        {!desktop && !local && ready && access?.screen && !image && !!navigator.mediaDevices?.getDisplayMedia &&
          <button className="f-pill" disabled={locked} onClick={() => job("Choosing picture…", gridPicture, image => {setScope({kind:"grid",image});setStep(edit);})}>Add screen image</button>}
        {locked ? !committing && <button className="f-pill" onClick={() => {reset(); if (listening) setText("");}}>Cancel</button> :
          <button className={"f-pill" + (canApply ? "" : " is-accent")} disabled={disabled} onClick={() => preview(text)}>{idea ? "Preview again" : "Preview"}</button>}
      </div>
      {!demo && <p>{local ? desktop ? "Clicks use percentages from the top left. Type works in supported text fields." : "Grid navigation stays local." :
        "Paid preview sends your words" + (desktop ? " and this window image" : ", up to 50 grid names" + (image ? " and this picture" : "")) + " to " + modelNames[provider] + "."}
        {image && !local && " Check the picture for private data. Visual targeting is experimental."}
        {restriction && " " + restriction}
        {!desktop && access && !access.desktop && " Window control needs a local Windows admin with computer use enabled."}
        {!voiceAvailable() ? " Speech is unavailable here." : " Your browser may send audio to its speech service."}</p>}
      </>}
      <div className="voice-result" role="status" aria-live="polite">
        {step.state === "busy" && step.label}
        {listening && "Listening…"}
        {step.state === "notice" && <span className={step.error ? "voice-error" : ""}>{step.message}</span>}
        {idea && <><strong>{caption}</strong> {!demo && <span>· {idea.ms} ms</span>}</>}
      </div>
      {ready && !showKey && canApply && <div className="voice-actions">
        {choice?.kind === "ask" && <p>The grid’s agents get the request text and may use paid tools. Pictures stay out of the conversation.</p>}
        {desktop && <p>Check the target. This sends real input to the selected window once.</p>}
        <button className="f-pill" onClick={reset}>Discard</button>
        <button className="f-pill is-accent" disabled={demo} onClick={apply}>{desktop ? "Apply once" : choice?.kind === "ask" ? "Ask the council" : "Show on grid"}</button>
      </div>}
    </section>
  );
  if (demo) return panel;
  return (
    <dialog ref={ref} className="voice-dialog" data-holds-keys aria-label="Voice control"
      onCancel={e => { e.preventDefault(); if (!committing) close?.(); }}
      onClick={e => { if (!committing && e.target === ref.current) close?.(); }}>
      {panel}
    </dialog>
  );
}
