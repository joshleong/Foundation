/**
 * A model on the server's own computer as an agent (2026-12-24; server: vendors.ts `local`): where its model server is,
 * and nothing else, because it has no key and costs nothing. The server asks it for its models before it is kept. Used
 * by the add flow's Connect step and by Settings → Agents.
 */

import { useState } from "react";
import { forgetLocalModel, setLocalModel, type VendorState } from "../lib/vendorAgents";
import { errorGuide } from "../lib/keyGuides";
import { toast } from "../state/ui";
import { openExternal } from "../utils/media";
import { Readiness } from "./AgentSetup";
import { GuideCard } from "./GuideCard";

type Fault = { title: string; message: string; code?: string };

export function LocalModelSetup({ local, admin }: { local: VendorState; admin: boolean }) {
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [fault, setFault] = useState<Fault | null>(null);
  const run = async (title: string, act: () => Promise<void>, done: string) => {
    if (busy) return;
    setBusy(true);
    setFault(null);
    try {
      await act();
      setChanging(false);
      toast(done, "ok");
    } catch (e) {
      const x = e as Error & { code?: string };
      setFault({ title, message: x.message, code: x.code });
    } finally {
      setBusy(false);
    }
  };
  return (
    <LocalModelView
      local={local}
      admin={admin}
      busy={busy}
      changing={changing}
      fault={fault}
      onChange={setChanging}
      onFaultGone={() => setFault(null)}
      onConnect={(address) => void run("That address wasn't kept", () => setLocalModel(address), "The local model is connected")}
      onForget={() => void run("It wasn't forgotten", forgetLocalModel, "The local model is forgotten")}
    />
  );
}

export function LocalModelView({ local, admin, busy, changing, fault, onChange, onFaultGone, onConnect, onForget }: {
  local: VendorState;
  admin: boolean;
  busy?: boolean;
  changing?: boolean;
  fault?: Fault | null;
  onChange?: (on: boolean) => void;
  onFaultGone?: () => void;
  onConnect?: (address: string) => void;
  onForget?: () => void;
}) {
  const [address, setAddress] = useState(local.address ?? local.keyHint);
  const [asking, setAsking] = useState(false);
  const form = admin && (!local.configured || changing);
  return (
    <div className="setup-key" data-setup-local={local.configured ? "on" : "off"}>
      <Readiness ok={local.configured} warn={false} words={local.configured ? `Ready · ${local.model}` : "No local model connected"} attr="local" />
      {!admin && !local.configured && <p className="way-fine">An admin connects it, at the computer the server runs on.</p>}
      {admin && !form && (
        <div className="setup-key-row">
          <span className="setup-key-stored">
            <code>{local.address}</code>
          </span>
          {asking ? (
            <span className="setup-key-acts" role="alertdialog" aria-label="Forget the local model?">
              <button type="button" className="crew-row-btn" onClick={() => setAsking(false)}>Keep it</button>
              <button type="button" className="f-pill setup-danger" disabled={busy} onClick={() => (setAsking(false), onForget?.())} data-setup-local-forget>Forget, and stop its seats</button>
            </span>
          ) : (
            <span className="setup-key-acts">
              <button type="button" className="crew-row-btn" onClick={() => onChange?.(true)}>Change</button>
              <button type="button" className="crew-row-btn" onClick={() => setAsking(true)}>Forget…</button>
            </span>
          )}
        </div>
      )}
      {form && (
        <form
          className="setup-key-form"
          onKeyDown={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (address.trim() && !busy) onConnect?.(address.trim());
          }}
        >
          <p className="add-note">
            Run a model server on this computer.{" "}
            <button type="button" className="setup-link" onClick={() => void openExternal(local.keyPage)}>Get Ollama</button>, pull a model that can use tools, and give it room to read a grid: a context of 16,000 tokens or more (OLLAMA_CONTEXT_LENGTH).
          </p>
          <label className="t3-field">
            <span>Its address</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={local.keyHint} autoComplete="off" spellCheck={false} inputMode="url" disabled={busy} data-setup-local-address />
          </label>
          <span className="setup-key-acts">
            {local.configured && <button type="button" className="crew-row-btn" disabled={busy} onClick={() => onChange?.(false)}>Cancel</button>}
            <button type="submit" className="f-pill is-accent" disabled={busy || !address.trim()} data-setup-local-connect>{busy ? "Asking it…" : "Connect"}</button>
          </span>
        </form>
      )}
      {fault && <GuideCard data-setup-local-fault guide={errorGuide(fault.title, fault.message, fault.code)} onDismiss={onFaultGone} />}
    </div>
  );
}
