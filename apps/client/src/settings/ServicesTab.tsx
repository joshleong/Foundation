/**
 * Settings → Services: what Foundation is connected to. First your own links (Google Calendar, Flowform, HyperForm),
 * which each person makes and ends here; then a JetKVM; then what the server itself has (Slack, GitHub, Google), so a
 * missing key reads as a fact, not a mystery. Claude and the other models are in Settings → Agents.
 */

import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ErrorCard } from "../components/ErrorCard";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import { goSettings } from "../lib/place";
import { connectHyperForm, disconnectHyperForm } from "../today/hyperformConnect";
import { hyperformLine, type HyperFormState } from "../today/hyperformLogic";
import { CalendarConnect } from "./CalendarConnect";
import { longDate } from "./releases";
import { Group, Row } from "./SettingsSpace";

export function ServicesTab({ admin }: { admin: boolean }) {
  const caps = useCapabilities();
  if (!caps.loaded) return <p className="set-empty" role="status">Asking the server…</p>;
  // a shared grid server keeps no links of its own
  if (caps.grids === "sync")
    return (
      <div className="set-page">
        <p className="set-empty">This shared server keeps no connections. Flowform, HyperForm and your calendar connect to a Foundation on your own computer.</p>
        <CalendarConnect />
      </div>
    );
  return (
    <div className="set-page">
      <Group heading="Your accounts" note="Yours alone. Each one asks on its own page first, and you can disconnect it here.">
        <CalendarConnect />
        <FlowformRows />
        <HyperFormRow />
      </Group>
      {caps.local.remotes && (
        <Group heading="Devices">
          <Row name="JetKVM" detail="Another computer's screen, keyboard and mouse on a grid, over the company's Tailscale network.">
            <button type="button" className="f-pill" onClick={() => goSettings("remote")}>
              Set up
            </button>
          </Row>
        </Group>
      )}
      <ServerServices admin={admin} />
    </div>
  );
}

/** a connection's state (a dot and a word), then what it means, then what went wrong: also on #/design */
export function ServiceState({ on, state, how, error }: { on: boolean; state: string; how?: string; error?: string | null }) {
  return (
    <>
      <span className="set-state">
        <span className={`f-dot${on ? " is-ok" : ""}`} /> {state}
      </span>
      {how && <span className="set-how">{how}</span>}
      {error && (
        <span className="set-how is-bad" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

interface FlowformLink {
  connected: boolean;
  server: string;
  scope?: string;
  connectedAt?: number;
  /** Foundation may download your Flowform files (it keeps your Flowform session for that, encrypted) */
  downloads?: boolean;
  since?: number;
}

const inDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const since = (at?: number) => (at ? ` · since ${longDate(new Date(at).toLocaleDateString("en-CA"))}` : "");

/**
 * Your own link to Flowform (its boards and files, read-only): Connect opens Flowform's approval page (the system
 * browser in the desktop app), and the row waits for it.
 */
function FlowformRows() {
  const [link, setLink] = useState<FlowformLink | null>(null);
  const [waiting, setWaiting] = useState<"link" | "files" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(true);
  const read = () => api<FlowformLink>("/api/flowform/link").then((l) => (live.current && setLink(l), l));
  useEffect(() => {
    live.current = true;
    read().catch((e: Error) => setErr(e.message));
    return () => {
      live.current = false;
    };
  }, []);

  /** open Flowform's own page, then ask the server until the approval has landed (ten minutes, as the server allows) */
  const approve = async (what: "link" | "files", path: string, landed: (l: FlowformLink | null) => boolean | undefined) => {
    setErr(null);
    // open the tab inside the click (a tab opened after an await is a blocked pop-up)
    const tab = inDesktop ? null : window.open("", "_blank");
    try {
      const { url } = await api<{ url: string }>(path, { method: "POST" });
      if (tab) tab.location.href = url;
      else await openUrl(url);
      setWaiting(what);
      const until = Date.now() + 10 * 60_000;
      while (live.current && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, 1500));
        if (landed(await read().catch(() => null))) break;
      }
    } catch (e) {
      tab?.close();
      setErr((e as Error).message);
    } finally {
      if (live.current) setWaiting(null);
    }
  };
  const end = async (path: string) => {
    setErr(null);
    try {
      await api(path, { method: "POST" });
      await read();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const on = !!link?.connected;
  return (
    <>
      <Row
        name="Flowform"
        detail={
          <ServiceState
            on={on}
            state={!link ? (err ? "Not known" : "Asking the server…") : on ? `Connected to ${link.server}, read-only${since(link.connectedAt)}` : waiting === "link" ? `Waiting for you to approve it on ${link.server}…` : "Not connected"}
            how={on ? undefined : "Your boards and files, to read and search. Foundation never writes to Flowform."}
            error={err}
          />
        }
      >
        {on ? (
          <button type="button" className="f-pill" onClick={() => void end("/api/flowform/unlink")} data-tip="Revokes Foundation's access at Flowform and forgets it here">
            Disconnect
          </button>
        ) : (
          <button type="button" className="f-pill is-accent" onClick={() => void approve("link", "/api/flowform/link", (l) => l?.connected)} disabled={!link || !!waiting}>
            {waiting === "link" ? "Waiting…" : "Connect Flowform"}
          </button>
        )}
      </Row>
      {on && (
        <Row
          name="Flowform file downloads"
          detail={
            <ServiceState
              on={!!link?.downloads}
              state={link?.downloads ? `Allowed${since(link.since)}` : waiting === "files" ? "Waiting for you to sign in to Flowform…" : "Not allowed: images and files in your rooms show by name"}
              how={
                link?.downloads
                  ? "Images, videos and files come in with your rooms."
                  : "Signs you in to Flowform once more and keeps that session, encrypted, to download your files and nothing else. Use the Flowform account you sign in to Foundation with."
              }
            />
          }
        >
          {link?.downloads ? (
            <button type="button" className="f-pill" onClick={() => void end("/api/flowform/files/stop")} data-tip="Ends that Flowform session and forgets it here. Files already brought in stay">
              Stop
            </button>
          ) : (
            <button type="button" className="f-pill is-accent" onClick={() => void approve("files", "/api/flowform/files/allow", (l) => l?.downloads)} disabled={!!waiting}>
              {waiting === "files" ? "Waiting…" : "Allow file downloads"}
            </button>
          )}
        </Row>
      )}
    </>
  );
}

/**
 * Your own link to HyperForm, read only: the projects it hosts for you show on Today, with their deploys.
 * Connect opens HyperForm's approval page, where you choose Read only (Foundation won't keep more).
 */
function HyperFormRow() {
  const [state, setState] = useState<HyperFormState | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef(true);
  const read = () => api<HyperFormState>("/api/hyperform").then((h) => (live.current && setState(h), h));
  useEffect(() => {
    live.current = true;
    read().catch((e: Error) => setErr(e.message));
    return () => {
      live.current = false;
    };
  }, []);
  const connect = async () => {
    setErr(null);
    setWaiting(true);
    try {
      if (await connectHyperForm(() => live.current)) await api("/api/hyperform/refresh", { method: "POST" }).catch(() => null);
      await read();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      if (live.current) setWaiting(false);
    }
  };
  const disconnect = async () => {
    setErr(null);
    try {
      await disconnectHyperForm();
      await read();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const on = !!state?.connected;
  return (
    <Row
      name="HyperForm"
      detail={
        <ServiceState
          on={on && !state?.error}
          state={!state ? (err ? "Not known" : "Asking the server…") : on ? `Connected, read-only. ${hyperformLine(state)}` : waiting ? `Waiting for you to approve it on ${state.server}…` : "Not connected"}
          how={on ? undefined : "The projects it hosts for you and their deploys, on your Today. Choose Read only on its page: Foundation never deploys or changes anything."}
          error={err}
        />
      }
    >
      {on ? (
        <button type="button" className="f-pill" onClick={() => void disconnect()} data-tip="Revokes Foundation's access at HyperForm and forgets it here">
          Disconnect
        </button>
      ) : (
        <button type="button" className="f-pill is-accent" onClick={() => void connect()} disabled={!state || waiting}>
          {waiting ? "Waiting…" : "Connect HyperForm"}
        </button>
      )}
    </Row>
  );
}

interface Integrations {
  slack: boolean;
  github: boolean | "cli";
  google: boolean;
}

/** what the server has, shared by everyone on it; how to add one is an admin's, on its computer */
function ServerServices({ admin }: { admin: boolean }) {
  const [s, setS] = useState<Integrations | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<Integrations>("/api/integrations").then(setS, (e: Error) => setErr(e.message));
  }, []);
  const rows = s && [
    { name: "Slack", on: s.slack, state: s.slack ? "Connected" : "Not connected", how: "Create the app from docs/slack-app-manifest.yml and set SLACK_BOT_TOKEN." },
    { name: "GitHub", on: !!s.github, state: s.github === "cli" ? "Connected, through the gh sign-in" : s.github ? "Connected, with a token" : "Not connected", how: "Set GITHUB_TOKEN, or sign in with gh." },
    { name: "Google sign-in", on: true, state: s.google ? "This server's own Google client" : "Through Flowform", how: "" },
  ];
  return (
    <Group heading="This server" note={admin ? "Shared by everyone here. Keys are set on the server's computer, then it's restarted." : "Shared by everyone here. An admin sets these up."}>
      {err && <ErrorCard message={err} />}
      {!s && !err && <Row name="Asking the server…" />}
      {rows?.map((r) => (
        <Row key={r.name} name={r.name} detail={<ServiceState on={r.on} state={r.state} how={admin && !r.on ? r.how : undefined} />} />
      ))}
    </Group>
  );
}
