# Create a verification skill

Use when a project has no scripted way to drive its real app and prove behaviour: `/jstack create a verification skill`, "make a control skill for this repo", or when **Prove It Works** (`principles/prove-it-works.md`) keeps ending in "not checked on the real app". It generates a project-local skill, `.claude/skills/verify-<app>/`, that drives the app the way a person does, in any language, framework or platform. Once it exists, it is "the way `project.md` says to drive the app" for that repository.

Every serious project needs a scripted way to drive the real app and prove behaviour: launch it, exercise a feature the way a person would, and capture evidence. This skill generates that as a project-local skill tailored to the repository. You write the generator's output for the next agent, not for a person: it will be read cold, mid-task, by an agent that has never seen the app.

## 1. Interview the repository, not the person

Answer these from the codebase, `project.md` and the repository's rules, and only ask the person what you cannot observe:

- **Surface:** what does a person actually touch? A web UI, a desktop app (Tauri, Electron, native), a canvas or 3D viewport, a CLI or TUI, an API, a mobile app, a library? A repository can have several; pick the primary one and note the rest.
- **Run:** how does the app start locally? Prefer the repository's own documented dev command (package scripts, Makefile, README quickstart, a `.claude/launch.json`). Note ports, environment variables, seed data, auth.
- **Drive:** how can an agent interact with it programmatically? Existing harnesses first: Playwright or Cypress specs, end-to-end scripts, expect scripts, PTY helpers, curl-able endpoints, a debug port, a test hook the app already exposes. Only then pick a generic recipe, from what a Claude Code session has:
  - a web UI or a webview: the desktop app's browser pane (`preview_start` with the project's launch configuration, then its page-reading, clicking and screenshot tools), Claude in Chrome, or Playwright over the browser's DevTools port;
  - a desktop shell around a webview (Tauri on Windows uses WebView2, Electron uses Chromium): Playwright over its remote-debugging port, or the browser pane against the dev server for everything but the native window;
  - a native window with no DOM: the computer-use tools, with screenshots as the proof;
  - a CLI or TUI: a tmux or PTY harness, or plain `Bash` for a command that exits;
  - a service: plain HTTP.

  `harness.md` names these tools. Prefer a recipe that runs headless, so a hidden pane or a background agent can still drive it.
- **Observe:** what evidence can be captured? Screenshots, accessibility snapshots, terminal transcripts, response bodies, logs, exit codes, stored state (database rows, files on disk, the document the app saved).
- **Isolate:** can two instances run side by side (ports, data directories, browser profiles)? If not, say so in the generated skill: refusing to double-drive a shared instance beats corrupting the person's session. More than one session often works in the same repository, so a run that uses its own ports and data is the default.

If the checkout does not build or start as-is, fix that first (or report it precisely) before generating; a skill written against a broken base teaches wrong steps. When an irrelevant missing asset blocks startup (a static directory the API never serves, a sample config), the generated skill may create it, clearly marked as verification scaffolding, and remove it in cleanup.

## 2. Generate the skill

Write `.claude/skills/verify-<app>/SKILL.md` with YAML front matter (`name: verify-<app>` and a `description` that names the app, the surface, and when to reach for it; without front matter the skill never registers) and these sections, each grounded in what the interview actually found (no placeholders left):

- **Launch:** the exact command that starts the app for verification, and how to tell it is ready (a log line, a prompt). Launch must reach a usable state from an empty data directory, including any migrations and seed data. Ready means usable, not just that a process answers. A database health check can pass while its init scripts are still running. Include teardown. For a short-lived CLI or TUI there is no server to keep alive: launch means build the binary (or install dependencies) once, then start each drive in its own isolated PTY or tmux session.
- **Doctor:** one read-only check that answers "is this instance worth driving?": process up, right version or build, port owned by us, auth valid. An agent runs this first whenever anything looks off.
- **Drive:** the harness recipe with real selectors and commands from this repository, not examples. Prefer stable handles (ARIA roles and labels, data attributes, prompt strings, route paths) over coordinates and tab order. For a canvas or 3D viewport with no DOM inside it, drive through the app's own command or test hook where one exists, and read the result from stored state, not from pixels alone.
- **Evidence:** what to capture for a proof and where it goes (the evidence folder `project.md` names, when it names one). State the proof standards: exercise the real user path, not internal setters or test-only endpoints; capture the action and the resulting state, not just the final screen; verify side effects (files written, rows inserted, messages sent) alongside what is visible; mocks only where a production boundary already isolates the external system. When the safe path is a dry-run or test mode, verify what it actually skips by observing (files, network, git refs) rather than trusting its name: some dry-runs still touch the network or open a browser. Say which surface each proof is from (browser, native window, real device).
- **Cleanup:** how to tear down instances the run created. Never kill by process name; kill what you started, by the process id or port you recorded. Cleanup removes instances and scratch state, never the evidence: proof artifacts survive the teardown, in a location the skill names.
- **Helpers:** any script the skill ships is executable and its invocation is shown in the skill body. A helper the reader has to reverse-engineer is not a helper.

## 3. Seed the feature map

Create `.claude/skills/verify-<app>/features/README.md` plus one file per user-facing feature you can identify (aim for the top 3 to 5 to start, from routes, commands, menus, panels or docs). Follow the shape in [`feature-map-example/`](feature-map-example/README.md), with a README index and one file per feature. Each file answers, from the person's point of view: what the feature is, how to reach it, how to drive it with the harness, and what observable end state proves it works. The four H2s are `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, and `Gotchas`. If the seed data lacks a precondition that a journey needs, the journey reports a failure and the reason goes in that feature's `Gotchas`. Never weaken the journey to make it pass. The map is the repository's maintained verification source; a proof that drives one convenient entry point is incomplete when the map lists others.

## 4. Prove the generated skill before handing it over

Run its own instructions end to end once: launch, doctor, drive ONE mapped feature (one is enough; the map exists so later runs can cover the rest), capture evidence, clean up. After cleanup, confirm the evidence still exists at the named location: a cleanup that eats the proof fails this step. Fix what fails, and run the generated cleanup after every failed iteration too, so broken attempts do not strand processes and ports. A generated skill that was never executed is a draft, not a deliverable. If you proved it in a stand-in for the real target (a container in place of a fresh VM, a local stack in place of a remote one, the browser edition in place of the desktop window), list every setup step the stand-in did that the target will not. Those steps stay unverified until a run on the real target covers them.

## 5. Offer the maintenance loop

Point the person at **maintain-verification-skill** (`skills/maintain-verification-skill.md`) for keeping the map honest as the app changes. Suggest a cadence only if they ask. If `project.md` does not yet name this skill as the way to drive the app, say so: the line belongs in the jstack source's `projects/<app>.md`.

Source: adapted from pstack skills/create-verification-skill, MIT; changed for jstack.
