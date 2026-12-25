/** a figure nobody has filled in: a head and shoulders, for when there's no character to trace, or it is still on its way */
export function PlainFigure({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 150" aria-hidden>
      <circle cx="24" cy="44" r="6" />
      <circle cx="76" cy="44" r="6" />
      <rect x="24" y="14" width="52" height="53" rx="25" />
      <path d="M2 150V104C2 76 22 64 50 64S98 76 98 104V150Z" />
    </svg>
  );
}
