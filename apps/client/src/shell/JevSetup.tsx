import { useState, type FormEvent } from "react";
import { openExternal } from "../utils/media";

type Props = {
  dedicated?: boolean;
  replacing?: boolean;
  locked?: boolean;
  save?: (key: string) => void;
  forget?: () => void;
};

/** The field owns the secret only until submit. No key values in UI state or telemetry. */
export function JevSetup({ dedicated, replacing, locked, save, forget }: Props) {
  const company = dedicated ? "OpenAI" : "TypeSafe";
  const name = dedicated ? "OpenAI Decisions" : "Jev";
  const keyPage = dedicated ? "https://platform.openai.com/api-keys" : "https://console.typesafe.ai/keys";
  const [help, setHelp] = useState("");
  const demo = !save;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked || !save) return;
    const input = e.currentTarget.elements.namedItem("decisionKey") as HTMLInputElement;
    const key = input.value.trim();
    if (!/^[!-~]{12,2048}$/.test(key)) {
      setHelp("Paste the full key from " + company + " on one line.");
      input.focus();
      return;
    }
    input.value = "";
    setHelp("");
    save(key);
  }
  return (
    <form className="voice-guide" data-jev-setup={!dedicated || undefined} data-decision-key={name} onSubmit={submit}>
      <div className="voice-guide-heading">
        <strong>{replacing ? "Replace the " + name + " key" : "Connect " + name}</strong>
        <p>{dedicated ? "Use this key only for decision previews. Council seats keep their own connection." : "Jev suggests one step at a time. You decide whether to take it."}</p>
      </div>
      <ol>
        <li>
          <strong>Create and copy an API key</strong>
          <button className="f-pill" type="button" disabled={locked || demo} onClick={() => void openExternal(keyPage)}>Open {company} keys ↗</button>
        </li>
        <li>
          <label>
            <strong>Paste the key</strong>
            <input name="decisionKey" type="password" aria-label={dedicated ? "OpenAI Decisions API key" : "TypeSafe API key"} placeholder={demo ? "Offline example" : company+" API key"} disabled={locked || demo} autoComplete="off" spellCheck={false} onChange={() => setHelp("")} aria-invalid={!!help} />
          </label>
          {help && <p className="voice-error" role="alert">{help}</p>}
          <p>Stored encrypted for local admins on this server. Saving makes no paid call.</p>
          <div className="voice-actions">
            {replacing && <button className="f-pill" type="button" disabled={locked} onClick={forget}>Forget key</button>}
            <button className="f-pill is-accent" type="submit" disabled={locked || demo}>{replacing ? "Replace key" : "Save key"}</button>
          </div>
        </li>
        <li>
          <strong>Try a sample</strong>
          <p>“Fit the grid” checks the connection. {company} may charge for this test.</p>
        </li>
      </ol>
    </form>
  );
}
