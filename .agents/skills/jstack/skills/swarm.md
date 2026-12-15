# Swarm

Use for "swarm this", and for parallel coverage, races, gauntlets, exploration, or several builders
on separate pieces of work at once. It fans out N parallel workers, drains them, and returns one
report. You are the lead: you design, brief, read every diff, merge, and tell the truth about what
came back.

Start more than a handful of agents only when the person asks for many agents in their own words, or
when a playbook step calls this skill. A task that would merely go faster is done by one lead and the
subagents `SKILL.md` already allows. Agents cost the person tokens: say how many you started.

## Start

Open the session's task list with one entry per phase before launching anything:

1. Frame
2. Fan out
3. Aggregate
4. Report

## Phase A: Frame

1. **State the done predicate** and the artifact or report the swarm must return.
2. **Map first, with read-only agents,** when the swarm will build: what exists, what is stubbed,
   what is missing, with paths. A brief written from memory names files that are not there.
3. **Choose the shape.**
   - **Slices:** each worker takes a different slice (a package, a route, a card) of one job.
   - **Race:** N workers on identical briefs. Declare the selection rule before spawning:
     `first pass`, `rank all`, or `best-of`.
   - **Mixed:** both. Declare the race rule for the raced part.
   - **Builders on separate work:** each worker builds a different piece. See "Builders" below.
4. **Find the piece everything else needs** (a shape, a stage, a loader, a schema) and start it
   first, alone. Work that does not need it starts beside it.
5. **Fix the shared shape in the briefs.** When two workers meet at a file format or an API, write
   the shape into every brief and name its one owner. The others add optional fields only, and say
   so.
6. **Pick the worker model** from the swarm-workers role in `harness.md`, which is also the role
   for verification. Workers that write production code use the code role. For a model race, name
   each arm's model up front. Set each worker's reasoning effort for its job as `harness.md` says.
   If the `Agent` tool rejects a model value, use the role's default and say so; if it rejects the
   default, use the closest valid value of the same family.
7. **Give each worker its own ground** (**Separate Before Serializing Shared State**,
   `principles/separate-before-serializing-shared-state.md`):
   - its own worktree when it writes (the `Agent` tool's worktree isolation). A harness worktree may
     start from the remote's main branch, not the local one: the brief's first step brings it to the
     commit the lead names (a fast-forward merge of the local main, for example) and reports `HEAD`;
   - its own folders to write, named in the brief. Two workers never write one file;
   - its own scratch folder. Leads and workers that shared one overwrote each other's helper
     scripts, and one lead's test data landed in another's run;
   - its own ports, moved off the defaults other sessions use, for every server, client and test
     stand-in it starts;
   - its own data folder, outside the repository, when it runs the app.
8. **Name the exact commits** when workers verify or measure: each brief names the SHAs, and a
   measurement brief also names the method (sample count, what one sample is, order). The worker
   records both in its result.

## Phase B: Fan out

Spawn all N workers in one message, so they run in parallel, with the step 6 model. Every prompt
starts `Read <absolute path>/worker.md before anything else.`

Every brief stands alone. It is the whole of what the worker knows:

- the goal first;
- the scope: the exact slice or race arm, the files and folders it may write;
- what exists, with paths, and the shared shape with its owner;
- the units in order, each with its gate (the gates `project.md` names);
- the rules it crosses, in words: the invariants of the area, and that it spends nothing, starts
  nothing a person must start, pushes nothing, writes nothing outside its own ground, and stops
  every process it started;
- what to report, with a word limit.

Every brief also says: **"Do not fake it: say where the wall is."** When a worker cannot do
something, it works round it in the open (a table rebuilt beside the first and marked superseded, a
value typed by hand with a note saying so) and reports the trace. It never hides it.

**Tokens never go in a prompt.** A worker that needs a credential reads it at run time, from a file
or a helper the lead names, by its own name. A prompt is logged, summarised and passed around; a
token in it has leaked.

Reports use `PASS`, `ISSUES` or `BLOCKED`, with evidence. A worker that can prove a defect reports
`ISSUES` and lists every issue it can prove, not only the first.

If a worker drops out, proceed with N-1 and note it.

Keep the person posted in one line when a wave starts and when one lands. Never predict a worker's
result before it reports.

## Phase C: Aggregate

Read the terminal results.

- Drop a result that does not record the SHAs and method its brief names, and give that slice to a
  fresh worker once. After a second miss, record a gap. A gap does not count as a pass.
- For coverage, every required slice needs a result.
- For a race, apply the selection rule declared up front: first pass, rank all, or best-of.
- **A report is not proof.** Read the diff. Open the pictures and the recordings. Rerun the check
  that the worker says passed (**Prove It Works**, `principles/prove-it-works.md`). An empty page or
  a sign-in screen in a capture is a failed run, not evidence.
- **Tell a product fault from an agent's slip.** When several workers independently report the same
  failure, it is the product's. Write each such fault down where `project.md` keeps work for later.
- Do not paste raw worker dumps into the report.

## Builders: merging separate work

When workers built separate pieces on their own branches:

1. **Merge one branch at a time** into the lead's branch. Rebase it on that branch, run every gate
   `project.md` names on the merged tree (not on the worker's branch), then fast-forward. Whether the
   lead's branch may be the local main is `project.md`'s to say; merging into a shared branch and
   pushing wait for the person.
2. **A branch that fails goes to a fresh worker,** with the original brief, every later directive,
   the failure, and the branch. Never back to the worker that failed (`SKILL.md`, Subagents).
3. **One heavy run at a time** on the machine: a build, a test suite, a capture, an encode. Five
   heavy runs at once took longer in total than five in a row, and ended over their limits.
4. **Stop what was started:** servers, watchers, browsers, stand-ins. A swarm never leaves a server
   running.

## Phase D: Report

Return one consolidated report in the reply:

- a result table: one row per slice or arm, with `PASS`, `ISSUES`, `BLOCKED` or gap, and the
  evidence pointer;
- issue one-liners;
- gaps and dropouts;
- the race rule, when one was used;
- for builders: what each made, where it is (branch, files, captures), what was merged and how it
  was checked, what failed and why, and what is waiting on the person.

## What a swarm never does

Spend money, start a machine or anything a person is meant to start, write to the person's real
data, push, merge to a shared branch without the person's word, or leave a process running.

Source: adapted from pstack skills/swarm, MIT, with the general lessons of Foundation's jstack playbooks/swarm.md; changed for jstack.
