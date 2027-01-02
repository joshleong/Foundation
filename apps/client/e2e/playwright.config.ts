/**
 * End-to-end checks in a real browser: two people on one board, sections
 * moved and split without visual faults, and a frame-time trace. Runs its own
 * server on a fresh data folder (:4430) and its own client (:1450), so it
 * never touches the dev board or another session's servers.
 *
 *   npm run e2e -w @foundation/client
 */

import { defineConfig } from "@playwright/test";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { standinLauncher } from "../../server/test/t3-standin.ts";

const data = mkdtempSync(join(tmpdir(), "foundation-e2e-"));
// the plan the checks move cards on is a copy (plan-grid.spec.ts): docs/plan.json is never written by a check
copyFileSync(new URL("../../../docs/plan.json", import.meta.url), join(data, "plan.json"));
// Ports can move: Windows (Hyper-V/WSL) reserves blocks of the dynamic range at
// boot, and on some machines that range starts at 1024 (SPEC §7).
const SERVER_PORT = process.env.E2E_SERVER_PORT ?? "4430";
const CLIENT_PORT = process.env.E2E_CLIENT_PORT ?? "1450";
const SLACK_PORT = process.env.E2E_SLACK_PORT ?? "4440";
const MESHY_PORT = process.env.E2E_MESHY_PORT ?? "4445";
// a stand-in Anthropic (server/test/anthropic-standin.ts): the API-key way runs end to end (agent-setup.spec.ts)
const ANTHROPIC_PORT = process.env.E2E_ANTHROPIC_PORT ?? String(Number(SERVER_PORT) + 7);
process.env.E2E_ANTHROPIC_PORT = ANTHROPIC_PORT;
process.env.E2E_MESHY_PORT = MESHY_PORT;
// what would leave to wake a device or as an email goes here instead (reach.spec.ts listens; nothing else ever does)
const REACH_PORT = process.env.E2E_REACH_PORT ?? String(Number(SERVER_PORT) + 8);
process.env.E2E_REACH_PORT = REACH_PORT;
// a stand-in for Google's image model (server/test/google-standin.mjs): asking for a picture runs end to end, unpaid (vector-paint.spec.ts)
const GOOGLE_PORT = process.env.E2E_GOOGLE_PORT ?? String(Number(SERVER_PORT) + 9);
process.env.E2E_GOOGLE_PORT = GOOGLE_PORT;
process.env.E2E_CLIENT_PORT = CLIENT_PORT;
// the stand-in Slack also serves the stand-in live app (helpers.ts FRAME): on its own origin, not Foundation's
process.env.E2E_SLACK_PORT = SLACK_PORT;
// the example app that speaks the bridge (examples/stock-count), on its own origin (app-bridge.spec.ts)
const APP_PORT = process.env.E2E_APP_PORT ?? "4452";
process.env.E2E_APP_PORT = APP_PORT;
export const CLIENT = `http://localhost:${CLIENT_PORT}`;

export default defineConfig({
  testDir: ".",
  // the flowform checks need real flowform-servers and the Rust harness: they run under their own config
  testIgnore: "flowform/**",
  outputDir: "../../../docs/evidence/e2e-results",
  timeout: 90_000,
  workers: 1, // one board, one server: tests take turns
  reporter: [["list"]],
  use: {
    baseURL: CLIENT,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    actionTimeout: 10_000,
    // the checks' own calls (context.request) sign in by cookie like the page does, and say they come from the
    // client's page as the browser would: the server refuses a cookie change from any other page (origins.ts)
    extraHTTPHeaders: { origin: CLIENT },
  },
  webServer: [
    {
      command: `node slack-standin.mjs ${SLACK_PORT}`,
      cwd: ".",
      url: `http://127.0.0.1:${SLACK_PORT}/auth.test`,
      reuseExistingServer: false,
      timeout: 180_000,
      ignoreHTTPSErrors: true,
    },
    {
      // the example app, as a person would run it: its page, its manifest and its own counts
      command: `node ../../../examples/stock-count/serve.mjs ${APP_PORT}`,
      cwd: ".",
      url: `http://127.0.0.1:${APP_PORT}/.well-known/foundation.json`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      // a stand-in Meshy (e2e/meshy-standin.mjs): the character pipeline runs end to end and nothing is charged
      command: `node meshy-standin.mjs ${MESHY_PORT}`,
      cwd: ".",
      url: `http://127.0.0.1:${MESHY_PORT}/_sent`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `npx tsx e2e/anthropic-standin-serve.ts ${ANTHROPIC_PORT}`,
      cwd: "..",
      url: `http://127.0.0.1:${ANTHROPIC_PORT}/_seen`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `node test/google-standin.mjs ${GOOGLE_PORT}`,
      cwd: "../../server",
      url: `http://127.0.0.1:${GOOGLE_PORT}/_seen`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `npx tsx src/index.ts`,
      cwd: "../../server",
      env: {
        FOUNDATION_PORT: SERVER_PORT,
        // this computer's .env is not read: its allowlist would refuse the checks' people, and its keys are real
        FOUNDATION_DOTENV: "0",
        FOUNDATION_DATA_DIR: data,
        FOUNDATION_CLIENT_URL: CLIENT,
        FOUNDATION_ADMIN_EMAILS: "admin@normal.dev",
        // super admins set the company's goals and assign todos (today.ts)
        FOUNDATION_SUPER_ADMIN_EMAILS: "gale@normal.dev,admin@normal.dev,kai@normal.dev",
        FOUNDATION_DEV_LOGIN: "1",
        // the plan is the data folder's copy, and no gh is reachable: a check never writes docs/plan.json or reaches GitHub
        FOUNDATION_PLAN_FILE: join(data, "plan.json"),
        FOUNDATION_GH: join(data, "no-gh"),
        // the Browser tool opens on an empty tab here: a check never opens the real HyperForm
        FOUNDATION_BROWSER_HOME: "about:blank",
        // DeployForm here is a stand-in page (slack-standin.mjs): a check never opens the real one (pages.spec.ts)
        DEPLOYFORM_URL: `http://127.0.0.1:${SLACK_PORT}/e2e/page.html`,
        // a stand-in Slack (e2e/slack-standin.mjs); no agent runtime, so a check never spends an agent turn
        FOUNDATION_TEST_REACH_URL: `http://127.0.0.1:${REACH_PORT}`,
        RESEND_API_KEY: "re_e2e_standin_0000",
        REACH_MAIL_FROM: "chat@example.com",
        SLACK_API_BASE: `http://127.0.0.1:${SLACK_PORT}`,
        SLACK_USER_TOKEN: "xoxp-standin",
        SLACK_BOT_TOKEN: "xoxb-standin",
        // ChatForm's Slack bridge reads linked channels this often here (chatform-slack.spec.ts), and Google's consent
        // and Gmail are the stand-in's too: a check never reaches the real ones (the OAuth client is set in the wizard)
        FOUNDATION_SLACK_BRIDGE_POLL_MS: "1200",
        GOOGLE_ACCOUNTS_BASE: `http://127.0.0.1:${SLACK_PORT}/accounts`,
        GOOGLE_OAUTH_BASE: `http://127.0.0.1:${SLACK_PORT}/oauth`,
        GMAIL_API_BASE: `http://127.0.0.1:${SLACK_PORT}/google`,
        MESHY_API_BASE: `http://127.0.0.1:${MESHY_PORT}`,
        MESHY_API_KEY: "msy-standin",
        // the checks make their own characters: no starter set (E2E_STARTER names a folder to bring one in)
        FOUNDATION_STARTER_DIR: process.env.E2E_STARTER ?? "",
        // Foundation's avatars never push from a check: off, unless E2E_AVATARS_REPO names a throwaway checkout
        FOUNDATION_AVATARS_REPO: process.env.E2E_AVATARS_REPO ?? "",
        FOUNDATION_MESHY_POLL_MS: "250",
        FOUNDATION_CLAUDE_CLI: "/nonexistent/claude",
        // the crew's agents run a fixed playbook through the real board tools (no model, nothing spent)
        FOUNDATION_AGENT_SCRIPT: "1",
        FOUNDATION_SCRIPT_STEP_MS: "450",
        // never the real Vision Code: hand-offs here fail to start, and say why
        T3_CLI: "/nonexistent/t3",
        T3_URL: "http://127.0.0.1:9",
        T3CODE_HOME: "/nonexistent/t3home",
        // Foundation's own T3 (the agents pane) is a stand-in that speaks T3's start, sign-in and streams; no model runs
        // (its settings ride in its launcher: T3 is started with the allowlisted environment only, never the server's)
        // and it uses its pass to the board once, as an agent would (a note in the section it was sent to)
        FOUNDATION_T3_CLI: standinLauncher(data, { T3_STANDIN_DIR: data, T3_STANDIN_FINISH_MS: "6000", T3_STANDIN_USE_TOOLS: "1", T3_STANDIN_WORK: "1", T3_STANDIN_WORK_MS: "350" }),
        FOUNDATION_T3_PORT: process.env.E2E_T3_PORT ?? "15790",
        ANTHROPIC_API_KEY: "",
        // Vision's tools (form-tools.spec.ts): a stand-in runner, unless E2E_VISION=1 runs Vision's own (FOUNDATION_SIBLINGS names where it is)
        FOUNDATION_FORM_TOOL_RUNNER: process.env.E2E_VISION ? "" : fileURLToPath(new URL("../../server/test/formtool-standin.mjs", import.meta.url)),
        // Anthropic here is the stand-in: a key checked or a model list read never leaves this computer
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${ANTHROPIC_PORT}`,
        FOUNDATION_VENDOR_BASE_GEMINI: `http://127.0.0.1:${GOOGLE_PORT}/v1beta`,
      },
      url: `http://127.0.0.1:${SERVER_PORT}/api/me`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      // E2E_BUILD=1: the production build (what the packaged app ships), with the test page beside it
      command: process.env.E2E_BUILD
        ? `npx vite build && node -e "require('fs').cpSync('e2e/frame.html','dist/e2e/frame.html')" && npx vite preview --port ${CLIENT_PORT} --strictPort`
        : `npx vite --port ${CLIENT_PORT} --strictPort`,
      cwd: "..",
      env: { FOUNDATION_SERVER_URL: `http://127.0.0.1:${SERVER_PORT}`, ...(process.env.E2E_BUILD ? { VITE_E2E_HOOKS: "1" } : {}) },
      url: CLIENT,
      reuseExistingServer: false,
      timeout: process.env.E2E_BUILD ? 240_000 : 180_000,
    },
  ],
});
