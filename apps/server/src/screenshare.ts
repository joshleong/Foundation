/**
 * Sharing this computer's own screen to the tailnet (2026-12-07, Josh: "have Foundation set up all the things it
 * needs, as well as control in the app to setup this as a remote client for another foundation client at home to
 * access"). The other half of tailnet.ts: that file opens a peer's screen in a card; this one makes the computer the
 * server runs on a peer that can be opened, so a Foundation at home shows it from a Tailnet · Remote card.
 *
 * On Windows the screen is served by TigerVNC's server (a third-party program, until Foundation has its own: plan
 * card own-screen-server). One press in Settings → Remote does what the by-hand steps say: installs it if it is
 * missing, lets only tailnet addresses in (the server's own access list and a firewall rule), starts it with
 * Windows, and opens TigerVNC's own window for the password.
 *
 * What keeps it honest:
 *  - it starts only by an admin's own press at this computer (network.ts keeps /api/tailnet/ to the server's
 *    computer), and Windows asks that person again before anything is changed (the UAC prompt is not skipped);
 *  - the installer is one pinned file: its SHA-256 is checked here when fetched and again, with its signature, by
 *    the elevated script on a copy only an admin can write, just before it runs;
 *  - the password is typed into TigerVNC's own window: Foundation never sees, stores or logs it;
 *  - sharing is "ready" only when the screen greets on the tailnet address, does not greet on loopback (so the
 *    access list is in force) and the firewall rule names the tailnet range;
 *  - every setup is audited by name.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isIPv4 } from "node:net";
import type { UserInfo } from "@foundation/protocol";
import { audit } from "./audit.ts";
import { childOptions, execFileChild } from "./child.ts";
import { HttpError } from "./http.ts";
import { greeting, knock, readTailnet, SCREEN_PORT } from "./tailnet.ts";

/** the one installer Foundation will run: TigerVNC's Windows server, from the project's own SourceForge folder */
export const TIGERVNC = {
  version: "1.16.0",
  file: "tigervnc64-winvnc-1.16.0.exe",
  url: "https://sourceforge.net/projects/tigervnc/files/stable/1.16.0/tigervnc64-winvnc-1.16.0.exe/download",
  sha256: "97184f661dfdda649edd59a6fdb6a782096ba45a42d3c42e458540e6cd95f719",
  bytes: 7_022_736,
} as const;

export const SHARE_RULE = "TigerVNC server (tailnet only)";
const SERVICE = "TigerVNC";
/** Tailscale's ranges, as TigerVNC's access list and the firewall rule take them */
const TAILNET_V4 = "100.64.0.0/10";
const TAILNET_V6 = "fd7a:115c:a1e0::/48";

export type ShareState = "unsupported" | "no-tailnet" | "missing" | "stopped" | "exposed" | "blocked" | "ready";
export interface ShareSetup {
  state: "idle" | "fetching" | "asking" | "done" | "cancelled" | "failed";
  detail?: string;
  /** what the elevated script found when it finished; Foundation can't read it otherwise */
  password?: "set" | "missing";
  at?: number;
}
export interface ScreenShare {
  state: ShareState;
  note: string;
  /** this computer's name on the tailnet: what to pick on the card at home */
  name?: string;
  setup: ShareSetup;
}

/** what was seen of this computer, before any judgement */
export interface ShareFacts {
  platform: NodeJS.Platform;
  tailnetIp?: string;
  tailnetNote?: string;
  installed: boolean;
  running: boolean;
  greetsTailnet: boolean;
  greetsLoopback: boolean;
  rule: boolean;
  /** this computer's name on the tailnet */
  name?: string;
}

/** the facts as one state, first failing check wins */
export function shareState(f: ShareFacts): { state: ShareState; note: string } {
  if (f.platform !== "win32") return { state: "unsupported", note: "Foundation sets up a Windows computer. On this one, follow the steps below." };
  if (!f.tailnetIp) return { state: "no-tailnet", note: f.tailnetNote ?? "This computer isn't on the tailnet. Install Tailscale and sign in, then look again." };
  if (!f.installed) return { state: "missing", note: "No screen server is installed. Set up installs TigerVNC's server and lets only the tailnet in." };
  if (!f.running || !f.greetsTailnet) return { state: "stopped", note: "TigerVNC's server is installed but isn't answering on the tailnet. Set up starts it." };
  if (f.greetsLoopback) return { state: "exposed", note: "The screen answers computers outside the tailnet. Set up limits it to tailnet addresses." };
  if (!f.rule) return { state: "blocked", note: "Windows Firewall has no rule letting the tailnet reach the screen. Set up adds it." };
  return { state: "ready", note: "Ready: the screen answers tailnet computers only." };
}

/** Tests replace these; production asks Windows and the network. */
export const shareIo = {
  platform: (): NodeJS.Platform => process.platform,
  serverExe: () => join(process.env.ProgramFiles ?? "C:\\Program Files", "TigerVNC server", "winvnc4.exe"),
  exists: (p: string) => existsSync(p),
  /** a Windows tool's output, "" when it fails */
  ask: (cmd: string, args: string[]) =>
    new Promise<string>((resolve) => {
      // no extras: sc and netsh need nothing of the server's environment
      execFileChild(cmd, args, childOptions({ extras: [] }, { windowsHide: true, timeout: 8000 }), (error, out) => resolve(error ? "" : String(out)));
    }),
  greeting,
  knock,
  /** the pinned installer's bytes */
  fetch: async (url: string): Promise<Buffer> => {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`The download answered ${res.status}.`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > TIGERVNC.bytes * 2) throw new Error("The download is not the size Foundation expects.");
    return Buffer.from(await res.arrayBuffer());
  },
  /** run a script as an admin: Windows asks the person at this computer. Resolves with the script's exit code, 1223 when they say no */
  elevate: (script: string) =>
    new Promise<number>((resolve) => {
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      const outer = `try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile','-EncodedCommand','${encoded}'; $p.WaitForExit(); exit $p.ExitCode } catch { exit 1223 }`;
      // no extras: the script names every path it uses
      const child = execFileChild("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", outer], childOptions({ extras: [] }, { windowsHide: true, timeout: 15 * 60_000 }), (error) =>
        resolve(error ? (typeof (error as { code?: unknown }).code === "number" ? ((error as { code: number }).code) : 1) : 0),
      );
      child.on?.("error", () => resolve(1));
    }),
  workDir: () => join(tmpdir(), "foundation-screenshare"),
  now: () => Date.now(),
};

let setup: ShareSetup = { state: "idle" };
let lastRequest = "";
const busy = () => setup.state === "fetching" || setup.state === "asking";
/** for tests */
export function resetShare() {
  setup = { state: "idle" };
  lastRequest = "";
}

async function facts(): Promise<ShareFacts> {
  const platform = shareIo.platform();
  if (platform !== "win32") return { platform, installed: false, running: false, greetsTailnet: false, greetsLoopback: false, rule: false };
  const net = await readTailnet();
  const tailnetIp = net.self?.ips.find(isIPv4) ?? net.self?.ips[0];
  const installed = shareIo.exists(shareIo.serverExe());
  const [service, rule, onTailnet, onLoopback] = await Promise.all([
    installed ? shareIo.ask("sc.exe", ["query", SERVICE]) : "",
    shareIo.ask("netsh.exe", ["advfirewall", "firewall", "show", "rule", `name=${SHARE_RULE}`]),
    tailnetIp ? shareIo.knock(tailnetIp, SCREEN_PORT, 1500) : "closed",
    shareIo.greeting("127.0.0.1", SCREEN_PORT, 1500),
  ]);
  return {
    platform,
    tailnetIp,
    tailnetNote: net.available ? undefined : net.note,
    installed,
    running: /\bRUNNING\b/.test(service),
    greetsTailnet: onTailnet === "vnc",
    greetsLoopback: onLoopback === "vnc",
    rule: rule.includes(TAILNET_V4),
    name: net.self?.name || undefined,
  };
}

export async function shareStatus(): Promise<ScreenShare> {
  const f = await facts();
  return { ...shareState(f), name: f.name, setup };
}

const ps = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** the elevated script: idempotent, and the only thing that changes this computer */
export function shareScript(o: { installer?: string; result: string; openPassword: boolean }): string {
  return `$ErrorActionPreference = 'Stop'
$r = @{ ok = $false; detail = ''; password = $false }
try {
  $dir = Join-Path $env:ProgramFiles 'TigerVNC server'
  $exe = Join-Path $dir 'winvnc4.exe'
  if (-not (Test-Path -LiteralPath $exe)) {
    $installer = ${ps(o.installer ?? "")}
    if (-not $installer) { throw 'TigerVNC''s server is not installed and no installer was fetched.' }
    $safe = Join-Path $env:SystemRoot ('Temp\\foundation-tigervnc-' + [guid]::NewGuid().ToString('N') + '.exe')
    Copy-Item -LiteralPath $installer -Destination $safe
    try {
      if ((Get-FileHash -LiteralPath $safe -Algorithm SHA256).Hash -ne ${ps(TIGERVNC.sha256)}) { throw 'The installer is not the file Foundation expects.' }
      if ((Get-AuthenticodeSignature -LiteralPath $safe).Status -ne 'Valid') { throw 'The installer''s signature is not valid.' }
      $p = Start-Process -FilePath $safe -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/TASKS="installservice"' -PassThru
      $p.WaitForExit()
      if ($p.ExitCode -ne 0) { throw "TigerVNC's installer ended with code $($p.ExitCode)." }
    } finally { Remove-Item -LiteralPath $safe -Force -ErrorAction SilentlyContinue }
  }
  if (-not (Get-Service ${ps(SERVICE)} -ErrorAction SilentlyContinue)) {
    $p = Start-Process -FilePath $exe -ArgumentList '-register' -PassThru -WindowStyle Hidden
    $p.WaitForExit()
  }
  $key = 'HKLM:\\SOFTWARE\\TigerVNC\\WinVNC4'
  if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
  Set-ItemProperty $key -Name SecurityTypes -Value 'VncAuth'
  Set-ItemProperty $key -Name Hosts -Value ${ps(`+${TAILNET_V4},+${TAILNET_V6},-`)}
  Set-ItemProperty $key -Name PortNumber -Value ${SCREEN_PORT} -Type DWord
  Get-NetFirewallRule -DisplayName ${ps(SHARE_RULE)} -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName ${ps(SHARE_RULE)} -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${SCREEN_PORT} -Program $exe -RemoteAddress ${ps(TAILNET_V4)},${ps(TAILNET_V6)} -Profile Any | Out-Null
  Set-Service ${ps(SERVICE)} -StartupType Automatic
  Restart-Service ${ps(SERVICE)} -Force
  $r.password = $null -ne (Get-ItemProperty $key -Name Password -ErrorAction SilentlyContinue)
  if (${o.openPassword ? "$true" : "$false"} -or -not $r.password) { Start-Process -FilePath (Join-Path $dir 'vncconfig.exe') -ArgumentList '-service' }
  $r.ok = $true
} catch { $r.detail = "$($_.Exception.Message)" }
$r | ConvertTo-Json -Compress | Set-Content -LiteralPath ${ps(o.result)} -Encoding UTF8
if ($r.ok) { exit 0 } else { exit 1 }
`;
}

const ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

/**
 * An admin's press: set this computer's screen sharing up (or, step "password", open TigerVNC's password window
 * again). Returns at once; the page reads GET /api/tailnet/share while Windows asks and the script runs.
 */
export async function setUpShare(body: Record<string, unknown>, who: UserInfo): Promise<ScreenShare> {
  if (who.role !== "admin") throw new HttpError(403, "Setting up this computer's screen sharing is for an admin.");
  if (typeof body.request_id !== "string" || !ID_RE.test(body.request_id)) throw new HttpError(400, "request_id is required");
  if (shareIo.platform() !== "win32") throw new HttpError(400, "Foundation sets up a Windows computer. On this one, follow the steps.");
  if (body.request_id === lastRequest || busy()) return shareStatus();
  lastRequest = body.request_id;
  const step = body.step === "password" ? "password" : "setup";
  const needsInstaller = !shareIo.exists(shareIo.serverExe());
  setup = { state: needsInstaller ? "fetching" : "asking", detail: needsInstaller ? `Fetching TigerVNC's server ${TIGERVNC.version}…` : "Windows is asking for an admin's OK.", at: shareIo.now() };
  const record = (result: "ok" | "error" | null, reason?: string) =>
    audit({ actor_kind: "person", actor_id: who.id, actor_name: who.name, door: "route", action: `screenshare.${step}`, target: SERVICE, provenance: "external", service: "tigervnc", decision: "allowed", approved_by: who.id, result, reason, args: { installs: needsInstaller, version: TIGERVNC.version } });
  record(null);
  void run(step, needsInstaller).then(
    () => record(setup.state === "done" ? "ok" : "error", setup.state === "done" ? undefined : setup.detail),
    (e: Error) => {
      setup = { state: "failed", detail: e.message.slice(0, 300), at: shareIo.now() };
      record("error", setup.detail);
    },
  );
  return shareStatus();
}

async function run(step: "setup" | "password", needsInstaller: boolean) {
  const dir = join(shareIo.workDir(), randomUUID());
  mkdirSync(dir, { recursive: true });
  try {
    let installer: string | undefined;
    if (needsInstaller) {
      const bytes = await shareIo.fetch(TIGERVNC.url);
      if (createHash("sha256").update(bytes).digest("hex") !== TIGERVNC.sha256) throw new Error("The download is not the TigerVNC installer Foundation expects, so it was not run.");
      installer = join(dir, TIGERVNC.file);
      writeFileSync(installer, bytes);
      setup = { state: "asking", detail: "Windows is asking for an admin's OK.", at: shareIo.now() };
    }
    const result = join(dir, "result.json");
    const code = await shareIo.elevate(shareScript({ installer, result, openPassword: step === "password" }));
    if (code === 1223) {
      setup = { state: "cancelled", detail: "Windows' admin prompt was declined, so nothing was changed.", at: shareIo.now() };
      return;
    }
    let r: { ok?: boolean; detail?: string; password?: boolean } = {};
    try {
      r = JSON.parse(readFileSync(result, "utf8").replace(/^\uFEFF/, ""));
    } catch {
      /* no result: the script didn't finish */
    }
    if (!r.ok) {
      setup = { state: "failed", detail: String(r.detail || `The setup ended with code ${code}.`).slice(0, 300), at: shareIo.now() };
      return;
    }
    const password = r.password ? "set" : "missing";
    setup = {
      state: "done",
      password,
      detail: password === "set" && step === "setup" ? "Set up. A password is already stored." : "TigerVNC's window is open: on Authentication, press Configure and type the password a card will ask for.",
      at: shareIo.now(),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
