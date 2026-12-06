/**
 * New avatar (2026-12-05, Josh: "the ability to make new avatars through that process. Run that process in the
 * grid to create new avatars"). One press opens it; a person names the character, picks a mesh avatar or 3D and
 * its set, and Start makes its card in that set's Characters section on the Character studio, already wired into
 * Foundation's avatars (lib/characterStudio.ts startAvatar). Nothing is spent here: each stage on the card is its
 * own priced press. On the uploader (panels/UploaderView.tsx) and in the add-agent flow's avatar step.
 */

import { useState } from "react";
import type { CharacterForm } from "@foundation/protocol";
import { startAvatar } from "../lib/characterStudio";
import "./new-avatar.css";

export const AVATAR_SETS = ["Anime", "Animals", "Abstract"] as const;

export interface NewAvatarProps {
  /** the sets to put it in (each a Characters section on the studio) */
  sets?: readonly string[];
  disabled?: boolean;
  /** what the door says */
  label?: string;
  /** the design page draws it open and presses nothing */
  open?: boolean;
  onStart?(n: { name: string; form: CharacterForm; set: string }): Promise<unknown>;
}

export function NewAvatar({ sets = AVATAR_SETS, disabled, label = "＋ New avatar", open: shown = false, onStart = startAvatar }: NewAvatarProps) {
  const [open, setOpen] = useState(shown);
  const [name, setName] = useState("");
  const [form, setForm] = useState<CharacterForm>("mesh");
  const [set, setSet] = useState(sets[0] ?? "Abstract");
  const [sending, setSending] = useState(false);
  if (!open)
    return (
      <button type="button" className="f-pill new-avatar-door" disabled={disabled} onClick={() => setOpen(true)} data-new-avatar data-tip="Name a character and start it on the Character studio. Nothing is spent until you press a stage on its card.">
        {label}
      </button>
    );
  const quiet = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") setOpen(false);
  };
  return (
    <form
      className="new-avatar"
      data-new-avatar-form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim() || sending) return;
        setSending(true);
        const made = await onStart({ name: name.trim(), form, set });
        setSending(false);
        if (made) {
          setOpen(false);
          setName("");
        }
      }}
    >
      <input className="new-avatar-field" autoFocus placeholder="Its name" aria-label="The new avatar's name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={quiet} onKeyUp={(e) => e.stopPropagation()} />
      <div className="new-avatar-row" role="radiogroup" aria-label="What it becomes">
        {(["mesh", "model"] as const).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={form === f} className={`new-avatar-opt${form === f ? " is-on" : ""}`} data-new-avatar-form-kind={f} onClick={() => setForm(f)}>
            {f === "mesh" ? "Mesh avatar" : "3D"}
          </button>
        ))}
        <select className="new-avatar-set" aria-label="Its set" value={set} onChange={(e) => setSet(e.target.value)}>
          {sets.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <p className="new-avatar-note">Its card goes into Characters · {set} on the Character studio, wired in here. Nothing is spent until you press a stage on it.</p>
      <div className="new-avatar-row">
        <button type="submit" className="f-pill is-accent" disabled={!name.trim() || sending} data-new-avatar-start>
          {sending ? "Starting…" : "Start it"}
        </button>
        <button type="button" className="f-pill" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
