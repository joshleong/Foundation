/**
 * A chat file and the grids: *Put on a grid…* for any file, by a press (a drag is the other way), and under the message
 * the grids it is on now, each a way there. Only on Foundation's own server, and never offered to a viewer; the server
 * refuses what this leaves out (tools.ts place_file).
 */

import type { ChatFile } from "@foundation/protocol";
import { openPlace } from "../lib/openPlace";
import { getUi } from "../state/ui";
import { PlaceOnGrid } from "./CadAttachment";
import { Modal } from "./Dialogs";
import { filePlacesHere, useFilePlaces } from "./filePlaces";

export const canPut = (src: string) => filePlacesHere && src.startsWith("/files/") && getUi().role !== "viewer";

export function PutOnGrid({ file, onClose }: { file: Pick<ChatFile, "id" | "name"> | null; onClose(): void }) {
  if (!file) return null;
  return (
    <Modal onClose={onClose} label={`Put ${file.name} on a grid`}>
      <PlaceOnGrid key={file.id} fileId={file.id} name={file.name} onClose={onClose} plain />
    </Modal>
  );
}

/** "On Shop floor": the grids this person can see that show the file */
export function WentTo({ file, src, named }: { file: Pick<ChatFile, "id" | "name">; src: string; /** say which file, where a message has several */ named: boolean }) {
  const places = useFilePlaces(src.startsWith("/files/") ? file.id : null);
  if (!places.length) return null;
  return (
    <p className="chat-went" data-went={file.name}>
      {named ? `${file.name} is on ` : "On "}
      {places.map((p, i) => (
        <span key={p.board}>
          {i > 0 && ", "}
          <button type="button" className="chat-went-to" onClick={() => openPlace({ board: p.board, object: p.card })}>
            {p.name}
          </button>
        </span>
      ))}
    </p>
  );
}

export const IconToGrid = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M7 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V9M2.5 9H7V13.5M10 6V2.5M10 6h3.5M10 6l3.5-3.5" />
  </svg>
);
