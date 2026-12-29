/**
 * The starter pictures (2026-12-28, Josh: "offer them some images"): eight small things, drawn here in the people's
 * colours and nothing downloaded. One that is chosen is drawn to a PNG on this device and sent as any photo is.
 */

import type { ReactNode } from "react";

const people = (n: number) => `var(--color-people-${n})`;
const INK = "var(--color-people-ink)";
const SHINE = "var(--color-people-shine)";
const SHADE = "var(--color-people-shade)";

export interface Portrait {
  id: string;
  name: string;
  ground: string;
  art: ReactNode;
}

export const PORTRAITS: Portrait[] = [
  { id: "boat", name: "Paper boat", ground: people(0), art: (
    <>
      <path d="M0 64q8-5 16 0t16 0 16 0 16 0 16 0 16 0v32H0Z" fill={SHADE} opacity="0.28" />
      <path d="M46 20v32H26Z" fill={SHINE} />
      <path d="M50 28v24h18Z" fill={SHINE} opacity="0.72" />
      <path d="M20 56h56L65 72H31Z" fill={SHINE} />
      <path d="M48 56h28L65 72H48Z" fill={SHADE} opacity="0.14" />
    </>
  ) },
  { id: "cat", name: "Cat", ground: people(3), art: (
    <>
      <path d="M24 50V24l15 11h18l15-11v26a24 24 0 0 1-48 0Z" fill={INK} />
      <path d="M22 96c0-14 11-22 26-22s26 8 26 22Z" fill={INK} />
      <ellipse cx="39" cy="50" rx="4" ry="5" fill={people(3)} />
      <ellipse cx="57" cy="50" rx="4" ry="5" fill={people(3)} />
      <path d="M45 59h6l-3 3.6Z" fill={people(4)} />
    </>
  ) },
  { id: "hills", name: "Hills at sunrise", ground: people(4), art: (
    <>
      <circle cx="58" cy="42" r="16" fill={people(3)} />
      <path d="M0 62 28 40l34 32 14-10 20 14v20H0Z" fill={people(0)} />
      <path d="M0 76c18-12 34-10 50-2s32 8 46-2v24H0Z" fill={INK} />
    </>
  ) },
  { id: "kite", name: "Kite", ground: people(2), art: (
    <>
      <path d="M54 14v28H34Z" fill={people(3)} />
      <path d="M54 14v28h20Z" fill={SHINE} />
      <path d="M34 42h20v24Z" fill={SHINE} />
      <path d="M54 42h20L54 66Z" fill={people(5)} />
      <path d="M54 66c-2 10-14 6-16 14s-10 8-14 6" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <path d="m42 70 7 5-8 3ZM30 80l7 5-8 3Z" fill={INK} />
    </>
  ) },
  { id: "cup", name: "Warm cup", ground: people(1), art: (
    <>
      <path d="M63 47h6a9 9 0 0 1 0 18h-7" fill="none" stroke={SHINE} strokeWidth="5" />
      <path d="M26 42h40v18a16 16 0 0 1-16 16h-8a16 16 0 0 1-16-16Z" fill={SHINE} />
      <path d="M52 42h14v18a16 16 0 0 1-16 16h-2c4-4 4-20 4-34Z" fill={SHADE} opacity="0.14" />
      <path d="M22 81h48" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <path d="M39 34c-4-5 4-7 0-13M52 34c-4-5 4-7 0-13" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </>
  ) },
  { id: "plant", name: "House plant", ground: people(5), art: (
    <>
      <path d="M48 62C46 44 36 34 22 32c0 16 10 28 26 30Z" fill={people(2)} />
      <path d="M48 62c0-20 8-32 24-36 2 18-8 32-24 36Z" fill={people(2)} />
      <path d="M48 62C42 46 42 30 49 16c8 14 7 30-1 46Z" fill={people(3)} />
      <path d="M33 60h30l-4 22H37Z" fill={SHINE} />
      <path d="M31 56h34v8H31Z" fill={SHINE} />
      <path d="M31 64h34l-.4 2.4H31.4Z" fill={SHADE} opacity="0.2" />
    </>
  ) },
  { id: "top", name: "Spinning top", ground: INK, art: (
    <g transform="rotate(12 48 48)">
      <path d="M45 16h6v16h-6Z" fill={SHINE} />
      <path d="M20 42a28 11 0 0 1 56 0Z" fill={people(3)} />
      <path d="M20 42h56c-2 8-7 14-12 19H32c-5-5-10-11-12-19Z" fill={people(5)} />
      <path d="M32 61h32c-6 6-12 10-16 19-4-9-10-13-16-19Z" fill={people(0)} />
    </g>
  ) },
  { id: "bird", name: "Bird", ground: SHINE, art: (
    <>
      <path d="M70 34l14 5-13 6Z" fill={people(1)} />
      <path d="M12 66l22-14c2-18 12-28 25-28 9 0 15 7 15 16 0 20-12 34-30 34-10 0-18-4-22-8Z" fill={people(0)} />
      <path d="M32 58c4-10 14-14 26-12-2 12-12 20-24 18Z" fill={INK} opacity="0.55" />
      <circle cx="61" cy="36" r="2.8" fill={INK} />
      <path d="M42 74v10M50 73v11" stroke={people(1)} strokeWidth="3" strokeLinecap="round" />
    </>
  ) },
];

export function PortraitArt({ p, size }: { p: Portrait; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden data-portrait-art={p.id}>
      <rect width="96" height="96" fill={p.ground} />
      {p.art}
    </svg>
  );
}

/** a drawn portrait as a PNG: its colours read from the page, painted at 512 px */
export async function portraitPng(svg: SVGSVGElement): Promise<Blob> {
  const look = getComputedStyle(svg);
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", "512");
  copy.setAttribute("height", "512");
  const text = new XMLSerializer().serializeToString(copy).replace(/var\((--[\w-]+)\)/g, (_, name: string) => look.getPropertyValue(name).trim());
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  c.getContext("2d")!.drawImage(img, 0, 0, 512, 512);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("That picture couldn't be drawn. Choose another."))), "image/png"));
}
