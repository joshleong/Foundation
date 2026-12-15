# Critique: the method

Use this when a surface needs a full design review with scores: before a redesign, after a build,
when the person asks "what is wrong with this screen?", or when `playbooks/design.md` step 4 or 10
calls for more than a quick look. It runs two independent assessments, puts them together into one
critique, saves it with the evidence, and asks the person what to improve next. The report in the
reply is the deliverable; the saved copy is its archive. The passes in `design/critique.md` (one
second, squint, outlines, edges and the rest, "the passes" below) are how the picture is looked at;
this file is how a whole review is run and reported around them. Scoring is in
`design/review/rubric.md`.

## Hard rules

- **Two assessments, both required.** Assessment A is the design review; Assessment B is the
  evidence (gates, measurements, captures). A native app runs A with the platform checks and notes
  that no browser measurement applies.
- **Isolated when possible.** When the `Agent` tool is there, A and B run as two separate jstack
  workers that never see each other's output (`harness.md` names how to start one, and the models:
  Opus for A, which is judgment; Sonnet may run B's mechanical measurements). Running both in one
  context when workers are available is a degraded run.
- **A degraded run says so** on its first line: `DEGRADED: single context (<reason>)`. A silent
  degraded critique is a failed critique.
- **A finishes before B's findings enter the synthesis,** so measured findings never anchor the
  design judgment.
- **Skipping B fails the critique,** unless the platform is native or the instruments are missing or
  crash after a real attempt; then the report says which.
- **A surface that can be viewed is viewed.** Any server started only for the critique runs in the
  background, its stop method is recorded, and it is stopped before the report unless the person
  asks to keep it.
- **Questions come last.** Write the whole report first and put the closing questions at the end,
  with nothing after them. A run that ends with neither targeted questions nor the line
  `Questions skipped: <reason>` is incomplete.

## Setup

1. **Resolve the target** to a concrete surface: a component file, a route, a screen in the desktop
   app. Prefer the source path to a URL when both name the same surface; paths stay stable, ports
   drift.
2. **Name where the record goes:** the evidence folder `project.md` names, under a folder for this
   surface and date. If the target cannot be named as one surface (a whole product), skip the saved
   record and say "Not saved: critique one screen, panel or component to keep its history."
3. **Read the ignore list** if the project keeps one for critiques (`project.md` names it), and drop
   matching findings silently. It is the only earlier input the review and its scores use.

## Assessment A: the design review

Started as a jstack worker with this brief: the target and how to reach it in the running product
(the command and URL from `project.md`, or the desktop app), the captures already taken (every width
and theme), the project's design document, the taste chapter for the surface (`design/taste.md` and
the matching chapter), the path of `design/review/rubric.md`, the path of `design/critique.md`, and
the persona notes from `project.md` if any. It reads the source it needs and looks at the live
surface through the session's browser tool where it can, and at the captures where it cannot. When
the app cannot run and committed screenshot fixtures exist, it checks their freshness against the
current tokens and components.

It evaluates:

- **Specificity,** before anything else: is the composition, interaction and visual language
  grounded in this product, or could an unrelated product use it unchanged? (The passes' "cover the
  name".)
- **The passes:** each pass of `design/critique.md`, one at a time, on the pictures.
- **The whole design:** hierarchy, information architecture, emotional fit, discoverability,
  composition, type, colour, accessibility, states, words and edge cases.
- **Cognitive load:** the checklist in `design/review/rubric.md`; report the failed items and every
  decision point with more than four visible options.
- **The emotional path:** the peak and the end of the main task, the low points, and reassurance at
  high-stakes moments (deleting, sending, spending, overwriting).
- **The ten heuristics:** scored 0 to 4 with `design/review/rubric.md`, `n/a` only where one truly
  does not apply, with a one-line reason.
- **The seven design scores** of `playbooks/design.md` step 4, 1 to 10, with the first-minute cap.
- **Personas:** the two or three the rubric's table picks for the surface, plus one or two from the
  project, each walked through the primary action.

It reports every defect as its own finding (`F1`, `F2` and on) with severity (P0 to P3), heuristic,
place, what is wrong, which rule it breaks, and the fix. It does not cap or bundle findings, so the
next run can check each one. For every heuristic under 4 it names the findings whose fixes earn the
next point (`F3, F7 -> 3`), P0 and P1 first. It returns: the specificity verdict, the heuristic
scores with next points, the seven design scores, cognitive load, the emotional path, two or three
strengths, every finding, the persona red flags, and two or three questions that could open a
stronger solution.

## Assessment B: the evidence

Started as a separate jstack worker with the target, how to run it, and the gates `project.md`
names. It does not see A's output. It collects what can be measured:

- **The project's design gates** and any visual or accessibility test that covers the surface; what
  each printed.
- **Captures** at every width and theme `project.md` names, with the project's capture command, each
  opened once to check it is valid (not blank, not half-loaded, the right state).
- **Measurements in the running surface** through the session's browser tool: computed contrast of
  text and marks against their real backgrounds; hit-target sizes; values off the spacing scale;
  font sizes off the type scale; colours not from tokens; overflow, clipping and text under other
  elements; focus order and visible focus; console errors and warnings; layout shift on load.
- **A keyboard walk:** every interactive element reached by Tab in a sensible order, every overlay
  left by Esc.
- **Reduced motion and both themes,** toggled and captured.

It opens a fresh tab of its own rather than reusing one. It reports what was measured (which files,
which routes, which widths), every finding with its number, what it could not run and why. An empty
result is reported as "nothing found in <what was measured>", never as "clean".

**A desktop app** (Electron, Tauri on Windows with WebView2, a CEF shell): launch it with a
debugging port bound to 127.0.0.1 only (`--remote-debugging-port=9222`, or
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` for WebView2), with test data,
the window visible on screen so contrast reads from real pixels, and measure and capture through that
port. Run A and B one after the other, not together, so they do not drive one window at once, and
restore the window's state after each. Tauri on macOS and Linux exposes no such port: run A and a
source reading, and say the rendered measurement did not run.

## The report

Put the two assessments together into one critique; do not paste them one after the other. Call out
where they agree, what only the measurements caught, and where a measurement was wrong (a false
finding, with why).

**First line, the method:**

- `Method: two workers (A: <id> · B: <id>)`, or
- `DEGRADED: single context (<reason>)`, or
- `Method: design review only (native platform; no browser measurement)`.

**Design scores.**

| Score | 1 to 10 | Key issue |
|---|---|---|
| Answers its question | ? | |
| Hierarchy | ? | |
| Alignment | ? | |
| Density | ? | |
| Words | ? | |
| Narrow widths | ? | |
| States | ? | |

Note the first-minute cap if it applied, and the score target.

**Heuristic scores.**

| # | Heuristic | Score | Key issue and next point |
|---|---|---|---|
| 1 | Visibility of system status | ? | |
| 2 | Match with the real world | ? | |
| 3 | User control and freedom | ? | |
| 4 | Consistency and standards | ? | |
| 5 | Error prevention | ? | |
| 6 | Recognition rather than recall | ? | |
| 7 | Flexibility and efficiency | ? | |
| 8 | Aesthetic and minimalist design | ? | |
| 9 | Error recovery | ? | |
| 10 | Help and documentation | ? | |
| | **Total** | **??/max** | **band** |

The maximum is 4 times the number of heuristics scored (never print 40 over a partial set). Read the
band from the percentage (below).

**Specificity verdict.** Start the prose here: does the surface feel made for this product, or
interchangeable with any product of its category? Then the measured side in one or two lines: what
B measured, what it found, what it could not run.

**Overall impression.** A short reaction: what works, what fails, the single biggest opportunity.

**What works.** Two or three specific strengths and why they work.

**Priority issues.** The three to five highest-impact problems, most important first:

- **[F? · P?] What:** the problem, named plainly, with its place.
- **Why it matters:** how it hurts people or the product.
- **Fix:** concrete.
- **Read:** the craft file that holds the fix (`design/craft/layout.md`, `design/craft/states.md`
  and so on) or the taste chapter.

**Persona red flags.** Each chosen persona walked through the primary action, naming the exact
elements and interactions that fail them, not generic traits.

**Minor observations.** Short notes on smaller issues.

**Questions to consider.** Questions that could open a stronger solution ("What if the inspector
were the canvas's own handles?").

**All findings.** The count, and the full table when nothing is saved:
`| ID | P | H | Where | What | Fix |`.

**Run notes.** In the reply only, not in the saved copy: each skipped or failed step with the
observed reason and the fallback used, and whether the record was saved.

Be direct, specific and honest: name the exact element, state the effect on people, give a concrete
fix (never "consider exploring"), prioritise hard, and do not soften criticism. Write as a stranger
sees it (`design/critique.md`).

## Deliver, then record

Deliver the whole report in the reply first. Writing it straight into a file without delivering it
fails the critique.

**Since the last run.** Only when an earlier critique of this surface exists in the evidence folder:
open the newest one, after delivering this report, and never change this report's scores or
findings because of it. Mark each earlier finding `fixed`, `partly fixed`, `still open` or
`unchecked`, against the current code or what this run observed, and add that list to the reply.

**Save the record.** Write the delivered report (with "Since the last run" and the full findings
table, without the run notes and the questions) into the surface's evidence folder, beside its
captures, as `critique.md`, with a short header: the target, the date, the method, the heuristic
scores, the total and maximum, the `n/a` heuristics, the seven design scores, and the count of P0, P1,
P2 and P3 findings. `design/review/polish.md` reads this record as its backlog.

**The trend.** When earlier records exist, add one line before the questions:
"Trend for <surface> (last 5 runs): 24 to 28 to 32 to 29 to 32 (of 40)". When the maxima differ,
print each denominator and say the heuristic sets differed. On the first run: "First run for this
surface, no trend yet." A failure to save never blocks the questions.

## Ask the person

At the end of the same reply, after the report and the trend, ask two to four concrete questions
grounded in the findings, each with two or three options, with the question tool `harness.md`
names. Cover: which direction to prioritise (the top kinds of issue); design intent, if a tonal
mismatch appeared; scope (the top three, critical only, or everything); and anything off limits, if
many areas are affected. Never ask generic audience questions, and never end with open-ended prompts
alone.

Skip the questions only when there are fewer than three priority issues, or when the critique ran
inside a jstack worker that cannot ask; then write `Questions skipped: <reason>`. A worker returns
its report to the lead, who asks.

## What to do next

After the answers, list the next steps in priority order, each tied to its findings and the craft
file that does the work, within the person's priorities, scope and limits, skipping files with no
findings, and ending with `design/review/polish.md` when any fix was recommended. Fixes then run
through `playbooks/design.md` steps 6 to 12. Run the critique again after the fixes to see the
scores move.

## Score bands and severity

| Heuristic total (of 40) | Share | Band | What it means |
|---|---|---|---|
| 36 to 40 | 90 % and over | Excellent | polish only; show it |
| 28 to 35 | 70 % and over | Good | address the weak areas; a solid base |
| 20 to 27 | 50 % and over | Acceptable | significant work before people are happy |
| 12 to 19 | 30 % and over | Poor | a major overhaul; the core experience is broken |
| 0 to 11 | under 30 % | Critical | redesign; unusable as it is |

With `n/a` heuristics, read the band from the share (24 of 32 is 75 %, Good).

- **P0, blocking:** prevents the task entirely; fix at once.
- **P1, major:** significant difficulty or confusion, or a WCAG AA failure; fix before anyone else
  sees it.
- **P2, minor:** an annoyance with a workaround; fix in the next pass.
- **P3, polish:** no real effect on people; fix if there is time.

Rule of thumb: if a person would contact support about it, it is at least P1. How these line up with
the passes' ranks (broken, loud, loose, minor) and with the first-minute cap is in
`design/review/rubric.md`.

Source: adapted from impeccable reference/critique.md, Apache-2.0; changed for jstack.
