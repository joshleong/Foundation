/**
 * An invitation a person at the server's computer made for this phone (apps/server/src/network.ts mintInvite):
 * a link whose code rides in the fragment, or a short code typed with the email. Either is exchanged once, by
 * POST /auth/invite, with exactly the body below. The phone never asks for `bearer`: the server answers with an
 * HttpOnly cookie for its own origin, which is where the exchange is made (src-tauri/src/redeem.js).
 */

export type Invitation = { code: string } | { email: string; short: string };

export type ParsedInvitation = { ok: true; invitation: Invitation } | { ok: false; says: string };

const CODE = /^[A-Za-z0-9_-]{40,64}$/;
const JOIN = /^#\/join\/([A-Za-z0-9_-]{40,64})\/?$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** the server's own sentence for an invitation it cannot read (network.ts redeemInvite) */
export const MALFORMED = "Paste the invitation link, or type your email and the code you were given.";

/** the code an invitation link carries and the origin it was made for, or null when the text is not such a link */
export function joinLink(text: string): { origin: string; code: string } | null {
  try {
    const url = new URL(text.trim());
    const m = JOIN.exec(url.hash);
    return m ? { origin: url.origin, code: m[1] } : null;
  } catch {
    return null;
  }
}

/** what a person typed on Sign in, as the body the server takes; `origin` is the server this phone is connecting to */
export function parseInvitation(typed: { link: string; email: string; short: string }, origin: string): ParsedInvitation {
  const link = typed.link.trim();
  if (link) {
    if (CODE.test(link)) return { ok: true, invitation: { code: link } };
    const join = joinLink(link);
    if (!join) return { ok: false, says: "That is not an invitation link. It ends in /#/join/ and a long code." };
    if (join.origin !== origin) return { ok: false, says: `That invitation is for ${join.origin.replace(/^https?:\/\//, "")}. This phone is connecting to ${origin.replace(/^https?:\/\//, "")}.` };
    return { ok: true, invitation: { code: join.code } };
  }
  const email = typed.email.trim().toLowerCase();
  const short = typed.short.trim();
  if (!email && !short) return { ok: false, says: MALFORMED };
  if (!EMAIL.test(email)) return { ok: false, says: "Type the work email the invitation was made for." };
  // the server reads the code without its dash or spaces, in either case: ten characters
  if (short.toUpperCase().replace(/[^A-Z0-9]/g, "").length !== 10) return { ok: false, says: "The code is ten characters, like HQ7RT-M4KWA." };
  return { ok: true, invitation: { email, short } };
}
