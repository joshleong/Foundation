/**
 * The pages a sign-in shows in the browser: "Sign in an app?" with the app's code, and the plain ones a sign-in
 * ends on. Server-rendered, no script, nothing loaded from anywhere (flowform.ts PAGE_HEADERS), in Foundation's
 * paper and ink. Beside the words, the sky: a dot for each day of the year, and in it the figure the code draws
 * (packages/protocol signInFigure), the same one the app is showing. apps/chatserver/src/signin_page.rs draws the
 * same page from the same styles.
 */
import { figurePath, signInFigure } from "@foundation/protocol";
import { SIGN_IN_CSS } from "./signinpagecss.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** how it ended: done, turned down with nothing done, or gone wrong */
export type SignInTone = "ok" | "quiet" | "bad";

const MARKS: Record<SignInTone, string> = { ok: "M-22 2L-6 18L26 -18", quiet: "M-20 0H20", bad: "M0 -26V8M0 25V25.1" };

function sky(inner: string): string {
  return `<svg class="sky" viewBox="-100 -100 200 200" aria-hidden="true">
<circle class="days" r="96" pathLength="365"/><circle class="months" r="88" pathLength="12"/>
<circle class="orbit" r="78" pathLength="1"/><circle class="orbit" r="70" pathLength="1"/>
<g class="turn"><path class="trail" d="M54.2 -56.1A78 78 0 0 1 78 0"/><circle class="bead" cx="78" r="2.4"/></g>
<g class="turn back"><circle class="bead" cx="-70" r="1.6"/></g>
${inner}</svg>`;
}

function shell(title: string, name: string, cls: string, picture: string, words: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · ${name}</title>
<style>${SIGN_IN_CSS}</style></head>
<body class="${cls}"><main><div><p class="eyebrow">${name}</p><h1>${esc(title)}</h1>
${words}</div>
${sky(picture)}
</main></body></html>`;
}

/** a sign-in that ended in the browser: a title, a sentence and a mark */
export function endPage(title: string, body: string, tone: SignInTone, name = "Foundation"): string {
  return shell(title, name, `is-${tone}`, `<path class="mark" pathLength="1" d="${MARKS[tone]}"/>`, `<p>${esc(body)}</p>`);
}

/** an app is asking to sign in as this person: its code, and the press that answers */
export function askPage(who: { name: string; email: string }, code: string, action: string, name = "Foundation"): string {
  const stars = signInFigure(code);
  return shell(
    "Sign in an app?",
    name,
    "is-ask",
    `<path class="line" pathLength="1" d="${figurePath(stars)}"/><path class="stars" d="${stars.map((s) => `M${s.x} ${s.y}h.01`).join("")}"/>`,
    `<p>An app on a computer is asking to sign in to ${name} as <strong>${esc(who.name)}</strong> (${esc(who.email)}).</p>
<p>That app shows a code on its own screen. It should be this one:</p>
<div class="code">${esc(code)}</div>
<p>Press <strong>This is me</strong> only if you started this and the app in front of you shows the same code. If someone sent you this link, press <strong>Not me</strong>.</p>
<div class="acts"><form method="post" action="${action}/yes"><button class="press yes" type="submit">This is me, sign that app in</button></form>
<form method="post" action="${action}/no"><button class="press" type="submit">Not me</button></form></div>`,
  );
}
