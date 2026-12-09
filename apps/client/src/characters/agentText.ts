/**
 * What an agent wrote, as it should read (2026-12-09, Josh: "being careful to render all of the thinking, assets
 * logic and math that she uses"). Its words are markdown (utils/markdown: headings, lists, tables, code, the grid's
 * own files as pictures), and the formulas in them are set as formulas, not left as dollar signs and backslashes.
 *
 * The math is a small setter, not TeX: fractions, powers and indices, roots, the Greek letters and the usual
 * operators. Anything it doesn't know stays as it was written, in the formula's face, so nothing is lost.
 */

import { escapeText, renderMarkdown } from "../utils/markdown";

const SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", lambda: "λ", mu: "μ",
  nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡",
  sim: "∼", propto: "∝", infty: "∞", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", to: "→", rightarrow: "→", leftarrow: "←",
  Rightarrow: "⇒", Leftrightarrow: "⇔", in: "∈", notin: "∉", subset: "⊂", cup: "∪", cap: "∩", forall: "∀", exists: "∃", degree: "°",
  circ: "∘", ldots: "…", dots: "…", cdots: "⋯", quad: " ", qquad: "  ", ",": " ", ";": " ", "!": "", " ": " ", "%": "%", "$": "$", "{": "{", "}": "}",
};

/** the group that starts at `i` (a `{…}` with its braces matched, or one character or one command): its inside and where it ends */
function group(s: string, i: number): { body: string; end: number } {
  if (s[i] === "{") {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === "{") depth++;
      else if (s[j] === "}" && --depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
    }
    return { body: s.slice(i + 1), end: s.length };
  }
  if (s[i] === "\\") {
    const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
    if (m) return { body: m[0], end: i + m[0].length };
  }
  return { body: s[i] ?? "", end: i + 1 };
}

/** one formula's source as HTML (escaped; only this file's own spans) */
export function mathHtml(tex: string): string {
  const s = tex.trim();
  let out = "";
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
      const name = m?.[1] ?? "";
      i += (m?.[0].length ?? 1);
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const a = group(s, i);
        const b = group(s, a.end);
        out += `<span class="m-frac"><span>${mathHtml(a.body)}</span><span>${mathHtml(b.body)}</span></span>`;
        i = b.end;
      } else if (name === "sqrt") {
        const a = group(s, i);
        out += `√<span class="m-root">${mathHtml(a.body)}</span>`;
        i = a.end;
      } else if (name === "text" || name === "mathrm" || name === "operatorname" || name === "textbf" || name === "mathbf") {
        const a = group(s, i);
        out += `<span class="m-text">${escapeText(a.body)}</span>`;
        i = a.end;
      } else if (name === "left" || name === "right" || name === "displaystyle" || name === "big" || name === "Big") {
        // sizing only: the bracket that follows stands as it is
      } else if (name === "\\") {
        out += "<br>";
      } else if (name in SYMBOLS) {
        out += SYMBOLS[name];
      } else if (/^(sin|cos|tan|log|ln|exp|min|max|lim|det|mod)$/.test(name)) {
        out += `<span class="m-text">${name}</span>`;
      } else {
        out += escapeText(`\\${name}`);
      }
    } else if (c === "^" || c === "_") {
      const a = group(s, i + 1);
      out += `<${c === "^" ? "sup" : "sub"}>${mathHtml(a.body)}</${c === "^" ? "sup" : "sub"}>`;
      i = a.end;
    } else if (c === "{") {
      const a = group(s, i);
      out += mathHtml(a.body);
      i = a.end;
    } else if (c === "}") {
      i++;
    } else if (c === "*") {
      out += "·";
      i++;
    } else if (c === "-" && /[\s(=]|^$/.test(s[i - 1] ?? "")) {
      out += "−";
      i++;
    } else {
      out += escapeText(c);
      i++;
    }
  }
  return out;
}

// a formula's place in the text while the markdown is rendered round it: letters no markdown rule reads
const HOLD = (n: number) => `${n}`;

/** an agent's words as HTML: markdown, with its formulas set. Code spans and fences keep their dollars. */
export function agentHtml(text: string): string {
  const held: string[] = [];
  const keep = (html: string) => HOLD(held.push(html) - 1);
  // code first: nothing inside it is a formula
  const parts = text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/);
  const src = parts
    .map((p, i) => {
      if (i % 2) return p;
      return p
        .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a: string, b: string) => `\n\n${keep(`<span class="m-block">${mathHtml(a ?? b)}</span>`)}\n\n`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_, a: string) => keep(`<span class="m-inline">${mathHtml(a)}</span>`))
        // $…$ on one line, not a price: no space just inside, and not followed by a digit ("$5 and $6")
        .replace(/(^|[^\\$\w])\$([^\s$][^$\n]*?[^\s$\\]|[^\s$])\$(?![\d\w])/g, (_, lead: string, a: string) => `${lead}${keep(`<span class="m-inline">${mathHtml(a)}</span>`)}`);
    })
    .join("");
  return renderMarkdown(src).replace(/(\d+)/g, (_, n: string) => held[Number(n)] ?? "");
}
