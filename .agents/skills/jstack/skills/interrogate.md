# Interrogate

Use for "interrogate", "adversarial review", "multi-model review", "challenge this", "stress test
this code", "find blind spots" or "tear this apart". Adversaries on different models try to break a
change or a design, and only findings proven by a run survive. Report the findings. Do not apply
fixes.

## Frame

The scope is what the person names. Otherwise it is the branch diff from its merge base with the
base branch, through the working tree, uncommitted changes included.

State the intent in your own words, from the person's message, the commits and the PR description
(**in-your-own-words**, `skills/in-your-own-words.md`). Ask the person when the intent is unclear:
an adversary cannot break an intent nobody wrote down.

## Fan out

Run Phase A steps 3 and 4 and Phase B of **arena** (`skills/arena.md`), with four changes:

1. **The seats are the reviewer seats.** Take the panel seats from `harness.md`. A seat on another
   vendor's model runs only when that vendor's CLI is signed in, the way `harness.md` says; drop an
   unavailable seat, keep at least two adversaries, and say so. Different models catch different
   real bugs; two seats on one model are a weaker panel than two vendors.
2. **Copy the scope's uncommitted changes into each worktree,** so each adversary breaks the code the
   person is about to ship, not the last commit.
3. **Spawn each adversary as a general-purpose agent** whose prompt starts
   `Read <absolute path>/worker.md before anything else.`
4. **In place of the arena task and rationale,** give each adversary the scope, the intent, and this
   brief:

> Break this change. Prove each finding with a run against the real code, such as a failing test, a
> repro script, or command output that shows the wrong behaviour. For a design or plan, run a
> prototype or probe the current tree. Keep repros in your own worktree. Report each finding with a
> title, the exact command, the output it printed, and the output the intent requires. Leave out
> anything you did not run. That covers style, naming, structure, and risks that need a future
> change to matter. No findings is a valid result.

A seat from another vendor runs read-only through its CLI, so it may not be able to run a repro that
writes files. It reports the exact command it would run and the output the intent requires; the
Verify step runs that command, and a finding whose command does not reproduce is dropped like any
other.

The built-in `code-review` skill may run as an extra seat, and `security-review` as a further seat
for a change near a boundary. It is not a replacement for the
adversaries, and its findings pass the same Verify step: a finding it did not prove with a run is
dropped like any other.

## Verify

Verify each finding as arena Phase F does, by rerunning its command yourself, on the swarm-workers
and verification model `harness.md` names when you delegate the rerun. Keep a finding when the
output shows the failure and the failure breaks the intent. Drop the rest. Merge findings that share
a root cause (**Fix Root Causes**, `principles/fix-root-causes.md`).

Skip arena Phases C, D and E. Adversaries find different failures, so the verdict keeps every
verified finding, not one adversary's list.

## Output

- **Intent:** the restatement.
- **Findings:** for each verified finding, the command, its output, how it breaks the intent, and the
  adversaries (by seat) that found it. Say "no verified findings" when none survive.
- **Dropped:** for each adversary, the count of dropped findings and why (not run, did not
  reproduce, did not break the intent, out of scope).
- **Seats:** which ran, and any dropped because its CLI was not signed in or its model was rejected.

Source: adapted from pstack skills/interrogate, MIT; changed for jstack: seats come from `harness.md`, other vendors run only through a signed-in CLI.
