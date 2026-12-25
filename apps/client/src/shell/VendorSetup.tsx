/**
 * Connecting a model from another lab (2026-12-02): ChatGPT, Gemini, Kimi or Amazon, run by Foundation itself on the
 * vendor's API, on a key an admin stores here (apps/server/src/vendors.ts): the key (checked with the vendor first,
 * kept encrypted, shown again only as its last four) and the model this seat runs. Nothing here goes through T3.
 *
 * 2026-12-09 (Josh: "I added a real-gemini key to the gemini agent and it rejected it, the error should have a card
 * first of all that is dismissible"): a refused key is a guide card picked by the server's code (lib/keyGuides.ts),
 * with what to do next. The key link lives by its field. A stored key points to the model or back to voice.
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "../state/ui";
import { openExternal } from "../utils/media";
import { forgetVendorKey, refreshVendors, storeVendorKey, useVendors, vendorModels, type VendorId, type VendorState } from "../lib/vendorAgents";
import { errorGuide, guideForKeyError, type KeyError } from "../lib/keyGuides";
import { LocalModelSetup } from "./LocalModelSetup";
import { ApiKeyForm, OlderCard, Readiness, type VoiceSetup } from "./AgentSetup";
import { GuideCard } from "./GuideCard";

/** what the server said of a key, kept as its words, its code and its status: never the key */
const keyError = (e: unknown): KeyError => {
  const x = (e ?? {}) as { message?: unknown; code?: unknown; status?: unknown };
  return { message: typeof x.message === "string" ? x.message : String(e), ...(typeof x.code === "string" ? { code: x.code } : {}), ...(typeof x.status === "number" ? { status: x.status } : {}) };
};

/** Voice reuses the server's OpenAI key. Replacement and removal stay in agent settings. */
export function VoiceOpenAISetup(props: VoiceSetup) {
  const { list, loaded, older } = useVendors();
  const vendor = list.find((v) => v.vendor === "openai");
  useEffect(() => {
    void refreshVendors();
  }, []);
  return (
    <div data-voice-openai>
      {vendor ? <VendorKey vendor={vendor} admin voice={props} /> : <VendorUnavailable loaded={loaded} older={older} />}
    </div>
  );
}

function VendorUnavailable({ loaded, older }: { loaded: boolean; older: boolean }) {
  if (!loaded) return <p className="add-note" role="status">Checking connections…</p>;
  if (older) return <OlderCard body="Update or restart the Foundation server to connect this provider." />;
  return <GuideCard guide={{ tone: "error", title: "Couldn't load the connection", body: "Check your connection to Foundation and try again.", action: { label: "Try again", onPress: () => void refreshVendors() } }} />;
}

/**
 * The key: stored (••••last4, Replace, Forget…) or a password field (and Amazon's region) to store one.
 * `onNext` (the add flow) is where a just-stored key points: the step that picks the model.
 */
export function VendorKey({ vendor, admin, onNext, voice }: { vendor: VendorState; admin: boolean; onNext?: () => void; voice?: VoiceSetup }) {
  const [busy, setBusy] = useState<"store" | "forget" | null>(null);
  const [error, setError] = useState<(KeyError & { forgetting?: boolean }) | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [asking, setAsking] = useState(false);
  // stored in this sitting: the card that says so, until it is put away
  const [fresh, setFresh] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  if (!admin)
    return (
      <div className="setup-key" data-setup-key={vendor.configured ? "stored" : "none"}>
        {vendor.configured && (
          <span className="setup-key-stored">
            <code>••••{vendor.last4 ?? "····"}</code> <span>stored by an admin</span>
          </span>
        )}
        <p className="way-fine">Only an admin stores or replaces the key.</p>
      </div>
    );
  if (voice && !busy && (vendor.configured || fresh))
    return (
      <p className="add-note">
        An OpenAI key is already stored. <button type="button" className="setup-link" onClick={voice.onStored}>Refresh voice access</button>
      </p>
    );

  const store = async (key: string, region?: string) => {
    if (busy || (voice && vendor.configured)) return;
    voice?.onBusy(true);
    setBusy("store");
    setError(null);
    setFresh(false);
    try {
      await storeVendorKey(vendor.vendor, key, region);
      toast(`The ${vendor.company} key is stored`, "ok");
      setReplacing(false);
      setFresh(true);
      voice?.onStored();
    } catch (e) {
      setError(keyError(e));
    } finally {
      setBusy(null);
      voice?.onBusy(false);
    }
  };
  return (
    <div className="setup-key" data-setup-key={!voice && vendor.configured && !replacing ? "stored" : "form"} data-vendor-key={vendor.vendor}>
      {!voice && vendor.configured && !replacing ? (
        <>
          <div className="setup-key-row">
            <span className="setup-key-stored">
              <code data-setup-last4>••••{vendor.last4 ?? "····"}</code>
              <span>stored here, encrypted{vendor.region ? ` · ${vendor.region}` : ""}</span>
            </span>
            {!asking && (
              <span className="setup-key-acts">
                <button type="button" className="crew-row-btn" onClick={() => (setError(null), setReplacing(true))}>
                  Replace
                </button>
                <button type="button" className="crew-row-btn" onClick={() => (setError(null), setAsking(true))} data-setup-forget>
                  Forget…
                </button>
              </span>
            )}
          </div>
          {asking && (
            <div className="setup-confirm" role="alertdialog" aria-label="Forget the stored key?" data-setup-confirm>
              <p>Forget the stored key? {vendor.label} seats{vendor.vendor === "openai" && " and previews using it"} will need another key. To revoke the key, visit {vendor.company}.</p>
              <span className="setup-key-acts">
                <button type="button" className="crew-row-btn" onClick={() => setAsking(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className="f-pill setup-danger"
                  disabled={busy === "forget"}
                  onClick={() => {
                    setAsking(false);
                    setBusy("forget");
                    setFresh(false);
                    void forgetVendorKey(vendor.vendor)
                      .then(() => toast("The key is forgotten", "ok"))
                      .catch((e: unknown) => setError({ ...keyError(e), forgetting: true }))
                      .finally(() => setBusy(null));
                  }}
                  data-setup-forget-yes
                >
                  {busy === "forget" ? "Forgetting…" : "Forget the key"}
                </button>
              </span>
            </div>
          )}
        </>
      ) : (
        <ApiKeyForm
          company={vendor.company}
          keyPage={vendor.keyPage}
          uses={vendor.vendor === "openai" ? "ChatGPT seats and previews with this key" : `${vendor.label} seats`}
          hint={vendor.keyHint}
          region={vendor.region}
          checking={busy === "store"}
          onStore={store}
          onCancel={replacing ? () => (setError(null), setReplacing(false)) : undefined}
          inputRef={field}
        />
      )}
      {error && (
        // the card's own root is the alert and carries the hook; what was typed is not in it (the field was emptied before the answer)
        <GuideCard
          data-setup-key-error
          guide={error.forgetting ? errorGuide("The key wasn't forgotten", error.message, error.code) : guideForKeyError(vendor, error, { open: (url) => void openExternal(url), retry: () => (setError(null), field.current?.focus()) })}
          onDismiss={() => setError(null)}
        />
      )}
      {fresh && !error && vendor.configured && !replacing && (
        <GuideCard
          data-setup-key-stored
          guide={{
            tone: "ok",
            code: "key-stored",
            title: `The ${vendor.company} key is stored`,
            body: onNext ? `Every ${vendor.label} seat on this server runs on it. Next: pick the model this seat runs.` : `Every ${vendor.label} seat on this server runs on it.`,
            ...(onNext ? { action: { label: "Pick the model", onPress: onNext } } : {}),
          }}
          onDismiss={() => setFresh(false)}
        />
      )}
    </div>
  );
}

/** this seat's model: the vendor's list (live once a key is stored), the admin's default chosen until another is pressed */
export function VendorModelPicker({ vendor, value, onPick }: { vendor: VendorState; value: string | null; onPick(id: string): void }) {
  const [list, setList] = useState<{ models: string[]; source: "live" | "builtin" } | null | "loading">("loading");
  useEffect(() => {
    let gone = false;
    void vendorModels(vendor.vendor)
      .then((r) => !gone && setList(r))
      .catch((e: Error) => !gone && (toast(e.message, "bad"), setList(null)));
    return () => {
      gone = true;
    };
  }, [vendor.vendor, vendor.configured]);
  if (list === "loading") return <p className="way-fine">Asking the server for {vendor.label}'s models…</p>;
  if ((!list || !list.models.length) && vendor.vendor === "local") return <p className="way-fine">Its models show here once it is connected.</p>;
  if (!list || !list.models.length) return <p className="way-fine">{vendor.company} lists its models here once a key is stored.</p>;
  const on = value ?? vendor.model;
  return (
    <div className="setup-models" data-setup-models={list.source}>
      <div className="setup-models-list" role="radiogroup" aria-label={`${vendor.label}'s model`}>
        {list.models.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === on} className={`setup-model${m === on ? " is-on" : ""}`} onClick={() => onPick(m)} data-setup-model={m}>
            <span className="setup-model-radio" aria-hidden />
            <span className="setup-model-name">
              <b>{m}</b>
            </span>
            {m === vendor.model && <span className="setup-latest">Default</span>}
          </button>
        ))}
      </div>
      <p className="way-fine" data-setup-models-source>
        {list.source === "live" ? `Live from ${vendor.company}.` : `Until a key is stored, the ones this server knows of.`} The choice is this seat's own.
      </p>
    </div>
  );
}

/** the connect step's main path for one vendor: how it stands, and its key (the model is the step after) */
export function VendorConnect({ id, vendor, ready, admin, seatModel, onNext }: { id: VendorId; vendor: VendorState | undefined; ready: boolean; admin: boolean; seatModel: string | null; onNext?: () => void }) {
  const { loaded, older } = useVendors();
  useEffect(() => {
    void refreshVendors();
  }, [id]);
  if (!vendor) return <VendorUnavailable loaded={loaded} older={older || id === "local"} />;
  if (id === "local")
    return (
      <div className="add-vendor" data-add-vendor={id}>
        <LocalModelSetup local={vendor} admin={admin} />
      </div>
    );
  return (
    <div className="add-vendor" data-add-vendor={id}>
      <Readiness ok={ready} warn={false} words={ready ? `Ready · ${vendor.company} API · ${seatModel ?? vendor.model}` : vendor.configured ? `Checking the ${vendor.company} connection…` : `No ${vendor.company} key yet`} attr={`vendor-${id}`} />
      <div className="add-field">
        <VendorKey vendor={vendor} admin={admin} onNext={onNext} />
      </div>
    </div>
  );
}
