import { useState, type FormEvent } from "react";
import { openExternal } from "../utils/media";

const keyPage = "https://console.typesafe.ai/keys";
type Props = {
  replacing?: boolean;
  locked?: boolean;
  save?: (key: string) => void;
  forget?: () => void;
};

/** The field owns the secret only until submit. No key values in UI state or telemetry. */
export function JevSetup({ replacing, locked, save, forget }: Props) {
  const [help, setHelp] = useState("");
  const demo = !save;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked || !save) return;
    const input = e.currentTarget.elements.namedItem("jevKey") as HTMLInputElement;
    const key = input.value.trim();
    if (!/^[!-~]{12,2048}$/.test(key)) {
      setHelp("Paste the full key from TypeSafe on one line.");
      input.focus();
      return;
    }
    input.value = "";
    setHelp("");
    save(key);
  }
  return (
    <form className="voice-guide" data-jev-setup onSubmit={submit}>
      <div className="voice-guide-heading">
        <strong>{replacing ? "Replace the Jev key" : "Connect Jev"}</strong>
        <p>Jev suggests one step at a time. You choose whether to take it.</p>
      </div>
      <ol>
        <li>
          <strong>Get a TypeSafe key</strong>
          <p>Sign in, create an API key and copy it. Come back here to paste it.</p>
          <button className="f-pill" type="button" disabled={locked || demo} onClick={() => void openExternal(keyPage)}>Open TypeSafe keys ↗</button>
        </li>
        <li>
          <label>
            <strong>Paste the key</strong>
            <input name="jevKey" type="password" aria-label="TypeSafe API key" placeholder={demo ? "Offline example" : "TypeSafe API key"} disabled={locked || demo} autoComplete="off" spellCheck={false} onChange={() => setHelp("")} aria-invalid={!!help} />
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
          <p>After saving, you can test Jev with “Fit the grid”. TypeSafe may charge for the test.</p>
        </li>
      </ol>
    </form>
  );
}
