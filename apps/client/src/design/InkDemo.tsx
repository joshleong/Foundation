/** Cards as they are drawn at each size (ink/surface.ts): the same table at five sizes, one of each kind at three, and one row to zoom by hand. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TextSpecimen } from "../components/TextView";
import { inkFit, inkSurface } from "../ink/surface";
import { sampleChart } from "./ChartDemo";
import "./ink-demo.css";

const SIZES = [0.6, 0.45, 0.33, 0.22, 0.13];

/** its cards are drawn from their marks while they are small, as they are on a grid */
function Drawn({ scale, width, height, children }: { scale: number; width: number; height: number; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const all = (what: string) => [...root.current!.querySelectorAll<HTMLElement>(what)];
    const offs = [...all(".sheet, .note-rendered").map((el) => inkSurface(el)), ...all("[data-chart-demo] > *, .panel-inner, .text-inner").map((el) => inkSurface(el, true))];
    return () => offs.forEach((off) => off());
  }, []);
  useEffect(() => inkFit(root.current!), [scale]);
  return (
    <div className="small-view" style={{ ["--small-w" as string]: width, ["--small-h" as string]: height, ["--small-s" as string]: scale }}>
      <div ref={root} className="small-cards">
        {children}
      </div>
    </div>
  );
}

/** a chart, a panel and a text card: their shapes are the page's at every size, their words are drawn by size */
const kinds = () => (
  <>
    {sampleChart()}
    <div className="small-stack">
      <div className="small-card frame-card panel-card kind-connector">
        <div className="frame-body panel-body">
          <div className="panel-inner">
            <p>Live · 3 stations · checked 12 s ago</p>
            <p>Open alerts: 2</p>
          </div>
        </div>
      </div>
      <TextSpecimen text={"First article\nis on the bench"} px={34} voice="display" />
    </div>
  </>
);

export function InkDemo({ table, note }: { table: ReactNode; note: ReactNode }) {
  const [size, setSize] = useState(45);
  return (
    <div className="adapt-row small-demo" data-ink-demo>
      <div className="oncall-cell" data-ink-sizes>
        <div className="small-row">
          {SIZES.map((s) => (
            <Drawn key={s} scale={s} width={340} height={190}>{table}</Drawn>
          ))}
        </div>
        <div className="effect-label">One table at 60, 45, 33, 22 and 13 % of its size. Letters thin into the shape of each word, the words of a cell close into one stroke, and the stroke thins. Every mark stays on the middle of its cell and at its left edge.</div>
      </div>
      <div className="oncall-cell" data-ink-kinds>
        <div className="small-row">
          {[0.6, 0.36, 0.2].map((s) => (
            <Drawn key={s} scale={s} width={700} height={290}>{kinds()}</Drawn>
          ))}
        </div>
        <div className="effect-label">A chart, a panel and a text card at 60, 36 and 20 %. Bars, icons and pictures are drawn as ever; the words go the same way a table's do, and large words stay words.</div>
      </div>
      <div className="oncall-cell" data-ink-zoom>
        <div className="small-zoom">
          <Drawn scale={size / 100} width={684} height={190}>
            {table}
            <div className="small-card frame-card note-card">{note}</div>
          </Drawn>
        </div>
        <input type="range" min={8} max={100} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Zoom" aria-valuetext={`${size} %`} />
        <div className="effect-label">Slide to zoom. Nothing switches: only the size changes.</div>
      </div>
    </div>
  );
}
