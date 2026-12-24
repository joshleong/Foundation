import type { ReactNode } from "react";

function Scene({ children, name }: { children: ReactNode; name: string }) {
  return <svg className={"voice-art voice-art-" + name} viewBox="0 0 112 72" fill="none" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>;
}

/** A miniature of the grid at two framings. The viewfinder stays put while the cards fit. */
export function FitArt() {
  return <Scene name="fit">
    <path d="M12 24V14q0-4 4-4h10M86 10h10q4 0 4 4v10M12 48v10q0 4 4 4h10M86 62h10q4 0 4-4V48"
      stroke="currentColor" strokeWidth="2.5" />
    <g className="voice-map">
      <path d="M44 35H69" stroke="var(--color-dim)" strokeDasharray="2 3"/>
      <g className="voice-sheet">
        <rect x="23" y="16" width="31" height="42" rx="4" fill="var(--color-carrier-picked)" />
        <rect x="23" y="13" width="31" height="42" rx="4" fill="var(--color-raise)" stroke="var(--color-dim)"/>
        <rect x="28" y="19" width="21" height="13" rx="2" fill="var(--color-pulse-dim)" />
        <path d="m29 29 6-5 4 3 5-5 4 3" stroke="currentColor" />
        <path d="M29 38h18m-18 6h11" stroke="var(--color-mist)" />
      </g>
      <g className="voice-note">
        <rect x="62" y="15" width="27" height="18" rx="4" fill="currentColor" />
        <path d="M68 22h14m-14 5h8" stroke="var(--color-on-fill)" />
      </g>
      <g className="voice-bars">
        <rect x="62" y="41" width="27" height="16" rx="4" fill="var(--color-carrier-picked)"/>
        <rect x="62" y="38" width="27" height="16" rx="4" fill="var(--color-raise)" stroke="var(--color-dim)"/>
        <path d="M69 49v-3m6 3v-6m6 6v-4" stroke="currentColor" strokeWidth="3"/>
      </g>
    </g>
  </Scene>;
}

export function CouncilArt() {
  return <Scene name="council">
    <g className="voice-question">
      <path d="M23 25h34q6 0 6 6v19q0 6-6 6H37L25 65v-9h-2q-6 0-6-6V31q0-6 6-6" fill="var(--color-carrier-picked)"/>
      <path d="M23 22h34q6 0 6 6v19q0 6-6 6H37L25 62v-9h-2q-6 0-6-6V28q0-6 6-6Z"
        fill="var(--color-raise)" stroke="var(--color-dim)" />
      <path d="M25 32h14m-14 6h26m-26 6h17" stroke="var(--color-mist)" />
    </g>
    <g className="voice-reply">
      <path d="M54 10h31q10 0 10 10v12q0 9-10 9h-1v9l-13-9H54q-10 0-10-9V20q0-10 10-10Z" fill="currentColor" />
      <g fill="var(--color-on-fill)">
        <circle cx="59" cy="26" r="2.8"/><circle cx="69.5" cy="26" r="2.8"/><circle cx="80" cy="26" r="2.8"/>
      </g>
    </g>
  </Scene>;
}

/** The cursor follows the far corner as the selected region expands. */
export function AreaArt() {
  return <Scene name="area">
    <rect x="12" y="12" width="79" height="48" rx="6" fill="var(--color-carrier-picked)" />
    <rect x="12" y="9" width="79" height="48" rx="6" fill="var(--color-raise)" stroke="var(--color-dim)"/>
    <path d="M13 20h77M20 14.5h.1m5 0h.1m5 0h.1" stroke="var(--color-dim)" strokeWidth="2"/>
    <path d="M20 29h14m-14 7h10m-10 7h12" stroke="var(--color-dim)"/>
    <rect x="41" y="26" width="40" height="23" rx="2" fill="var(--color-carrier-faint)"/>
    <g className="voice-selection">
      <rect x="41" y="26" width="40" height="23" rx="2" fill="var(--color-pulse-dim)" stroke="currentColor" strokeDasharray="3 3" vectorEffect="non-scaling-stroke"/>
    </g>
    <rect x="38" y="23" width="6" height="6" rx="1.5" fill="currentColor"/>
    <path className="voice-pointer" d="m81 49 19 7-8 3 5 6-4 3-5-7-4 8Z" fill="currentColor" stroke="var(--color-raise)" strokeWidth="2.5" />
  </Scene>;
}

/** Only a successful send draws the check. It doesn't claim to know the outcome. */
export function SentArt() {
  return <Scene name="sent">
    <rect x="11" y="9" width="78" height="51" rx="7" stroke="var(--color-dim)" strokeWidth="2" fill="var(--color-raise)" />
    <path d="M12 21h76M20 15h.2m6 0h.2m6 0h.2" stroke="var(--color-dim)" strokeWidth="2"/>
    <rect x="22" y="29" width="44" height="22" rx="3" fill="var(--color-pulse-dim)" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
    <circle cx="81" cy="47" r="20" fill="var(--color-ok)" stroke="var(--color-abyss)" strokeWidth="4"/>
    <path className="voice-check" pathLength="1" d="m72 47 6 6 12-13" stroke="var(--color-on-fill)" strokeWidth="4"/>
  </Scene>;
}
