/**
 * The phone's shell: Connect (which server), Sign in (an invitation), then the server's own page takes the
 * webview (src-tauri/src/lib.rs). The shell holds no session and no person: only the addresses it has used.
 * Send is its own tab (Send.tsx, docs/send.md): photos, files and words to your other devices. So is the
 * vault (Vault.tsx, docs/vault.md): the same wallet of passwords and keys as the desktop's clipboard.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { parseAddress } from "./address.ts";
import { joinLink, parseInvitation, type Invitation } from "./invitation.ts";
import { native } from "./native.ts";
import { KIND_WORDS, WHERE_WORDS, readAnswer, type ServerSays } from "./server.ts";
import { forgetServer, rememberServer, usedServers } from "./servers.ts";
import { Send } from "./Send.tsx";
import { Vault } from "./Vault.tsx";

/** a server that has answered a check */
interface Known {
  origin: string;
  host: string;
  says: ServerSays;
}

type Check = { state: "idle" } | { state: "checking" } | { state: "refused"; says: string } | { state: "ok"; server: Known };

/** `start`: the address Connect opens with (and checks); `refused`: the server's words for a sign-in it turned down */
type Stage = { at: "connect"; start: string } | { at: "sign-in"; server: Known; refused: string | null } | { at: "open"; server: Known };

type Tab = "foundation" | "send" | "vault" | "code";

/** the native side brings the shell back on Send (#send) when another device asks to send this phone something */
const startTab = (): Tab => (window.location.hash === "#send" ? "send" : "foundation");

async function check(typed: string): Promise<Check> {
  const address = parseAddress(typed);
  if (!address.ok) return { state: "refused", says: address.says };
  const read = readAnswer(await native.check(address.origin), address.host);
  return read.ok ? { state: "ok", server: { origin: address.origin, host: address.host, says: read.says } } : { state: "refused", says: read.says };
}

/** how far the on-screen keyboard covers the page: iOS lays the page out under it */
function useKeyboard(): number {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => setCovered(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, []);
  return covered;
}

function ServerFace({ server, onChange }: { server: Known; onChange?: () => void }) {
  return (
    <section className="face" aria-label="The server">
      <div className="face-head">
        <span className="face-name">{server.says.name}</span>
        <span className="face-version">{server.says.version}</span>
        {onChange && (
          <button type="button" className="text-button" onClick={onChange}>
            Change
          </button>
        )}
      </div>
      <div className="face-address">{server.host}</div>
      {!onChange && (
        <dl className="facts">
          <dt>Server</dt>
          <dd>{KIND_WORDS[server.says.kind]}</dd>
          <dt>This phone</dt>
          <dd>{WHERE_WORDS[server.says.you]}</dd>
          <dt>Sign-in</dt>
          <dd>{server.says.invite ? "By invitation" : "No invitations now"}</dd>
        </dl>
      )}
    </section>
  );
}

function Connect({ onServer, start }: { onServer: (server: Known, code: string | null) => void; start: string }) {
  const [typed, setTyped] = useState(start);
  const [result, setResult] = useState<Check>({ state: "idle" });
  const [used, setUsed] = useState(() => usedServers(localStorage));
  // a check that was overtaken by a newer one, or by typing, is dropped
  const turn = useRef(0);

  const run = async (value: string) => {
    const mine = ++turn.current;
    setResult({ state: "checking" });
    const next = await check(value);
    if (mine === turn.current) setResult(next);
  };

  // back from a server (the edge control): the address is filled in and checked again
  useEffect(() => {
    if (start) void run(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (result.state === "ok") {
      setUsed(rememberServer(localStorage, result.server.origin));
      // an invitation link pasted as the address carries its code on to Sign in, in memory only
      onServer(result.server, joinLink(typed)?.code ?? null);
    } else void run(typed);
  };

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <header className="intro">
        <h1 className="title">Connect</h1>
        <p className="lead">Type the address of the Foundation server on your network. Its server panel shows it under On your network.</p>
      </header>

      <div className="group">
        <label className="label" htmlFor="address">
          Server address
        </label>
        <input
          id="address"
          className="input is-code"
          type="url"
          inputMode="url"
          enterKeyHint="go"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="http://192.168.1.20:4410"
          value={typed}
          aria-describedby={result.state === "refused" ? "address-says" : undefined}
          aria-invalid={result.state === "refused"}
          onChange={(e) => {
            turn.current++;
            setTyped(e.target.value);
            setResult({ state: "idle" });
          }}
        />
        {result.state === "refused" && (
          <p id="address-says" className="says" role="alert">
            {result.says}
          </p>
        )}
      </div>

      {result.state === "ok" && <ServerFace server={result.server} />}

      <button type="submit" className="action" disabled={result.state === "checking" || (result.state === "idle" && !typed.trim())}>
        {result.state === "ok" ? "Continue" : result.state === "checking" ? "Checking" : "Check"}
      </button>

      <section className="group" aria-labelledby="used-label">
        <h2 id="used-label" className="label">
          Used on this phone
        </h2>
        {used.length === 0 ? (
          <p className="empty">No servers yet. One is listed here after its first check.</p>
        ) : (
          <ul className="used">
            {used.map((origin) => (
              <li key={origin}>
                <button
                  type="button"
                  className="used-address"
                  onClick={() => {
                    setTyped(origin);
                    void run(origin);
                  }}
                >
                  {origin.replace(/^http:\/\//, "")}
                </button>
                <button type="button" className="text-button" aria-label={`Forget ${origin}`} onClick={() => setUsed(forgetServer(localStorage, origin))}>
                  Forget
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </form>
  );
}

function SignIn({ server, code, refused, onChange, onOpen }: { server: Known; code: string | null; refused: string | null; onChange: () => void; onOpen: (invitation: Invitation | null) => Promise<string | null> }) {
  const [link, setLink] = useState(code ?? "");
  const [email, setEmail] = useState("");
  const [short, setShort] = useState("");
  const [says, setSays] = useState(refused);
  const [busy, setBusy] = useState(false);

  const open = async (invitation: Invitation | null) => {
    setBusy(true);
    setSays(await onOpen(invitation));
    setBusy(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseInvitation({ link, email, short }, server.origin);
    if (!parsed.ok) return setSays(parsed.says);
    void open(parsed.invitation);
  };

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <ServerFace server={server} onChange={onChange} />

      <header className="intro">
        <h1 className="title">Sign in</h1>
        <p className="lead">
          {server.says.invite
            ? "An admin at the server's computer makes an invitation for this phone: its server panel, On your network, Invite."
            : "This server is not taking invitations now. An admin turns on On your network at its computer."}
        </p>
      </header>

      <div className="group">
        <label className="label" htmlFor="link">
          Invitation link
        </label>
        <input id="link" className="input is-code" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={link} onChange={(e) => setLink(e.target.value)} />
      </div>

      <div className="group">
        <label className="label" htmlFor="email">
          Or your work email
        </label>
        <input id="email" className="input" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label is-next" htmlFor="short">
          and the code
        </label>
        <input id="short" className="input is-code" type="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="HQ7RT-M4KWA" value={short} onChange={(e) => setShort(e.target.value)} />
      </div>

      <div className="group">
        {says && (
          <p className="says is-before" role="alert">
            {says}
          </p>
        )}
        <button type="submit" className="action" disabled={busy}>
          {busy ? "Signing in" : "Sign in"}
        </button>
        <button type="button" className="action is-quiet" disabled={busy} onClick={() => void open(null)}>
          Open without an invitation
        </button>
        <p className="hint">For a phone that is already signed in to this server.</p>
      </div>
    </form>
  );
}

/** only where there is no native side (the simulator): on the phone, the server's page has the webview by now */
function Opened({ server, onBack }: { server: Known; onBack: () => void }) {
  return (
    <div className="screen">
      <ServerFace server={server} onChange={onBack} />
      <header className="intro">
        <h1 className="title">Foundation opens here on the phone</h1>
        <p className="lead">The simulator has no phone webview, so the server's page did not open and no invitation was used.</p>
      </header>
    </div>
  );
}

function Code() {
  return (
    <div className="screen">
      <header className="intro">
        <h1 className="title">Code</h1>
        <p className="lead">Code sessions answer only at the server's computer, so this phone cannot start or steer one.</p>
      </header>
    </div>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>(startTab);
  /** null until the native side has said whether the webview just came back from a server */
  const [stage, setStage] = useState<Stage | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const keyboard = useKeyboard();

  useEffect(() => {
    void native.returned().then(async (r) => {
      // a sign-in the server refused comes back to Sign in, with the server's words
      const again = r?.says ? await check(r.address) : null;
      if (again?.state === "ok") setStage({ at: "sign-in", server: again.server, refused: r!.says });
      else setStage({ at: "connect", start: r?.address ?? "" });
    });
  }, []);

  const open = async (server: Known, invitation: Invitation | null): Promise<string | null> => {
    // asked again at the last moment: once the webview leaves, a server that is gone is a blank page
    const now = await check(server.origin);
    if (now.state !== "ok") return now.state === "refused" ? now.says : null;
    if (!native.opens) {
      setStage({ at: "open", server });
      return null;
    }
    try {
      await native.open(server.origin, invitation);
      return null;
    } catch {
      return "This phone could not open the server's page.";
    }
  };

  if (!stage) return <div className="shell" />;
  const toConnect = (server: Known) => setStage({ at: "connect", start: server.origin });

  return (
    <div className="shell" style={{ ["--keyboard" as string]: `${keyboard}px` }} data-keyboard={keyboard > 0 || undefined}>
      <main className="stage" role="tabpanel" aria-label={tab === "code" ? "Code" : tab === "send" ? "Send" : tab === "vault" ? "Vault" : "Foundation"}>
        {tab === "code" ? (
          <Code />
        ) : tab === "send" ? (
          <Send />
        ) : tab === "vault" ? (
          <Vault />
        ) : stage.at === "connect" ? (
          <Connect
            start={stage.start}
            onServer={(server, c) => {
              setCode(c);
              setStage({ at: "sign-in", server, refused: null });
            }}
          />
        ) : stage.at === "sign-in" ? (
          <SignIn server={stage.server} code={code} refused={stage.refused} onChange={() => toConnect(stage.server)} onOpen={(invitation) => open(stage.server, invitation)} />
        ) : (
          <Opened server={stage.server} onBack={() => toConnect(stage.server)} />
        )}
      </main>
      <nav className="tabs" role="tablist" aria-label="Foundation on this phone">
        <button type="button" role="tab" className="tab" aria-selected={tab === "foundation"} onClick={() => setTab("foundation")}>
          Foundation
        </button>
        <button type="button" role="tab" className="tab" aria-selected={tab === "send"} onClick={() => setTab("send")}>
          Send
        </button>
        <button type="button" role="tab" className="tab" aria-selected={tab === "vault"} onClick={() => setTab("vault")}>
          Vault
        </button>
        <button type="button" role="tab" className="tab" aria-selected={tab === "code"} onClick={() => setTab("code")}>
          Code
        </button>
      </nav>
    </div>
  );
}
