/**
 * What a card can be: its mark, its colour and the lines it starts with. The marks are drawn here as
 * monograms and the colours are our own (tokens.css, --vault-*): no vendor's logo or livery is copied.
 */
import type { ReactNode } from "react";
import type { Kind } from "./door.ts";

export interface Look {
  name: string;
  kind: Kind;
  tint: "clay" | "pine" | "plum" | "sky" | "moss" | "silver" | "graphite" | "sand" | "night";
  /** what a new card of it asks for; a secret line is hidden */
  lines: { label: string; secret?: boolean }[];
}

const KEY: Look["lines"] = [{ label: "API key", secret: true }, { label: "Account" }];
export const LOOKS: Record<string, Look> = {
  claude: { name: "Claude", kind: "key", tint: "clay", lines: KEY },
  chatgpt: { name: "ChatGPT", kind: "key", tint: "pine", lines: KEY },
  gemini: { name: "Gemini", kind: "key", tint: "sky", lines: KEY },
  jev: { name: "Jev", kind: "key", tint: "plum", lines: KEY },
  key: { name: "Another API key", kind: "key", tint: "sand", lines: KEY },
  supabase: {
    name: "Supabase",
    kind: "service",
    tint: "moss",
    lines: [{ label: "Project URL" }, { label: "Publishable key" }, { label: "Secret key", secret: true }, { label: "Database password", secret: true }],
  },
  computer: { name: "Computer", kind: "computer", tint: "graphite", lines: [{ label: "Password", secret: true }, { label: "User" }, { label: "Address" }] },
  phone: { name: "iPhone", kind: "phone", tint: "silver", lines: [{ label: "Passcode", secret: true }, { label: "Apple Account" }, { label: "Apple password", secret: true }] },
  service: { name: "Sign-in", kind: "service", tint: "sand", lines: [{ label: "Password", secret: true }, { label: "User" }, { label: "Website" }] },
  secret: { name: "Other secret", kind: "secret", tint: "night", lines: [{ label: "Secret", secret: true }] },
};
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** a card from a newer version, or a file someone wrote, may name a look this one hasn't got */
export const lookOf = (look: string, kind: Kind): Look => (has(LOOKS, look) ? LOOKS[look] : LOOKS[kind] ?? LOOKS.secret);

export const KIND_NAMES: Record<Kind, string> = { key: "AI keys", computer: "Computers", phone: "iPhones", service: "Services", secret: "Secrets" };

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const MARKS: Record<string, ReactNode> = {
  // the same monograms the agents wear in Foundation (apps/client/src/characters/providers.tsx)
  claude: <path d="M8 2.2v11.6M2.2 8h11.6M3.9 3.9l8.2 8.2M12.1 3.9l-8.2 8.2" />,
  chatgpt: <path d="M8 2.2l5 2.9v5.8l-5 2.900-5-2.900V5.100zM8 5.400l2.300 1.300v2.600L8 10.600 5.700 9.300V6.700z" />,
  gemini: <path d="M8 2c.4 3.4 2.600 5.600 6 6-3.400.4-5.600 2.600-6 6-.4-3.400-2.600-5.600-6-6 3.400-.4 5.600-2.600 6-6z" />,
  jev: <path d="M10.200 3v6.800a2.900 2.900 0 0 1-5.800 0M7.800 3h4.800" />,
  key: <path d="M9.200 6.800a3 3 0 1 0-1.600 1.600l.8.8h1.500v1.500h1.500v1.500h2V10.600zM5.400 5.600h.010" />,
  supabase: <path d="M8.800 2.400 3.400 9.200h4.400l-.6 4.400 5.400-6.800H8.200z" />,
  computer: <path d="M2.400 3.200h11.200v7.200H2.400zM5.600 13.200h4.800M8 10.400v2.800" />,
  phone: <path d="M5 2h6c.6 0 1 .4 1 1v10c0 .6-.4 1-1 1H5c-.6 0-1-.4-1-1V3c0-.6.4-1 1-1zM7 4h2" />,
  service: <path d="M8 2.200a5.800 5.800 0 1 0 0 11.600A5.800 5.800 0 0 0 8 2.200zM2.200 8h11.600M8 2.200c1.700 1.600 2.500 3.500 2.500 5.800S9.700 12.200 8 13.800C6.300 12.200 5.500 10.300 5.500 8S6.300 3.800 8 2.200z" />,
  secret: <path d="M4.600 7.200V5.400a3.400 3.400 0 0 1 6.800 0v1.800M3.400 7.200h9.200v6.200H3.400zM8 9.600v1.600" />,
};
export function Mark({ look, kind, size = 16 }: { look: string; kind: Kind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden {...S}>
      {has(MARKS, look) ? MARKS[look] : MARKS[kind]}
    </svg>
  );
}
