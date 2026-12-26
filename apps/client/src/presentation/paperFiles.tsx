import { useEffect, useMemo, useReducer, useState } from "react";
import type * as Y from "yjs";
import type { MediaDoc, ObjectDoc, PanelDoc } from "@foundation/protocol";
import { api, fetchFile, SERVER } from "../lib/api";
import { placePicture } from "../lib/mediaStack";
import { OWN_IMAGE, renderMarkdown } from "../utils/markdown";
import { noteImages, paperAssets, paperRequests, unavailable, type FileList } from "./paperAssets";
import "./paperMedia.css";

function GridImage({ card, url, failed }: { card: MediaDoc; url: string; failed: () => void }) {
  const [natural, measured] = useState<{ w: number; h: number } | null>(null);
  const attrs = { src: url, alt: card.name, draggable: false, onError: failed, className: `${card.fit === "contain" ? "" : "is-cover"}${card.invert ? " is-inverted" : ""}` };
  if (!card.crop) return <img {...attrs} />;
  const { clip, image } = placePicture(card, natural, card.crop, card.fit);
  return <div className="paper-crop" style={clip}>
    <img {...attrs} style={image} onLoad={({ currentTarget: img }) => measured({ w: img.naturalWidth, h: img.naturalHeight })} />
  </div>;
}

export function usePaper(boardId: string | undefined, doc: Y.Doc, objects: ObjectDoc[]) {
  const { cards, notes } = paperRequests(doc, objects, SERVER);
  const notePaths = [...notes].sort().join("\n");
  const [listed, setListed] = useState<{ board: string; paths: Set<string> }>();
  const [, changed] = useReducer((n: number) => n + 1, 0);
  const files = useMemo(() => paperAssets(fetchFile, changed), [boardId]);
  useEffect(() => () => files.sync(new Set()), [files]);

  useEffect(() => {
    if (!boardId || !notePaths) return;
    const abort = new AbortController();
    const fresh = { cache: "no-store", redirect: "error", signal: abort.signal } as const;
    void api<FileList>("/api/files?board=" + encodeURIComponent(boardId), fresh).then((list) => {
      if (!abort.signal.aborted) setListed({ board: boardId, paths: noteImages(boardId, notes, list) });
    }).catch(() => { /* keep the alternate text */ });
    return () => abort.abort();
  }, [boardId, notePaths]);

  const notePath = (path: string) => notes.has(path) && listed?.board === boardId && listed?.paths.has(path);
  const paths = new Set([...cards.values()].map((o) => o.src));
  for (const path of notes) if (notePath(path)) paths.add(path);
  // Sync incrementally. Another card being added or edited needn't abandon
  // pending downloads, even if a large video is still coming in.
  useEffect(() => {
    if (boardId) files.sync(paths);
  });

  function note(text: string) {
    const html = renderMarkdown(text);
    if (!html.includes("<img") && !html.includes("<a ") && !html.includes("md-img-remote")) return html;
    // Inert template contents never load files. Only approved local images
    // and raster data already embedded in the note can leave the template.
    const template = document.createElement("template");
    template.innerHTML = html;
    for (const img of template.content.querySelectorAll("img")) {
      const path = img.getAttribute("src") ?? "";
      const url = path.startsWith("data:") && OWN_IMAGE.test(path) ? path : notePath(path) && files.source(path, "image");
      if (url) {
        img.loading = "eager";
        img.src = url;
      } else img.replaceWith(img.alt || "Image");
    }
    for (const link of template.content.querySelectorAll("a")) link.replaceWith(...link.childNodes);
    for (const item of template.content.querySelectorAll(".md-img-remote")) item.replaceWith(item.getAttribute("data-alt") || "Image");
    return template.innerHTML;
  }
  function source(o: MediaDoc) {
    const card = cards.get(o.id);
    if (card && card.media === o.media) return files.source(card.src, card.media);
  }
  function media(o: MediaDoc) {
    const card = cards.get(o.id) ?? o;
    const url = source(card);
    const failed = () => { if (url) files.failed(card.src, url); };
    return <div className="rp-card is-media paper-media" data-rp-card={o.name}>
      {!url ? <span className="rp-card-name">{o.name} · {cards.has(o.id) ? "Waiting for file" : unavailable(o)}</span> :
        card.media === "video" ?
          <video key={url} src={url} aria-label={card.name} autoPlay muted loop playsInline disablePictureInPicture onError={failed} /> :
          <GridImage key={url} card={card} url={url} failed={failed} />}
    </div>;
  }
  function file(o: PanelDoc) {
    const card = cards.get(o.id);
    return card ? media(card) : null;
  }
  const available = [...cards.values()].filter(source);
  return { note, media, file, source, available, failed: files.failed };
}
