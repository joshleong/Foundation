# Host

For running one of the company's own apps (Creation, Control, Vision, the Data Room) inside a
machine in a Foundation section, with its data out as tables and values sent back in. The app is
hosted from a recipe; the recipe is the work.

The owner, 2026-12-09: "building boards attempting to run our other applications on this computer
like creation or control or vision inside VMs inside foundation. pulling out data into primitives
and being to input them back in for projects."

1. **Read the app, not Foundation.** Its README, its agent notes, what a project is on disk, what
   it serves and on which port, what runs without a display, a GPU or a key. Other sessions work in
   the sibling folders: never write there and never build in place. Take a read-only copy
   (`git archive HEAD`, or a shallow clone from the folder) into the machine or into
   `C:\Dev\foundation-swarm-data\<name>`.
2. **Choose the lists.** Two to four lists worth seeing as tables (one row per part, flow, job,
   run) and one or two things worth writing back (a parameter, a state). Say why these. A list
   nobody would sort or total is not a table.
3. **Choose the machine.** Kiri · Medium has ins and outs (`/foundation/in`, `/foundation/out`,
   `apps/server/src/machineio.ts`); QEMU · Heavy has none; Docker needs its engine up. Check what
   is running before choosing (`wsl -l -v`, the Kiri pipe), and do not start an engine that is off.
4. **Get it serving inside the machine by hand first.** Every command that worked goes into the
   recipe's `setup` and `start`, in order. A long build runs in the background. A health check from
   the host proves it, not a line in a log.
5. **Write the recipe** in `hosted/<app>/`: `hosted.json` (name, sibling, image, setup, start,
   port, health, out, in, exclude), `export.mjs` (inside the machine: each list to a CSV with a
   header row under `/foundation/out`), `import.mjs` (each CSV under `/foundation/in` applied
   through the app's own API or files), a `sample/` of real output with nothing sensitive in it,
   and a `README.md`. The shape and the loader are in `docs/hosted-apps.md`.
6. **Prove the round trip.** Change a value in a Foundation table, see it in the app's project
   inside the machine, see it come back out in the list. One direction working is reported as one
   direction.
7. **Keep the gate.** A machine, and an app in it, start on a person's press at the server's own
   computer. An agent proposes (`propose_machine`); it never starts one, and no recipe, token or
   timer does. On a scratch server, signing in as the dev person and pressing Start is the test of
   the press, not a way round it. Leave every model key unset and say which features are off.
8. **Clean up.** Stop and remove every machine, server and dev process you started. On Windows a
   forgotten `node` or `vite` keeps its folder locked. Say what you could not remove.
9. **Say where the wall is.** If the app will not run, land the recipe as far as it is real, with
   the command and the error where it stopped. A recipe that claims a run it did not have is worse
   than no recipe.
10. **Record it.** A terminal log and pictures in `docs/evidence/<date>_hosted-<app>/`, the film if
    there is one, SPEC §3 and §7, and a card for what is left (`project/playbooks/board.md`).

**Reply:** the lists out and in, what ran for real with the lines that show it, the walls, what was
cleaned up, and what a person presses to see it.

## What the first three hosted apps taught

2026-12-09: Creation, Control, and a Vision WoodForm project.

- **Write to the loader's contract, not to the machine you built by hand.** Scripts run in
  `/foundation/app` and read `$FOUNDATION_APP`, `$FOUNDATION_OUT`, `$FOUNDATION_IN`,
  `$FOUNDATION_HOSTED`, `$HOST`, `$PORT`; `name` is the folder's name; only plain files directly in
  the recipe folder are copied; lists are CSV with a header row. A recipe proven by hand is proven
  again through the VM menu before it is called done.
- **Fetch everything in `setup`.** On this computer a running Kiri machine reaches nothing outside
  it; setup runs in a builder that does.
- **Leave out what the app does not need** (`exclude`): a sibling's committed tree can be gigabytes
  of evidence and build folders.
- **A worktree's server needs `FOUNDATION_SIBLINGS`** to find the sibling repositories; the main
  checkout finds them beside it.
- **Evidence is public.** An app's own registry names private projects, people and services. Film
  and log only lists that hold nothing private, read the log before committing it, and run
  `npm run check:security` on it.
- **The page in the section is the hard part.** Data out and in worked for all three; the app's own
  page in a frame did not fully work for any. The frame has no origin of its own, so a Vite dev
  server needs `--cors` in the start line (Creation's has it, and then says IndexedDB is denied);
  Vision's frame stayed blank; Control has no page in its git. Say which of the two was proven.
- **What a person meets** (SPEC §7, `docs/hosted-apps.md`): wiring sends the table at once and the
  lists read again after it rewrite the pulled table, so a cell changed in the second or two before
  that read comes back is lost; and a list with a header and no rows pulls into an empty table with
  no header, which is typed in by hand. Say so where a person will hit it.
