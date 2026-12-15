import { useEffect, useState } from "react";
import { chatTitle, uid, type ChatChannelView, type ChatParty } from "@foundation/protocol";
import { api } from "../lib/api";
import { chatApi, CHAT_REMOTE, CHAT_SERVER_NAME } from "../chat/server";
import { shareTargets } from "../chat/logic";

type Service = "ChatForm" | "Slack";
type Target = { kind: "channel" | "person" | "slack"; id: string; label: string };
type Preview = { text: string; revision: string; shareable: boolean; slackDemo: boolean };
type Options = { preview: Preview; targets: Target[]; account?: string };
type Props = { path: string; revision: string; service: Service; onBack(): void; sample?: Options };
type Directory = { channels: ChatChannelView[]; people: ChatParty[] };

async function loadOptions(url: string, service: Service, revision: string): Promise<Options> {
  const preview = await api<Preview>(url);
  if (preview.revision !== revision) throw new Error("This meeting changed. Reopen Schedule to review it.");
  if (service === "Slack") {
    if (!preview.shareable && !preview.slackDemo) throw new Error("Set a shared HTTPS client address before inviting Slack.");
    const { channels } = await api<{ channels: { id: string; name: string; member: boolean; private: boolean }[] }>("/api/slack/channels");
    const targets = channels.filter((c) => c.member).map((c): Target =>
      ({ kind: "slack", id: c.id, label: "#" + c.name + (c.private ? " (private)" : "") }));
    if (!targets.length) throw new Error("Add Foundation to a Slack channel first.");
    return { preview, targets };
  }
  if (CHAT_REMOTE && !preview.shareable) throw new Error("Set a shared HTTPS client address before using a separate chat server.");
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
  if (target.kind === "slack" || !CHAT_REMOTE) {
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

export function MeetingInvite({ path, revision, service, onBack, sample }: Props) {
  const url = path + "/invite?zone=" + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [options, setOptions] = useState(sample);
  const [index, setIndex] = useState(sample ? "0" : "");
  const [state, setState] = useState<"ready" | "sending" | "sent">("ready");
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState(() => uid("invite"));
  const target = options?.targets[Number.parseInt(index, 10)];
  const busy = state === "sending";

  useEffect(() => {
    if (sample) return;
    let active = true;
    loadOptions(url, service, revision).then((o) => active && setOptions(o), (e) => active && setError(e.message));
    return () => { active = false; };
  }, [url, service, revision, sample]);

  async function send() {
    if (!options || !target || sample || state !== "ready") return;
    setState("sending");
    setError("");
    try {
      await sendInvite(url, target, options.preview, requestId);
      setState("sent");
    } catch (e) {
      setError((e as Error).message);
      setState("ready");
    }
  }

  return <div className="meeting-sheet wheel-own" data-meeting-invite={service}>
    <div className="meeting-title">{service} invitation</div>
    {options && <>
      <label>Send to
        <select className="meeting-topics" aria-label="Send to" value={index} disabled={busy} onChange={(e) => {
          setIndex(e.target.value);
          setState("ready");
          setError("");
          setRequestId(uid("invite"));
        }}>
          <option value="" disabled>{service === "Slack" ? "Choose a channel" : "Choose a person or channel"}</option>
          {options.targets.map((t, i) => <option key={t.kind + t.id} value={i}>{t.label}</option>)}
        </select>
      </label>
      {options.account && <p>As {options.account}</p>}
      <div className="meeting-when" style={{ whiteSpace: "pre-line" }}>{options.preview.text}</div>
      {!options.preview.shareable && <p>Local preview. This link opens on this computer only.</p>}
      {service === "Slack" && options.preview.slackDemo && <p>Slack stand-in. No message leaves this test server.</p>}
      {state === "sent" && <div role="status">Sent to {target?.label}</div>}
    </>}
    {!options && !error && <p role="status">Opening {service}…</p>}
    {error && <div className="meeting-error" role="alert">{error}</div>}
    <div className="meeting-actions">
      {options && state !== "sent" && <button className="f-pill is-accent" disabled={!target || busy || !!sample} onClick={() => void send()}>
        {busy ? "Sending…" : "Send via " + service}
      </button>}
      <button className="f-pill" disabled={busy || !!sample} onClick={onBack}>Back to schedule</button>
    </div>
  </div>;
}

export function InvitationSpecimen() {
  return <MeetingInvite service="ChatForm" path="" revision="sample" onBack={() => {}} sample={{
    targets: [{ kind: "person", id: "kai", label: "Kai Moreno" }, { kind: "channel", id: "studio", label: "#studio" }],
    preview: { revision: "sample", shareable: true, slackDemo: false,
      text: "Airform design review\nJan 15, 2027, 9:00 AM HST · 45 min\nJoin in Foundation (grid access required)\nhttps://foundation.example.test/?board=studio&focus=review" },
  }} />;
}
