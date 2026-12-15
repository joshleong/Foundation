/**
 * Which guide card a refused key gets (shell/GuideCard.tsx). The server names why it refused a key with a `code`
 * (apps/server/src/vendors.ts `setVendorKey`): each code is a different thing for a person to do, so each has its own
 * title, steps, drawing and action. The body is always the server's own sentence. Pure: what an action does (open a
 * page, try again) is the caller's, passed in; an action nobody can perform is left off the card.
 */
import type { Guide } from "../shell/GuideCard";

export interface KeyVendor {
  label: string;
  company: string;
  keyPage: string;
}

export interface KeyError {
  message: string;
  code?: string;
  status?: number;
}

export interface KeyGuideActs {
  /** open a page in the person's browser */
  open?(url: string): void;
  /** back to the field, to paste and store again */
  retry?(): void;
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const AGAIN = "Check and store again";

/** a plain error card: the title and the words, nothing to press */
export function errorGuide(title: string, message: string, code?: string): Guide {
  return { tone: "error", title, body: message, ...(code ? { code } : {}) };
}

export function guideForKeyError(vendor: KeyVendor, err: KeyError, acts: KeyGuideActs = {}): Guide {
  const host = hostOf(vendor.keyPage);
  const open = acts.open ? { action: { label: `Open ${host}`, onPress: () => acts.open!(vendor.keyPage) } } : {};
  const retry = acts.retry ? { action: { label: "Try again", onPress: () => acts.retry!() } } : {};
  const base = { tone: "error" as const, code: err.code, body: err.message };
  switch (err.code) {
    case "key-shape":
      return { ...base, art: "key-off", title: `That isn't a ${vendor.company} key`, steps: [`Copy the key on ${host} with its copy button`, "Paste it here whole, on one line", AGAIN], ...open };
    case "key-refused":
      return { ...base, art: "key-off", title: `${vendor.company} doesn't know that key`, steps: [`Press the copy button beside the key on ${host}`, "Paste it here whole", AGAIN], ...open };
    case "key-no-api":
      return { ...base, art: "switch", title: `The ${vendor.label} API is off for that key's project`, steps: [`Make the key on ${host}, which turns the API on`, `Or turn the ${vendor.label} API on for the key's project`, AGAIN], ...open };
    case "key-restricted":
      return { ...base, art: "lock", title: "That key is restricted", steps: [`Open the key's settings on ${host}`, `Remove its restrictions, or allow the ${vendor.label} API and this computer`, AGAIN], ...open };
    case "key-no-billing":
      return { ...base, art: "coin", title: `${vendor.company} can't charge that key's account`, steps: [`Open billing on ${vendor.company}'s site`, "Add a way to pay, or raise the quota", AGAIN], ...open };
    case "vendor-answer":
      return { ...base, title: `${vendor.company} didn't give a plain answer`, steps: ["Wait a minute", "Paste the key again", AGAIN], ...retry };
    case "vendor-unreachable":
      return { ...base, art: "plug", title: `Can't reach ${vendor.company}`, steps: ["Check this computer is online", "Paste the key again", AGAIN], ...retry };
    default:
      return errorGuide("The key wasn't stored", err.message, err.code);
  }
}
