import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { chatTitle, uid, type ChatChannelView, type ChatParty } from "@foundation/protocol";
import { api, ApiError } from "../lib/api";
import { activeBoard } from "../sync/board";
import { SlackGuide } from "../chat/tabs/SlackGuide";
import { chatApi, CHAT_REMOTE, CHAT_SERVER_NAME } from "../chat/server";
import { IconSend, IconAt, IconHash } from "../chat/Icons";
import { MeetingGlyph } from "./MeetingGlyph";
import { shareTargets } from "../chat/logic";

export type MeetingService = "ChatForm" | "Slack";
type Target = { kind: "channel" | "person" | "slack" | "slack-person"; id: string; label: string };
type Preview = {
  text: string; revision: string; shareable: boolean; slackDemo: boolean;
  gridName?: string; sectionName?: string; link?: string;
};
type Options = { preview: Preview; targets: Target[]; account?: string };
type Props = {
  path: string; revision: string; service: MeetingService; onBack(): void;
  onSent?(label: string): void; sample?: Options; createLink?: ReactNode;
};
type Directory = { channels: ChatChannelView[]; people: ChatParty[] };

class SlackSetupError extends Error {}

async function loadOptions(url: string, service: MeetingService, revision: string): Promise<Options> {
  const preview = await api<Preview>(url);
  if (preview.revision !== revision) throw new Error("This meeting changed. Reopen Schedule to review it.");
  if (service === "Slack") {
    // Slack belongs to the Foundation account, even when ChatForm is on a separate server.
    const { channels } = await api<{ channels: { id: string; name: string; member: boolean; private: boolean }[] }>("/api/slack/channels")
      .catch((e) => {
        if (!preview.slackDemo && e instanceof ApiError && (e.status === 502 || e.status === 503))
          throw new SlackSetupError(e.status === 503 ? "Connect Slack to choose a channel." : "Check your Slack connection to load channels.");
        throw e;
      });
    const targets = channels.filter((c) => c.member).map((c): Target =>
      ({ kind: "slack", id: c.id, label: "#" + c.name + (c.private ? " (private)" : "") }));
    if (!preview.slackDemo && preview.shareable) {
      const { people } = await api<{ people: { id: string; label: string }[] }>(url.split("?")[0] + "/slack-people")
        .catch(() => ({ people: [] }));
      for (const p of people) targets.push({ ...p, kind: "slack-person" });
    }
    if (!targets.length) {
      if (preview.slackDemo) throw new Error("This Slack demo has no available channels.");
      throw new SlackSetupError("Add Foundation to a Slack channel to invite its members.");
    }
    if (!preview.shareable && !preview.slackDemo) throw new Error("Use a hosted meeting link before inviting people in Slack.");
    return { preview, targets };
  }
  if (CHAT_REMOTE && !preview.shareable) throw new Error("This link is local. Use a hosted meeting link to invite people.");
  const { user } = await chatApi<{ user: { id: string; name: string } | null }>("/api/me");
  if (!user) throw new Error("Sign in to ChatForm first.");
  const { channels, people } = await chatApi<Directory>("/api/chat");
  const targets: Target[] = people.filter((p) => p.kind === "person" && p.id !== user.id)
    .map((p) => ({ kind: "person", id: p.id, label: p.name }));
  for (const c of shareTargets(channels, user.id, "")) {
    if (c.origin || c.kind === "agent" || c.kind === "dm") continue;
    if (c.kind === "group" && c.members?.some((m) => m.kind !== "person")) continue;
    const label = c.kind === "group" ? chatTitle(c, user.id) : "#" + c.name + (c.kind === "private" ? " (private)" : "");
    targets.push({ kind: "channel", id: c.id, label });
  }
  if (!targets.length) throw new Error("There are no people or channels available in ChatForm.");
  return { preview, targets, account: CHAT_REMOTE ? user.name + " on " + CHAT_SERVER_NAME : undefined };
}

async function sendInvite(url: string, target: Target, preview: Preview, request_id: string) {
  const { text, revision } = preview;
  if (target.kind === "slack" || target.kind === "slack-person" || !CHAT_REMOTE) {
    await api(url, { method: "POST", json: { kind: target.kind, id: target.id, revision, text, request_id, confirm: true } });
    return;
  }
  // The separate ChatForm server has its own session. It receives only the reviewed message.
  const current = await api<Preview>(url);
  if (!current.shareable || revision !== current.revision || text !== current.text)
    throw new Error("This meeting changed. Reopen Schedule to review it.");
  const id = target.kind === "person" ? (await chatApi<{ channel: ChatChannelView }>("/api/chat/channels", {
    method: "POST", json: { kind: "dm", members: [target.id], request_id: request_id + "-dm" },
  })).channel.id : target.id;
  await chatApi("/api/chat/channels/" + encodeURIComponent(id) + "/messages", { method: "POST", json: { text, request_id } });
}

const direct = (target: Target) => target.kind === "person" || target.kind === "slack-person";

function previewDestination({ gridName, sectionName, link }: Preview) {
  if (link && new URL(link).pathname.startsWith("/meet/")) return "ChatForm guest · Meeting only";
  return [gridName, sectionName].filter(Boolean).join(" / ") || "Grid access required";
}

export function MeetingInvite({ path, revision, service, onBack, onSent, sample, createLink }: Props) {
  const url = path + "/invite?zone=" + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [options, setOptions] = useState(sample);
  const [index, setIndex] = useState(sample ? "0" : "");
  const [state, setState] = useState<"ready" | "sending" | "sent">("ready");
  const [error, setError] = useState<Error>();
  const [guide, setGuide] = useState(false);
  const user = error instanceof SlackSetupError ? activeBoard()?.user : undefined;
  const [requestId, setRequestId] = useState(() => uid("invite"));
  const target = options?.targets[Number.parseInt(index, 10)];
  const busy = state === "sending";
  const needsLink = !!createLink;
  const standIn = service === "Slack" && options?.preview.slackDemo;

  useEffect(() => {
    if (sample || needsLink || guide) return;
    let active = true;
    loadOptions(url, service, revision).then((o) => active && setOptions(o), (e) => active && setError(e));
    return () => { active = false; };
  }, [url, service, revision, sample, needsLink, guide]);

  async function send() {
    if (!options || !target || sample || needsLink || state !== "ready") return;
    setState("sending");
    setError(undefined);
    try {
      await sendInvite(url, target, options.preview, requestId);
      setState("sent");
      onSent?.(target.label);
    } catch (e) {
      setError(e as Error);
      setState("ready");
    }
  }

  return <div className="meeting-sheet wheel-own" data-meeting-invite={service}>
    <div className="meeting-heading"><MeetingGlyph name={service} /><strong className="meeting-title">{service} invitation</strong></div>
    {needsLink && <div className="meeting-link">
      <p>Copy a guest link to choose a destination and review the message. Nothing will be sent yet.</p>
      {createLink}
    </div>}
    {options && <>
      <div className="meeting-recipient">
        <label>Send to
          <select className="meeting-topics" aria-label="Send to" value={index} disabled={busy} onChange={(e) => {
            setIndex(e.target.value);
            setState("ready");
            setError(undefined);
            setRequestId(uid("invite"));
          }}>
            <option value="" disabled>Choose a person or channel</option>
            {[true, false].map((people) => options.targets.some((t) => direct(t) === people) &&
              <optgroup key={String(people)} label={people ? "People" : "Channels and groups"}>
                {options.targets.map((t, i) => direct(t) === people && <option key={t.kind + t.id} value={i}>{t.label}</option>)}
              </optgroup>)}
          </select>
        </label>
        {target && <div className={state === "sent" ? "meeting-success" : "meeting-to"} role="status">
          {state === "sent" ? <MeetingGlyph name="check" /> : direct(target) ? <IconAt size={14} /> : <IconHash />}
          <span>{state === "sent" ? "Sent to " : direct(target) ? "Direct message to " : "Visible to everyone in "}<bdi>{target.label}</bdi></span>
        </div>}
        {options.account && <p>As {options.account}</p>}
      </div>
      <div className="meeting-preview">
        <div className="meeting-preview-label">
          <strong>{state === "sent" ? "Sent message" : "Message preview"}</strong>
          <span>{previewDestination(options.preview)}</span>
        </div>
        <div className="meeting-when">{options.preview.text}</div>
      </div>
      {!options.preview.shareable ? <p>{standIn ? "Slack stand-in · Link for this computer only." : "Local link · Opens only on this computer."}</p> :
        standIn && <p>Slack stand-in · For this demo only.</p>}
    </>}
    {!needsLink && !options && !error && <p role="status">Opening {service}…</p>}
    {error && <div className="meeting-error" role="alert">{error.message}</div>}
    {guide && user && createPortal(
      <div className="f-paper wheel-own" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <SlackGuide start="bridge" user={user} onClose={() => { setError(undefined); setGuide(false); }} />
      </div>, document.body)}
    <div className="meeting-actions meeting-foot">
      <button className="f-pill meeting-back" aria-label="Back to schedule" disabled={busy || !!sample} onClick={onBack}>
        <MeetingGlyph name="back" /><span>Back<span className="meeting-back-detail"> to schedule</span></span>
      </button>
      {user && <button type="button" className="f-pill is-accent" onClick={() => setGuide(true)}>Connect Slack</button>}
      {options && state !== "sent" && <button className="f-pill is-accent" disabled={!target || busy || !!sample} onClick={() => void send()}>
        <IconSend />{busy ? "Sending…" : "Send via " + service}
      </button>}
    </div>
  </div>;
}

export function InvitationSpecimen({ service }: { service: MeetingService }) {
  const guest = service === "Slack";
  const link = guest ? "https://chat.example.test/meet/example" : "https://foundation.example.test/?board=studio&focus=review";
  const access = guest ? "Join as a guest in ChatForm. The host will admit you." : "Studio / Airform · Grid access required.";
  return <MeetingInvite service={service} path="" revision="sample" onBack={() => {}} sample={{
    targets: guest
      ? [{ kind: "slack", id: "studio", label: "#studio" }, { kind: "slack-person", id: "kai", label: "Kai Moreno" }]
      : [{ kind: "person", id: "kai", label: "Kai Moreno" }, { kind: "channel", id: "studio", label: "#studio" }],
    preview: { revision: "sample", shareable: true, slackDemo: false, link, gridName: "Studio", sectionName: "Airform",
      text: "Airform design review\nJan 15, 2027, 9:00 AM HST · 45 min\nChoose a finish for the prototype and agree on the next test.\n" + access + "\n" + link },
  }} />;
}
