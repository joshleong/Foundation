# Help

Use when someone asks how to use jstack: how to set it up, how to start a task, which playbook, skill, principle or design chapter fits a situation, why a run went wrong, or how to make jstack their own: `/jstack help <question>`. Answer the question and hand them a prompt they can send; do not start the work.

Answer the person's question about jstack, hand them a prompt they can send, and name the file the answer came from. For a help question, do not start the work. The person asked how, and a jstack run spends real tokens, so let them send the prompt.

A message that asks for work, such as "use jstack to fix this bug", is not a help question. Read `SKILL.md`, do the work under it, and say once that each new task starts best with `/jstack`.

This file maps questions to the playbooks, skills, principles and design chapters that hold the answers. Those files own the details. Read the file you route to before you quote it, and trust it when it disagrees with this map. Paths here are relative to the installed jstack folder, `.claude/skills/jstack/` in the repository, which the person can open. The guide (ten chapters) and the long introduction (`README.md`) live in the jstack source, not in the installed folder; `project.md` says where the source is.

## Find out what they need

Infer the need from the message and the conversation. A named situation, such as "which skill reviews a PR?" or "how do I get a panel redesigned?", goes straight to its section. If the need is still unclear, ask one multiple-choice question (the session's question tool, `AskUserQuestion` when it is offered) with these options, then answer only the section they pick:

- Get set up
- Start a task with `/jstack`
- Pick a playbook, skill or principle for a situation
- Design work: how something looks, reads or moves
- Fix a run that went wrong
- Make jstack my own

Check the state that changes the answer, and mention it only when it does:

- No `project.md` in the installed folder means jstack was not installed for this repository, or was copied by hand. Every gate and record the playbooks name comes from `project.md`, so say so first.
- No `~/.claude/rules/jstack-models.md` means **setup** (`skills/setup.md`) has not run for this person, so every role uses its default model.
- No `verify-*` skill, and no way to drive the app named in `project.md`, means agents have no scripted way to drive the app. Mention **create-verification-skill** (`skills/create-verification-skill/README.md`) when the question is about proving a change works.
- No formal verification skill in the project means no property is checked past what tests reach. Mention **create-formal-verification-skill** (`skills/create-formal-verification-skill.md`) when the question is about a race, an invariant, two people editing one thing, a retry, or another case tests rarely hit. When one exists and the code it covers changed after the commit it records as last in sync, mention **maintain-formal-verification-skill** (`skills/maintain-formal-verification-skill.md`) if the question touches that code.

When the model rule is missing and it matters, ask whether the person wants to pick a model for each role and a reasoning budget now. It matters when the person is new, the question is about setup or cost, or the answer depends on which models run. Ask at most once per session. If the need is also unclear, ask both questions together. Offer two choices:

- Now: give them `/jstack setup` to type, and answer their question too.
- Later: answer their question, and add one line saying every role keeps its default model until they run `/jstack setup`.

## Get set up

1. jstack is installed into each repository from the jstack source by its installer, which writes `.claude/skills/jstack/` with this repository's `project.md` and a `VERSION` file. It is not a plugin and is never edited in place: a change goes to the source and is installed again. If the folder is missing or `VERSION` says it is behind, the fix is a fresh install from the source, which the person commits in the repository.
2. Run `/jstack setup` (**setup**). It asks for a reasoning budget, maps a model to each role, and writes `~/.claude/rules/jstack-models.md`. The rule applies to new sessions. Then it offers once each to generate a verification skill and a formal verification skill for the project, unless the project already has one.
3. Start a real task with `/jstack`, a goal, and a check that can pass or fail.

Installing changes nothing until someone invokes `/jstack` or asks for work the skill's description covers. Offer to word their first prompt with them, per `skills/help/prompting.md`.

If cost is the worry, say where the tokens go and how to spend fewer. jstack spends extra tokens on subagents and review panels. Rerun `/jstack setup` and pick a smaller budget, or set roles to `inherit-parent`, which runs them on the session's model. A shorter panel list runs fewer subagents, one for each entry, and a panel seat on the Codex or Gemini CLI runs only while that CLI is signed in. Fable runs only when the person names it. Read-only search runs on Sonnet. Save `/jstack` for work that needs rigour; a plain question needs no mode.

jstack runs on Claude Code and Codex. `harness.md` maps the tools and model choices to the current session. For recurring workflow decisions use `/jstack skillopt`. The optimizer runs in the source repository and stages suggestions separately.

## Start a task with `/jstack`

`/jstack` matches the task to a playbook, copies the playbook's steps into the session's task list, and runs the skills, principles and design chapters as the steps need them. A good prompt states the goal and how to tell it is done. It does not list skills, because a hand-written sequence tends to drop or reorder steps the playbook would keep. Read `skills/help/prompting.md` before you help word one.

How long `/jstack` stays on:

- Typing `/jstack` loads the skill into the session, and it stays in the conversation from then on, for every later turn.
- When the session is compacted or summarised, or in a new session, the skill's text may no longer be in view. Start the next task with `/jstack` again.
- Claude Code has no Custom Modes, so there is no setting that keeps it on across sessions. A personal mode skill (**automate-me**) is the nearest thing.
- Mid-session, "new task" makes jstack match a fresh playbook.

The subagents a playbook spawns are jstack workers: their prompt starts `Read <absolute path>/worker.md before anything else.` To get the same discipline from a subagent of your own, start its prompt the same way. Reviewer roles a subagent is started with are in `agents/`.

## Pick a playbook, skill or principle

The default answer is `/jstack`, which picks the playbook and runs the rest when its steps need them. Name a skill or playbook directly when the person wants more or less of something than the playbook gives. Read the file before you recommend it, and give one example prompt.

### Playbooks

A playbook is a step list inside `/jstack`, in `playbooks/<kebab-title>.md`. Describing the task picks one; naming it picks it directly.

| The work | Playbook |
|---|---|
| Behaviour a person can see changes: a new column, a panel, a command | **Feature** (`playbooks/feature.md`) |
| The same behaviour in less, simpler code | **Cleanup** (`playbooks/cleanup.md`) |
| A structural change with zero behaviour change | **Refactoring** (`playbooks/refactoring.md`) |
| How a surface looks, reads, handles or moves | **Design** (`playbooks/design.md`), with the design skill |
| CAD, mechanisms, physical engineering, simulation or rendering | **Model** (`playbooks/model.md`), with `model/` |
| "Make it better", with no target named | **Improve** (`playbooks/improve.md`), which picks one of the others |
| Something is broken | **Bug fix** (`playbooks/bug-fix.md`) |
| Understand a problem before any change | **Investigation** (`playbooks/investigation.md`) |
| Something is slow, with a number | **Perf issue** (`playbooks/perf-issue.md`) |
| Improve one measured thing against a target, one change and one measurement at a time | **Hillclimb** (`playbooks/hillclimb.md`) |
| Diagnose a live process by instrumenting it: a profile, a heap snapshot, a trace | **Runtime forensics** (`playbooks/runtime-forensics.md`) |
| Diagnose from a capture that already exists: a profile, trace or dump, read and not re-run | **Trace forensics** (`playbooks/trace-forensics.md`) |
| Try a few options in code before choosing | **Prototype** (`playbooks/prototype.md`) |
| Keep a surface pixel-identical through a migration, proved by image diff | **Visual parity** (`playbooks/visual-parity.md`) |
| Write or change a skill | **Authoring a skill** (`playbooks/authoring-a-skill.md`) |
| Test a skill or prompt change blind | **Eval** (`playbooks/eval.md`) |
| Improve jstack using recurring work and a held-out comparison | **SkillOpt** (`playbooks/skillopt.md`) |
| Drive one PR to merge-ready | **Babysit** (`playbooks/babysit.md`) |
| Land a stack of PRs | **Shipping** (`playbooks/shipping.md`) |
| Open a PR | **Opening a PR** (`playbooks/opening-a-pr.md`) |
| Drive one task to a finish condition unattended | **Autonomous run** (`playbooks/autonomous-run.md`) |
| Work a queue, merging each item | **Autopilot-full** (`playbooks/autopilot-full.md`) |
| Work a queue, stacking without merging | **Autopilot-stack** (`playbooks/autopilot-stack.md`) |
| Resume one specific session or branch | **Session pickup** (`playbooks/session-pickup.md`) |
| Stop in a state someone else can resume | **Pause safely** (`playbooks/pause-safely.md`) |
| A plan across phases or stacked PRs, without implementing it | **Multi-phase plan** (`playbooks/multi-phase-plan.md`) |
| Clear out stale worktrees and simulators safely | **Worktree cleanup** (`playbooks/worktree-cleanup.md`) |

A repository can add its own playbooks under `project/playbooks/`; `project.md` lists them, and they are routed the same way. Large, cross-cutting or unattended work, or a task no playbook fits, routes to **figure-it-out** (`skills/figure-it-out.md`).

These phrases inside `/jstack` name a playbook directly:

- "babysit this pr" or "check on pr 123" runs **Babysit**. It drives the PR to merge-ready and stops there. It does not merge unless the person says to merge, land or ship.
- "land the stack" runs **Shipping**. The phrase is the person's word to merge; `project.md` may require more.
- "take over this branch" runs **Session pickup**.
- "pause safely" runs **Pause safely**.
- "full autopilot on this queue" runs **Autopilot-full**. "autopilot, don't merge" runs **Autopilot-stack**.
- "run the eval playbook" runs **Eval**.

Pushing, merging, releasing, deleting data, messaging anyone and anything paid wait for the person's word in every playbook; reversible local work goes ahead.

### Skills

A skill is a file in `skills/`, run inside `/jstack`: type `/jstack` and name it, as in `/jstack teach me how the sync engine works`. The `/jstack` mode runs many of them on its own when a step needs them.

| The person wants to | Skill |
|---|---|
| Do any non-trivial task with rigour | `/jstack` itself (`SKILL.md`) |
| Check that the agent understood their goal and the problem before it starts | **in-your-own-words** (`skills/in-your-own-words.md`) |
| Get a prompt rewritten deeper, not bigger, before sending it: what a top professional would add, their raw material and methods, and an outside check. It returns the prompt and does not do the task | **sharpen** (`skills/sharpen.md`) |
| Learn the expert words for what they are building, including words borrowed from neighbouring fields, with every cited source checked, and get their description rewritten with them | **reframe** (`skills/reframe.md`) |
| Know how code works now, or where new code should live | **how** (`skills/how.md`) |
| Know why code is shaped this way, or where a number came from | **why** (`skills/why.md`) |
| Understand a change or subsystem, explained plainly | **teach** (`skills/teach.md`) |
| Catch up on their own recent work on a topic | **recall** (`skills/recall.md`) |
| Catch up on what changed in this session since their last message, in plain words and small visuals, with every item waiting on them listed and decidable from the reply alone | **ketchup** (`skills/ketchup.md`) |
| Catch up like ketchup, in a short subtitled video of slides, with the waiting calls as text under it | **ketchup-video** (`skills/ketchup-video.md`) |
| Know what a small diff could break outside itself | **blast-radius** (`skills/blast-radius.md`) |
| Settle types and module shape before code that crosses a function boundary | **architect** (`skills/architect.md`) |
| Find what stalls a user across screens or tools before redesigning | **workflow** (`skills/workflow.md`) |
| Get several attempts at one brief, merged into the best one | **arena** (`skills/arena.md`) |
| Run parallel checks over slices, or race workers | **swarm** (`skills/swarm.md`) |
| Have different models review a diff and try to break it | **interrogate** (`skills/interrogate.md`) |
| Fix a bug test-first when a cheap local test exists | **tdd** (`skills/tdd.md`) |
| Apply TypeScript rules to `.ts` or `.tsx` work | **typescript-best-practices** (`skills/typescript-best-practices/README.md`) |
| Strip comments before review, using a reviewer that did not write them | **no-comments** (`skills/no-comments.md`) |
| Clean machine-writing tells out of prose | **unslop** (`skills/unslop.md`) |
| Write docs, an RFC, a README, a PR description, or a commit message to a standard | **technical-writing** (`skills/technical-writing.md`) |
| Hear the last reply again in plain words | **bro** (`skills/bro.md`) |
| Give agents a scripted way to drive the app and prove behaviour | **create-verification-skill** (`skills/create-verification-skill/README.md`) |
| Bring a verification skill and its feature map back in line with the app | **maintain-verification-skill** (`skills/maintain-verification-skill.md`) |
| Formally verify a race, invariant, or other property that tests rarely reach | **create-formal-verification-skill** (`skills/create-formal-verification-skill.md`) |
| Bring a formal verification back in line after the code it covers changed, and learn whether a failure is drift or a bug | **maintain-formal-verification-skill** (`skills/maintain-formal-verification-skill.md`) |
| Show a TLA+ model or a Lean 4 proof as Mermaid charts, with the shortest path to each rule break or unproven gap | **statechart** (`skills/statechart/README.md`) |
| Vet a performance number before reporting or acting on it | **benchmark-checklist** (`skills/benchmark-checklist.md`) |
| Run a large or cross-cutting change, or one to review after stepping away | **figure-it-out** (`skills/figure-it-out.md`) |
| Keep a decision log during a run, and review it afterwards | **show-me-your-work** (`skills/show-me-your-work/README.md`) |
| Pick a model for each role and a reasoning budget | **setup** (`skills/setup.md`) |
| Turn their own working habits into a personal mode skill | **automate-me** (`skills/automate-me.md`) |
| Turn what a finished task taught into skill edits | **reflect** (`skills/reflect.md`) |
| Stop agents from repeating the same mistakes in this repository | **correct** (`skills/correct.md`) |
| Audit agent-facing prose, replace enforceable rules with code and checks, and prune the rest by blinded ablation | **no-prose** (`skills/no-prose.md`) |
| Build a page whose buttons wake an agent over a webhook | **make-bot-ui** (`skills/make-bot-ui.md`) |
| Find their way around jstack | **help** (this file) |

If a file in `skills/` is missing from the table, read its first paragraph and route by it. A skill kept as a folder has its text in `README.md`.

Close calls:

- **how** explains what the code does. **why** explains the reasons. **teach** runs one or both and explains the result plainly.
- **arena** gives every worker the same brief and merges the best parts. **swarm** splits work into slices or a race and returns one report.
- **interrogate** reviews the diff. **blast-radius** looks for breakage outside the diff and proves the one fact that makes the change safe.
- **recall** rebuilds context across recent sessions. **ketchup** covers only this session since the person's last message. Resuming one specific session or branch is the **Session pickup** playbook.
- **figure-it-out** designs one rigorous run. The **Autonomous run** playbook drives one task to a finish condition.
- **correct** starts from recurring agent mistakes and encodes fixes. **no-prose** audits existing docs, rules and skills top-down and deletes prose that fails blinded ablation.
- **Cleanup** keeps behaviour and shrinks code; **Refactoring** keeps behaviour and changes structure for a change to come. Both hold a pin of the current behaviour.
- **Design** decides how a surface looks and is shown on its specimen first; **Visual parity** makes it match a reference that is already decided.

Built into Claude Code, not part of jstack:

- `simplify` reviews a diff for reuse and simplification, and `code-review` for bugs. jstack's steps call `simplify` where pstack called `/deslop`; `code-review` can be an extra seat beside **interrogate**, never a replacement.
- `/loop` runs a prompt on an interval, and `schedule` runs a cloud agent on a timer. Give either a check that can pass or fail.
- Plan mode works alongside jstack.

### Principles

A principle is one rule in `principles/<kebab-title>.md` that the playbooks cite and the reply names when it changed a decision, such as **Prove It Works** (`principles/prove-it-works.md`) or **Subtract Before You Add** (`principles/subtract-before-you-add.md`). The person rarely invokes one. They steer with the name instead, as in "apply prove it works. show me the real output." List `principles/` for the current set and read the one that fits before you quote it.

## Design work

How something looks, reads, handles or moves is the **Design** playbook (`playbooks/design.md`), and its taste is the design skill, `design/README.md`. Route by the question:

- Layout, hierarchy, type, colour, spacing, states, density, forms, tables, empty states and UI copy for application screens: the design craft chapters `design/README.md` lists (drawn from impeccable, turned from web pages to application UI).
- Animation, transitions, easing, gestures and how an interaction feels: the motion chapters `design/README.md` lists (drawn from Emil Kowalski's skills).
- Cards, panels, wires and ports, isometric floors, guides, physical interaction, critique and taste: jstack's own taste chapters in `design/`.
- A repository's tokens, components and design document: `project.md` names them, and a repository's own design chapters are under `project/`.

Two rules from `SKILL.md` decide most design questions: the decision is written in the project's design document before the restyle, and a component is shown alone on the project's specimen page, at every width and theme, before any screen uses it. Geometry (a part, a mechanism, a 3D viewport's contents) is the **Model** playbook and `model/`.

## Fix a run that went wrong

| Symptom | Fix |
|---|---|
| jstack stopped applying after a while | The session was compacted, or it is a new session. Start the next task with `/jstack`. |
| A question got treated as the next step of the last task | Say "new task", or say the turn does not need the mode. |
| A new model choice had no effect | `~/.claude/rules/jstack-models.md` is read when a session starts. Start a new one. |
| Runs cost more than expected | See the cost paragraph under Get set up. |
| A skill did not load on its own | jstack's skills are files inside one skill, not slash commands. Type `/jstack` and name the skill. |
| Parallel agents overwrote each other | Give each agent its own worktree (`isolation: "worktree"` on the `Agent` call), and stage by path. See "Parallel work" in `SKILL.md`. |
| An overnight run moved but finished nothing | `/loop` needs a check that can pass or fail, not a duration. |
| The reply claims success from a green build | Ask for the real command, flow, stored value, or capture. That is **Prove It Works**. |
| The evidence is from the browser, but the person runs the desktop app | Ask for a capture on the surface the person uses, and for the reply to name the surface. |
| A surface was restyled again and nobody is happier | Stop and ask what it is for. The decision is written before the restyle (`SKILL.md`). |
| The work is done but the person cannot see it | It is on a branch they are not running. Say which branch and what it takes to see it ("Land where the person looks"). |
| A worker ignored the repository's rules | Its prompt must start `Read <absolute path>/worker.md before anything else.`, and its brief must name the files, the data shape and the gate. |

For a run that drifts, `skills/help/prompting.md` has one-line steers, and the guide in the jstack source has more pitfalls.

## Make jstack my own

- **automate-me** drafts a personal mode skill from the person's own history, to use alongside `/jstack`.
- **reflect** after a session turns its lessons into skill edits the person approves.
- **correct** turns a repeated correction into a check that fails without it.
- `/jstack write a skill for <workflow>` runs the **Authoring a skill** playbook. The **Eval** playbook tests a skill change blind.
- A rule for one repository goes in its `project.md`, in the jstack source; a rule for every repository goes in the source's `skill/`. Never edit the installed copy: the next install removes the edit.
- Fix a misbehaving skill in its own change, not inside the feature work where it went wrong.

## Reply

Lead with the answer. Give at most one example prompt in a code block, adapted from `skills/help/recipes.md` when one fits, then the file it came from. Keep it short unless the person asked for the whole map. Write it by `writing.md`.

Source: adapted from pstack skills/poteto-help, MIT; changed for jstack.
