/**
 * What a drawing goes out as, in the editor's right side panel: files (SVG, a picture, a laser's), a card on the grid, a
 * conversation, a draft email. Every one starts from a press here, and none leaves Foundation by itself.
 */
import { useState } from "react";
import type { VectorNode } from "@foundation/protocol";
import { openShare } from "../chat/Share";
import { uploadFile } from "../lib/api";
import { addMedia, getState } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { outline } from "./engine/run";
import { laserDxf, laserOf, laserSheet, laserSvg, type LaserFile } from "./laser";
import { allLetters } from "./letters";
import { draftMail } from "./mail";
import type { Editor } from "./PluginPanel";
import type { StandHandle } from "./stand/StandView";
import { artCanvas, download, fileName, missingWords, svgOf } from "./svgOut";

type As = "png" | "svg";
const pngOf = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("the picture didn't come out"))), "image/png"));

export function Outputs({ ed, stand }: { ed: Editor; stand: StandHandle | null }) {
  const [words, setWords] = useState<"words" | "outlines">("words");
  const [most, setMost] = useState(2048);
  const [wide, setWide] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [laser, setLaser] = useState<LaserFile | null>(null);
  const { art, card } = ed;
  const nodes = ed.nodes as VectorNode[];
  const name = card.name;
  const mm = wide ?? (art.mm ? art.w : 100);

  const go = (what: string, job: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(what);
    try {
      await job();
    } catch (e) {
      toast(`That didn't work: ${(e as Error).message}`, "bad");
    } finally {
      setBusy(null);
    }
  };
  const svgFile = async (): Promise<File> => {
    let from = nodes;
    if (words === "outlines") {
      const got = await allLetters(nodes);
      from = got.nodes;
      if (got.missing) toast(`${got.missing} letter${got.missing === 1 ? "" : "s"} the drawing engine has no outline for ${got.missing === 1 ? "is" : "are"} left out`, "warn");
      else if (got.otherFonts) toast("Words in another font are outlined in Hanken Grotesk: the engine has no other", "warn");
    }
    const { svg, missing } = await svgOf(from, art);
    if (missing) toast(missingWords(missing), "warn");
    return new File([svg], fileName(name, "svg"), { type: "image/svg+xml" });
  };
  const pngFile = async (): Promise<File> => {
    const blob = stand ? await stand.picture(most) : await pngOf(await artCanvas(nodes, art, most));
    if (!blob) throw new Error("there is nothing to take a picture of yet");
    return new File([blob], fileName(name, "png"), { type: "image/png" });
  };
  const fileAs = (as: As) => (as === "png" ? pngFile() : svgFile());
  const forLaser = async (): Promise<LaserFile> => {
    const got = await allLetters(nodes);
    const f = await laserOf(got.nodes, art, outline, mm);
    if (got.missing) f.notes.push(`${got.missing} letters have no outline and are left out`);
    if (got.otherFonts) f.notes.push("Words in another font are outlined in Hanken Grotesk");
    if (!f.jobs.length) throw new Error("there is nothing in it to cut, score or engrave");
    setLaser(f);
    return f;
  };
  const saveLaser = (as: "svg" | "dxf") => async () => {
    const f = await forLaser();
    if (as === "svg") download(new Blob([laserSvg(name, f)], { type: "image/svg+xml" }), fileName(`${name} laser`, "svg"));
    else download(new Blob([laserDxf(f)], { type: "image/vnd.dxf" }), fileName(`${name} laser`, "dxf"));
  };

  const press = (label: string, job: () => Promise<void>, more: { tip?: string; off?: boolean } = {}) => (
    <button type="button" className="f-pill" data-tip={more.tip} disabled={busy !== null || more.off} onClick={go(label, job)}>{busy === label ? "Working…" : label}</button>
  );
  return (
    <div className="vector-outputs" data-vector-outputs>
      <section>
        <h2>{stand ? "A picture of it as it stands" : "A picture"}</h2>
        <div className="vector-seg" role="radiogroup" aria-label="How large">
          {[1024, 2048, 4096].map((n) => <button key={n} type="button" role="radio" aria-checked={most === n} onClick={() => setMost(n)}>{n} px</button>)}
        </div>
        <div className="vector-acts">
          {press("Save as PNG", async () => { const f = await pngFile(); download(f, f.name); })}
          {!ed.viewer && press("Put it on the grid", async () => {
            const f = await pngFile();
            const size = await createImageBitmap(f);
            const sec = getState().panels[card.id]?.sectionId ?? card.sectionId;
            const up = await uploadFile(f, activeBoard()?.boardId ?? "company");
            const k = Math.min(1, 560 / size.width, 460 / size.height);
            addMedia(sec, up.url, "image", name, Math.round(size.width * k), Math.round(size.height * k), { focus: false });
            toast(`A picture of ${name} is beside it on the grid`, "ok");
          }, { tip: "A picture card beside this drawing" })}
          {stand && press("Save the 3D model", async () => {
            const b = await stand.glb();
            if (b) download(new Blob([b], { type: "model/gltf-binary" }), fileName(name, "glb"));
          }, { tip: "A GLB file: drop it on the grid to have it as a model" })}
        </div>
      </section>
      <section>
        <h2>The drawing</h2>
        <div className="vector-seg" role="radiogroup" aria-label="The words in it">
          <button type="button" role="radio" aria-checked={words === "words"} onClick={() => setWords("words")}>Words stay words</button>
          <button type="button" role="radio" aria-checked={words === "outlines"} onClick={() => setWords("outlines")}>As outlines</button>
        </div>
        <div className="vector-acts">
          {press("Save as SVG", async () => { const f = await svgFile(); download(f, f.name); })}
        </div>
      </section>
      <section>
        <h2>For a laser cutter</h2>
        <p className="vector-hint">Lines are scored and fills engraved. Say what is cut in a shape's <b>On a laser</b>.</p>
        <label className="vector-dial is-line">
          <span className="vector-dial-name">How wide it is</span>
          <span className="vector-dial-num"><input aria-label="Width in millimetres" inputMode="decimal" key={mm} defaultValue={String(Math.round(mm * 100) / 100)} onBlur={(e) => { const n = Number(e.target.value); if (n > 0 && n < 5000) (setWide(n), setLaser(null)); }} /><span>mm</span></span>
        </label>
        <div className="vector-acts">
          {press("Laser SVG", saveLaser("svg"), { tip: "A colour for each job, at its real size" })}
          {press("Laser DXF", saveLaser("dxf"), { tip: "A layer for each job" })}
          {press("What it will do", async () => void (await forLaser()))}
        </div>
        {laser && <pre className="vector-sheet-said">{laserSheet(name, laser)}</pre>}
      </section>
      <section>
        <h2>Send it</h2>
        <div className="vector-acts">
          {press("Picture to chat…", async () => openShare({ kind: "file", file: await pngFile() }))}
          {press("SVG to chat…", async () => openShare({ kind: "file", file: await svgFile() }))}
          {press("Email…", async () => {
            const files = [await fileAs("png"), await fileAs("svg")];
            download(await draftMail(name, files), fileName(name, "eml"));
            toast("A draft with the picture and the SVG is in your downloads: open it, address it and send it from your mail");
          }, { tip: "A draft for your own mail program, with the picture and the SVG" })}
        </div>
      </section>
    </div>
  );
}
