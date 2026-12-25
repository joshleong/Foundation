# Eval

Use this when a change to a skill, a prompt, a playbook or a model choice must be shown to make
agents do better, not just argued: a variant run blind against a control. You own the experiment
design. Plan, blind, run, synthesize. Scale the design to the change: skip full evals for
mechanical fixes, and use only the controls that can change the merge decision.

For a recurring workflow decision, `playbooks/skillopt.md` gives a smaller, repeatable comparison
of plans. A win there still needs a forward run on the actual task for claims about execution.

## Blinding, non-negotiable

- No `eval`, `test`, `judge`, `experiment`, `rubric`, `score`, `compare`, `benchmark`,
  `candidate` or `arena` in any folder, file or prompt the candidate sees.
- The candidate prompt looks like an organic request from a person. State the goal, not the meta.
- No cues that elicit a chain. Do not ask the candidate to list which skills, principles or files
  it applied. Ask for design notes in general, and grade chain-following from the shape of the code,
  not from self-report.
- Sanitize folder and slug names. Use project-shaped names a person might pick.
- Do not tell the candidate other candidates exist.
- The judge may know it is judging, but it sees outputs by sanitized label only, never by model
  name.
- Comparing two variants: one judge scores both sets in a single pass on one scale, blind to which
  set each output came from. For pairwise judging, swap the A and B order across two passes (count
  order flips as ties) to cancel position bias, and check whether the winners are simply longer
  (verbosity bias).

## Steps

1. **Frame and preregister.** Freeze the variants, tasks, grading checks, exclusion rule and
   promotion threshold before running. Pair the variant against an unmodified control arm on
   identical `(task, model)` cells. Add a negative-control task when the edit could over-trigger or
   bloat unrelated work. For an edit with several parts, run an ablation (a minimal subset, or leave
   one out) so dead clauses do not ride along. Define deterministic behavioural checks first; write
   a 3 to 6 criterion rubric only for subjective dimensions a judge must score, and hold both back
   from the candidates.
2. **Set up sanitized environments.** A working folder per candidate with the variant in place
   (`harness.md`, "Worktrees"). Plant any context an organic task would have: a project skeleton,
   the skills the candidate would naturally read.
3. **Author organic prompts.** Use what a person would type. No leakage of what is being measured.
   Pilot the baseline once to rule out ceiling or floor effects before scaling up.
4. **Spawn N parallel candidates** on different models, per Phase B of **arena**
   (`skills/arena.md`). Each works in its own sanitized folder with the same prompt for each
   `(task, model)` cell. Run `k >= 2` independent trials per cell when stochastic variance could flip
   the verdict (report the spread or `pass^k`, and call gaps inside the noise inconclusive). Pick
   each worker's model and reasoning level for its job (`harness.md`, "Models"). An agent that only
   dispatches, polls or packs results runs on Sonnet or at low effort. A model from another vendor
   takes a seat only when its CLI is signed in (`harness.md`, "Panel seats from other vendors").
5. **Grade deterministically first, then spawn one blinded judge** from a vendor other than yours,
   per Phase C of **arena**. Skip the judge when the deterministic checks decide the outcome. The
   judge sees outputs by sanitized label and the subjective rubric only, never a model name. When
   no other vendor's CLI is signed in, the judge runs on Opus and the reply says the vendor check
   did not run.
6. **Verify adherence to the manipulation and zero contamination from transcripts, not
   self-report.** Read each candidate's transcript in this workspace's own transcript folder
   (`harness.md`, "Transcripts"). Do not glob across other workspaces' folders: that crosses
   workspace boundaries and reads private chats from unrelated projects. Confirm the treatment arm
   opened the variant and the control never read sibling variants, git history or other runs. Grade
   chain-following from the files really read plus the shape of the output, never self-report. When
   dropouts or non-adherence occur, report intention-to-treat totals over all assigned runs before
   any per-protocol slice.
7. **Read every candidate output yourself,** end to end. Compare it with the judge's verdict.
   Disagreement means a model is biased or the rubric is ambiguous. When the output is prose or
   judgment a person reads, include blinded baseline and variant pairs so the person can judge the
   quality directly. Synthesize.

**Reply:** the variant under test, the checks and rubric, notes on each candidate, the judge's
verdict (if one ran), the blinded pairs (when prose or judgment matters), your synthesis, and a
recommendation to promote, trim or reject the variant.

Source: adapted from pstack skills/poteto-mode/playbooks/eval.md, MIT; changed for jstack.
