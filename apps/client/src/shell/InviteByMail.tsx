/**
 * Asking a colleague into a huddle by their email address, for someone who has never opened Foundation: under the
 * people to invite, and only where this server can send email (docs/reach.md). The server says who may be asked.
 */

import { useRef, useState } from "react";

export function InviteByMail({ onAsk }: { onAsk(email: string, once: string): Promise<unknown> }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" } | { kind: "sent" | "bad"; words: string }>({ kind: "idle" });
  // one invitation a press: pressing again after it failed is the same one, so it is never sent twice
  const once = useRef({ email: "", id: "" });
  const send = () => {
    const to = email.trim().toLowerCase();
    if (!to || state.kind === "sending") return;
    if (once.current.email !== to) once.current = { email: to, id: crypto.randomUUID() };
    setState({ kind: "sending" });
    onAsk(to, once.current.id).then(
      () => {
        once.current = { email: "", id: "" };
        setEmail("");
        setState({ kind: "sent", words: `Emailed ${to}. The link brings them into this huddle.` });
      },
      (e: Error) => setState({ kind: "bad", words: e.message }),
    );
  };
  return (
    <form className="huddle-mail" data-huddle-mail={state.kind} onSubmit={(e) => { e.preventDefault(); send(); }}>
      <input
        className="places-field" type="email" inputMode="email" autoComplete="off" autoCapitalize="off" spellCheck={false} value={email}
        placeholder="A colleague's email" aria-label="Invite someone by email"
        onChange={(e) => { setEmail(e.target.value); if (state.kind !== "sending") setState({ kind: "idle" }); }}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <button type="submit" className="f-pill" disabled={!email.trim() || state.kind === "sending"}>
        {state.kind === "sending" ? "Sending…" : "Email"}
      </button>
      {"words" in state && <span className={"huddle-mail-said" + (state.kind === "bad" ? " is-bad" : "")} role={state.kind === "bad" ? "alert" : "status"}>{state.words}</span>}
    </form>
  );
}
