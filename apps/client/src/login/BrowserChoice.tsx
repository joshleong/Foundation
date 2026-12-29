/**
 * Which profile to sign in with (login/browsers.ts). One press on a row is the whole answer: it opens Google there.
 * The one used last time comes first; the first four show, the rest are one press away.
 */
import { useState } from "react";
import { profileId, type BrowserProfile } from "./browsers";
import "./browser-choice.css";

const SHOWN = 4;

export function BrowserChoice({ profiles, last, busy, onPick }: { profiles: BrowserProfile[]; last?: string; busy?: boolean; onPick(profile: BrowserProfile | undefined, el: Element): void }) {
  const [all, setAll] = useState(false);
  const several = new Set(profiles.map((p) => p.browser)).size > 1;
  // never "1 more": the row it would hide takes the same room
  const shown = all || profiles.length <= SHOWN + 1 ? profiles : profiles.slice(0, SHOWN);
  return (
    <div className="browser-choice" role="group" aria-label="Choose a browser profile to sign in with" data-browser-choice>
      <p className="browser-choice-ask" data-shape="text">
        Which {several ? "browser" : profiles[0]?.browserName} profile?
      </p>
      <ul>
        {shown.map((p) => (
          <li key={profileId(p)}>
            <button type="button" disabled={busy} onClick={(e) => onPick(p, e.currentTarget)} data-profile={profileId(p)}>
              <span className="browser-choice-face" aria-hidden>
                {(p.name[0] ?? "?").toUpperCase()}
              </span>
              <span className="browser-choice-words">
                <strong>{p.name}</strong>
                <span>{p.email || "Not signed in to Google"}</span>
              </span>
              <span className="browser-choice-note">{[several && p.browserName, profileId(p) === last && "Last used"].filter(Boolean).join(" · ")}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="browser-choice-more">
        {shown.length < profiles.length && (
          <button type="button" className="login-or" onClick={() => setAll(true)}>
            {profiles.length - shown.length} more
          </button>
        )}
        <button type="button" className="login-or" disabled={busy} onClick={(e) => onPick(undefined, e.currentTarget)}>
          Default browser
        </button>
      </div>
    </div>
  );
}
