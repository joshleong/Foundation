# Swarm

For work the owner asks many agents to do at once: several builders on separate cards, or a swarm
building grids together on a stage, filmed, with the grids kept. You are the lead. The lead designs,
briefs, reads every diff, merges and tells the truth about what came back.

The owner, 2026-12-09: "use a lot of opus agents to start building boards … create a lot of swarm
agents to build grids and keep them stored, and also keep videos of them working and building
things together."

## When

Only when he asks for many agents in his own words. A task that would merely go faster is done by
one lead and the subagents `SKILL.md` already allows. Use the model he names (Opus) for builders;
read-only research goes to the cheapest agent that can do it.

## Builders on separate work

1. **Map first, with read-only agents.** What exists, what is stubbed, what is missing, with
   paths. A brief written from memory names files that are not there.
2. **Find the piece everything else needs** (a shape, a stage, a loader) and start it first, alone.
   Work that does not need it starts beside it.
3. **Fix the shared shape in the briefs.** When two builders meet at a file format or an API, the
   lead writes the shape into every brief and names its one owner. The others add optional fields
   and say so.
4. **Give each builder its own ground.** Its own worktree (it starts from `origin/main`: first step
   `git merge --ff-only main`, report HEAD), its own folders to write (name them; two builders
   never write one file), its own ports (server, client and every e2e stand-in, moved off the
   defaults other sessions use), its own data folder outside the repo
   (`C:\Dev\foundation-swarm-data\<name>`).
5. **Write the brief as the whole of what it knows:** the goal first; what exists, with paths; the
   shape; the units in order, each with its gate; the invariants it crosses in words; the rules
   (spend nothing, start nothing a person must start, no push, no `plan:push`, no writing in a
   sibling repo or the main checkout, nothing unfixed about security in a public repo, stop what
   you started); and what to report, with a word limit. "Do not fake it: say where the wall is"
   is in every brief.
6. **A report is not proof.** Read the diff. Run the gates on the merged tree, not the branch.
   Open the pictures and the film. Merge one branch at a time: rebase on `main`, `npm test`,
   `npm run typecheck`, `npm run check`, then fast-forward. A branch that fails goes back to a
   fresh builder with the original brief and the failure.
7. **Keep the person posted in a line** when a wave starts and when one lands, and never predict a
   builder's result.

## A swarm on a stage

A stage is a scratch Foundation that spends nothing: its own server and client, dev sign-in, the
scripted agent runtime, no model key, its data outside the repo.

1. **Start the stage:** `node scripts/swarm-stage.mjs <name> --agents N` on ports of its own. It
   makes the grid and one token for each agent, each with its own name, so every card is stamped as
   the agent that put it there and never as a person. Tokens stay in the stage's data folder.
2. **Start the film** before the first card: `node scripts/swarm-film.mjs <name> --out
   docs/evidence/<date>_swarm-<name>`. A watcher who only looks, the camera fitted to the whole
   grid as it grows.
3. **Give the swarm a subject and parts.** One sentence of what the grid is for, and for each
   agent a section and a role (a lead that frames, builders, a challenger that reads the others'
   sections and leaves notes, a wirer that joins them). They work through the same gated tools as
   any agent (`add_section`, `add_note`, `add_table`, `connect`, `leave_note`, `read_board`), at
   the same time, and read the grid before each step so they build on each other.
4. **A grid is judged like any surface.** Read the final pictures in day and night: sections
   named, nothing overlapping, tables with real rows, wires that say what flows. An empty or
   sign-in page in the film is a failed run, not evidence.
5. **Keep it:** `npm run grid:keep` writes `docs/grids/<name>.grid.json`; `npm run grid:open`
   brings it back as a new grid. A kept grid holds the board only: no tokens, keys, chat or
   reasoning, and who built it is a label (the server stamps who brought it in). Open it once on a
   fresh stage and compare the counts before calling it kept.
6. **Keep the film small** (under 8 MB, `.webm`) in the evidence folder beside the two pictures,
   and stop the stage.

What the first five swarms taught (2026-12-09: five leads, five agents each, twelve minutes a grid):

- **A scratch folder for each lead.** Leads that shared one overwrote each other's helper
  scripts, and one lead's test cards landed on another's stage. Every brief names its own
  (`<the stage's data folder>/scratch`), with its own ports and data.
- **Tokens never go in a prompt.** An agent calls the tools through a small helper that reads its
  token from `stage.json` by its name.
- **The film ends after the last round, not before.** Write `stop` only when no agent will write
  again; a repair round after it is not on film and the stills do not show it.
- **Encode one film at a time, and speed it up.** Five encodes at once took fifteen minutes and
  ended over the limit. Four times speed (`-itsscale 0.25`, 15 frames a second, VP9 at 240 kbit/s,
  with the ffmpeg Playwright installs) makes twelve minutes into three and about 7 MB.
- **A swarm finds the product's faults.** Three swarms out of three reported the same thing (a
  logic node's value not reaching its note), which is how to tell a fault from an agent's slip.
  What a swarm could not do with the tools becomes a card through `playbooks/board.md`.
- **What they could not do, they worked round in the open:** a table rebuilt beside the first and
  marked superseded, a value typed by hand with a note saying so. Ask for that in the brief:
  leave the trace, never hide it.

## What a swarm never does

Start a machine, a council session or anything that spends: those are a person's press. Write to
the owner's real Foundation data. Push. Leave a server running.

**Reply:** what each builder or swarm made, where it is (branch, kept grid, film), what was merged
and how it was checked, what failed and why, and what is waiting on him.
