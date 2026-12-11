/**
 * #/design: a page card opening (its mark in the bottom right, by step) and the built-in browser's remembered sign-ins
 * (the offer over the page, the key pill with its list). Specimens only: nothing here opens a browser.
 */
import "../shell/browser-tool.css";
import "../neuron/neuron.css";
import { useState } from "react";
import { OpeningMark, type OpeningStep } from "../panels/HostPage";
import { SignInOfferSheet, SignInsPill } from "../shell/SignInOffer";

const STEPS: Array<{ step: OpeningStep; ago: number; w: number; h: number }> = [
  { step: 0, ago: 1_000, w: 420, h: 260 },
  { step: 1, ago: 6_000, w: 420, h: 260 },
  { step: 1, ago: 18_000, w: 560, h: 320 },
  { step: 2, ago: 2_000, w: 260, h: 180 },
];

export function PageOpeningDemo() {
  const [now] = useState(() => Date.now());
  const [offer, setOffer] = useState<{ id: string; site: string; user: string } | null>({ id: "demo", site: "onshape.com", user: "josh@formindustries.co" });
  const [list, setList] = useState([
    { site: "onshape.com", user: "josh@formindustries.co" },
    { site: "normallab.co", user: "josh@normallab.co" },
  ]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }} data-design-opening>
        {STEPS.map((s, i) => (
          <div key={i} className="host-page" style={{ position: "relative", width: s.w, height: s.h, borderRadius: "var(--radius-card)", overflow: "hidden", boxShadow: "0 0 0 1px var(--color-line)" }}>
            <div className="host-page-view">
              <div className="host-page-still has-picture" style={{ background: "repeating-linear-gradient(0deg, var(--color-panel) 0 22px, var(--color-paper) 22px 44px)" }}>
                <div className="host-page-foot">
                  <span className="host-page-seen">
                    <b>PartForm</b> · seen 14:02
                  </span>
                </div>
                <OpeningMark step={s.step} domain="partform.apps.normallab.co" since={now - s.ago} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <div style={{ position: "relative", width: 560, height: 260, borderRadius: "var(--radius-card)", overflow: "hidden", boxShadow: "0 0 0 1px var(--color-line)", background: "var(--color-paper)" }} data-design-signin>
          <SignInOfferSheet offer={offer} onAnswer={() => setOffer(null)} />
          {!offer && (
            <button type="button" className="f-pill" style={{ margin: 16 }} onClick={() => setOffer({ id: "demo", site: "onshape.com", user: "josh@formindustries.co" })}>
              Show the offer again
            </button>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "flex-start", width: 320, minHeight: 200, padding: 8 }} className="tool-addr">
          <SignInsPill list={list} onForget={(site) => setList((l) => l.filter((x) => x.site !== site))} />
        </div>
      </div>
    </div>
  );
}
