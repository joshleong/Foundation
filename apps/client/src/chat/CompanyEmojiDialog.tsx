/**
 * The company's own emoji: add one (a picture dropped, pasted or picked, and a name), and all there are, with who added
 * each. Removing asks in place, is its adder's or an admin's, and can be taken back: the server says the rules
 * (apps/server/src/chatemoji.ts), and this only leaves out what it would refuse.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { COMPANY_EMOJI_BYTES, companyEmojiName, type CompanyEmoji } from "@foundation/protocol";
import { getUi } from "../state/ui";
import { addCompanyEmoji, emojiPicture, loadCompanyEmoji, setCompanyEmojiAway, useCompanyEmoji, type EmojiPicture } from "./companyEmoji";
import { EmojiMark } from "./EmojiMark";
import { loadEmojiSet } from "./emojiUse";
import { Modal } from "./Dialogs";
import { requestId } from "./logic";
import { getChat } from "./model";

export function CompanyEmojiDialog({ onClose }: { onClose(): void }) {
  const known = useCompanyEmoji();
  useEffect(() => void loadCompanyEmoji().catch(() => {}), []);
  const role = getUi().role;
  return (
    <CompanyEmojiView
      list={[...known.values()]}
      canAdd={role !== "viewer"}
      canRemove={(e) => role === "admin" || (role !== "viewer" && e.by.id === getChat().me?.id)}
      onAdd={async (name, p, id) => {
        // a character's own name isn't given to a picture: `:tada:` is 🎉 wherever it is typed
        const taken = (await loadEmojiSet().catch(() => null))?.byName(name);
        if (taken) throw new Error(`:${name}: is ${taken.char} already`);
        await addCompanyEmoji(name, p, id);
      }}
      onAway={setCompanyEmojiAway}
      onClose={onClose}
    />
  );
}

export interface CompanyEmojiViewProps {
  list: CompanyEmoji[];
  canAdd: boolean;
  canRemove(e: CompanyEmoji): boolean;
  onAdd(name: string, p: EmojiPicture, requestId: string): Promise<void>;
  onAway(e: CompanyEmoji, away: boolean): Promise<void>;
  onClose(): void;
  /** the design page: in the page, not over it, its pictures from there */
  inline?: boolean;
  srcOf?(e: CompanyEmoji): string;
}

export function CompanyEmojiView({ list, canAdd, canRemove, onAdd, onAway, onClose, inline, srcOf }: CompanyEmojiViewProps) {
  const [asking, setAsking] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const here = useMemo(() => list.filter((e) => e.archivedAt === null).sort((a, b) => a.name.localeCompare(b.name)), [list]);
  const gone = list.filter((e) => e.archivedAt !== null && canRemove(e));
  const away = async (e: CompanyEmoji, on: boolean) => {
    setWhy("");
    setAsking(null);
    await onAway(e, on).catch((x: Error) => setWhy(x.message));
  };
  const row = (e: CompanyEmoji) => (
    <li key={e.id} data-company-emoji={e.name}>
      <span className="chat-ours-mark" aria-hidden>
        {srcOf ? <img className="chat-own-emoji" src={srcOf(e)} alt="" /> : <EmojiMark emoji={`:${e.name}:`} />}
      </span>
      {asking === e.id ? (
        <span className="chat-ours-ask" role="alertdialog" aria-label={`Remove :${e.name}:`}>
          <span>Remove it? What was written with it still shows it.</span>
          <button type="button" className="chat-confirm-yes" onClick={() => void away(e, true)}>
            Remove
          </button>
          <button type="button" className="chat-confirm-no" onClick={() => setAsking(null)} autoFocus>
            Keep
          </button>
        </span>
      ) : (
        <>
          <span className="chat-ours-name">
            <b>:{e.name}:</b>
            <span>{e.archivedAt === null ? `Added by ${e.by.name}` : "Removed"}</span>
          </span>
          {canRemove(e) &&
            (e.archivedAt === null ? (
              <button type="button" className="f-pill" onClick={() => setAsking(e.id)} aria-label={`Remove :${e.name}:`}>
                Remove…
              </button>
            ) : (
              <button type="button" className="f-pill" onClick={() => void away(e, false)} aria-label={`Bring back :${e.name}:`}>
                Bring back
              </button>
            ))}
        </>
      )}
    </li>
  );
  return (
    <Modal onClose={onClose} label="Company emoji" inline={inline} className="chat-ours">
      <h3 className="chat-modal-title">Company emoji</h3>
      <p className="chat-modal-lede">Pictures everyone here can use by name, in messages and as reactions.</p>
      {canAdd && <AddOne onAdd={onAdd} still={inline} />}
      {why && (
        <p className="chat-modal-why" role="alert">
          {why}
        </p>
      )}
      {here.length > 0 && <ul className="chat-ours-list">{here.map(row)}</ul>}
      {gone.length > 0 && (
        <details className="chat-ours-gone">
          <summary>Removed ({gone.length})</summary>
          <ul className="chat-ours-list">{gone.map(row)}</ul>
        </details>
      )}
      <div className="chat-modal-foot">
        <button type="button" className="f-pill" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

function AddOne({ onAdd, still }: { onAdd: CompanyEmojiViewProps["onAdd"]; still?: boolean }) {
  const [pic, setPic] = useState<EmojiPicture | null>(null);
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** one per emoji: pressing Add again after a lost answer adds it once */
  const request = useRef(requestId());
  useEffect(() => () => void (pic && URL.revokeObjectURL(pic.preview)), [pic]);
  const take = async (f: File | undefined) => {
    if (!f) return;
    setWhy("");
    try {
      setPic(await emojiPicture(f, COMPANY_EMOJI_BYTES));
      request.current = requestId();
      setName((n) => n || companyEmojiName(f.name.replace(/\.[^.]+$/, "")));
      field.current?.focus();
    } catch (e) {
      setWhy((e as Error).message);
    }
  };
  const slug = companyEmojiName(name);
  const add = async () => {
    if (!pic || !slug || busy) return;
    setBusy(true);
    setWhy("");
    try {
      await onAdd(slug, pic, request.current);
      setPic(null);
      setName("");
    } catch (e) {
      setWhy((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="chat-ours-add"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void take(e.dataTransfer.files[0]);
      }}
      onPaste={(e) => {
        if (!e.clipboardData.files.length) return;
        e.preventDefault();
        void take(e.clipboardData.files[0]);
      }}
    >
      <button type="button" className="chat-ours-pic" onClick={() => file.current?.click()} aria-label={pic ? "Choose another picture" : "Choose a picture"} data-tip={pic ? "Choose another picture" : undefined} autoFocus={!still}>
        {pic ? <img src={pic.preview} alt="" /> : <span aria-hidden>＋</span>}
      </button>
      <label className="chat-field">
        <span>{pic ? "Name" : "Choose, drop or paste a picture, then name it"}</span>
        <span className="chat-field-input">
          <input ref={field} value={name} maxLength={40} placeholder="ship_it" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} aria-invalid={why ? true : undefined} data-emoji-name />
        </span>
      </label>
      <button type="button" className="f-pill is-accent" disabled={!pic || !slug || busy} onClick={() => void add()} data-emoji-add>
        {busy ? "Adding…" : "Add"}
      </button>
      <p className="chat-ours-said">{slug ? `Typed as :${slug}:` : `PNG, GIF or WebP. It is cut square; one that moves is at most ${COMPANY_EMOJI_BYTES / 1024} KB.`}</p>
      {why && (
        <p className="chat-modal-why" role="alert">
          {why}
        </p>
      )}
      <input ref={file} type="file" accept="image/png,image/gif,image/webp,image/jpeg" hidden onChange={(e) => (void take(e.target.files?.[0]), (e.target.value = ""))} data-emoji-file />
    </div>
  );
}
