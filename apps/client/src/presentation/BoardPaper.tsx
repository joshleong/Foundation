/**
 * One grid on a display: its sections on the grid's own tracks, each filled by the read-only card faces a watched
 * build and a replay draw (panels/ReplayView.tsx: `drawing` lays them out, `OldCards` draws them). Nothing here can
 * edit a card, join a huddle or start a machine. What would read a file goes through paperFiles.tsx.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type * as Y from "yjs";
import { boardMaps, readTracks, type SectionDoc, type GridTracks } from "@foundation/protocol";
import { drawing, notesThen, OldCards } from "../panels/ReplayView";
import { SECTION_HEADER, sectionBaseRect } from "../state/store";
import { usePaper } from "./paperFiles";
import type { DisplayMode } from "./streamStatus";
import "./output.css";

type Size = { w: number; h: number };

/** a box of the grid, in its own pixels */
const box = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: x, top: y, width: w, height: h });
const scaled = (scale: number, size?: Size): CSSProperties => ({ width: size?.w, height: size?.h, transform: `scale(${scale})` });

function groupBy<T>(items: Iterable<T>, key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(item);
  }
  return groups;
}

export function BoardPaper({ doc, boardId, mode = "fit", onMode }: {
  doc: Y.Doc; boardId?: string; mode?: DisplayMode; onMode?: (mode: DisplayMode) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [area, resize] = useState<Size>({ w: 0, h: 0 });
  const [index, select] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      resize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  const maps = boardMaps(doc);
  const children = groupBy([...maps.sections.values()].filter((s) => !s.archived), (s) => s.parent ?? "");
  // A media reel must observe the same section boundaries as the grid.
  const visibleSections = new Set<string>();
  function visit(id: string, level: number) {
    if (level > 12) return;
    for (const section of children.get(id) ?? []) {
      visibleSections.add(section.id);
      if (section.grid) visit(section.id, level + 1);
    }
  }
  visit("", 0);
  const shown = [...maps.objects.values()].filter((o) => visibleSections.has(o.sectionId));
  // a note left on a card is not drawn here (OldCards), so its pictures are not read either
  const left = notesThen(doc, shown).byNote;
  const paper = usePaper(boardId, doc, shown.filter((o) => !left.has(o.id)));
  const count = paper.available.length;
  const slide = mode === "media" && count ? paper.available[((index % count) + count) % count] : undefined;
  const src = slide && paper.source(slide);
  useEffect(() => {
    if (!slide || count < 2 || slide.media === "video") return;
    const timer = window.setTimeout(() => select(i => i + 1), 9000);
    return () => window.clearTimeout(timer);
  }, [slide?.id, count, index]);
  useEffect(() => {
    if (!boardId) return;
    function choose(next: DisplayMode) {
      onMode?.(next);
      select(0);
      root.current?.scrollTo(0, 0);
    }
    function view(e: Event) {
      const mode = (e as CustomEvent<DisplayMode>).detail;
      if (mode === "fit" || mode === "width" || mode === "media") choose(mode);
    }
    function key(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      switch (e.key.toLowerCase()) {
        case "m": choose("media"); break;
        case "f": choose("fit"); break;
        case "w": case "escape": choose("width"); break;
        case "arrowleft": case "arrowup": case "pageup":
        case "arrowright": case "arrowdown": case "pagedown": {
          const step = /left|up/i.test(e.key) ? -1 : 1;
          if (mode === "media") select(i => i + step);
          else root.current?.scrollBy({ top: step * area.h * .9, behavior: "smooth" });
          break;
        }
        default: return;
      }
      e.preventDefault();
    }
    window.addEventListener("foundation-output-view", view);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("foundation-output-view", view);
      window.removeEventListener("keydown", key);
    };
  }, [mode, onMode, boardId, area.h]);

  function grid(tracks: GridTracks, sections: SectionDoc[], room: Size, level = 0): React.ReactNode {
    if (!room.w || !room.h || !tracks?.cols?.length || !tracks?.rows?.length || level > 12) return null;
    const visible = sections.map((s) => ({ s, ...sectionBaseRect(tracks, s) }))
      .filter(({ x, y, w, h }) => Number.isFinite(x + y + w + h) && w > 0 && h > SECTION_HEADER);
    if (!visible.length) return null;
    const left = Math.min(...visible.map((r) => r.x)), top = Math.min(...visible.map((r) => r.y));
    const w = Math.max(...visible.map((r) => r.x + r.w)) - left;
    const h = Math.max(...visible.map((r) => r.y + r.h)) - top;
    const wide = level === 0 && mode !== "fit";
    const fit = wide ? room.w / w : Math.min(room.w / (w + 40), room.h / (h + 40));
    // An unscaled wrapper bounds native scrolling to the pixels actually drawn.
    return (
      <div className="output-extent" style={box((room.w - w * fit) / 2, Math.max(0, (room.h - h * fit) / 2), w * fit, h * fit)}>
      <div inert className="output-grid" style={scaled(fit, { w, h })}>
        {visible.map(({ s, x, y, w, h }) => {
          const sub = children.get(s.id);
          const layout = drawing(doc, s.id, { w, h });
          const extent = layout.flow?.extent ?? { w: 1, h: 1 };
          const body = { w: w - 2, h: h - SECTION_HEADER - 2 };
          // A projector can use spare space to enlarge the section's cards together.
          const scale = Math.min(Math.max(1, 1 / fit), body.w / Math.max(extent.w, 1), body.h / Math.max(extent.h, 1));
          return (
            <div className="output-section" key={s.id} style={box(x - left, y - top, w, h)}>
              <div className="output-title">{s.name}</div>
              <div className="output-body">
                {sub && s.grid ? grid(s.grid, sub, body, level + 1) :
                  <div className="output-grid" style={scaled(scale)}>
                    <OldCards doc={doc} sectionId={s.id} availW={layout.flow?.availW ?? body.w} layout={layout} paper={paper} />
                  </div>}
              </div>
            </div>
          );
        })}
      </div>
      </div>
    );
  }
  const top = children.get("");
  return (
    <div className="output-paper" data-view={mode} ref={root}>
      {slide && src ? (
        slide.media === "video"
          ? <video key={slide.id} className="output-slide" src={src} muted playsInline autoPlay loop={count === 1}
              onEnded={() => select(i => i + 1)} onError={() => paper.failed(slide.src, src)} />
          : <img key={slide.id} className="output-slide" src={src} alt={slide.name} draggable={false} onError={() => paper.failed(slide.src, src)} />
      ) : mode === "media" ? <span role="status">No media ready</span>
        : top ? grid(readTracks(doc), top, area) : <span>This grid has no sections.</span>}
    </div>
  );
}
