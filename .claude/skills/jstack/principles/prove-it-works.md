# Prove it works

Apply after completing a task, before declaring it done. Verify against the real artifact (run the
feature, read the actual value, look at the picture, inspect the diff), not a proxy, a self-report,
or "it compiles".

## The rule

Verify every output by checking the real thing directly: run the feature, read the actual value,
look at the rendered surface, inspect the diff. Proxies do not count: file modification times, a
subagent's report, cached output, a green typecheck, "it compiles", a test that never reached the
changed code.

When a check fails, suspect the observation method before the system. When something passes too
easily, suspect it too: a blank screenshot, an empty result set, a test run that ran zero tests.

Script the check when you can. A deterministic script that reruns the comparison beats a one-time
look. Keep its output where the person can see it, and commit it only when the trail must be
auditable later.

## On the surface a person uses

Evidence comes from the surface the change ships on. A result from the browser edition is not a
result for the native window; a result from a dev server is not a result for the packaged build; a
local run is not a live one. Say which surface each result is from: local, live, browser, native,
real device. In our projects, about thirty commits once went to catching up on native-window checks
after the evidence had come from the browser.

- A change to how the thing is bundled, packaged or started runs the real build. Typechecks and
  unit tests do not bundle.
- A surface has its pictures at every width and theme `project.md` names, opened and read, not
  only written to disk.
- A subagent's "done" is a claim. Read its diff and rerun its check.

## Reporting

Say what was run and what it printed. Label anything not run ("not checked in the native window").
A verdict is verified, not verified, or inconclusive; inconclusive is not a pass, and a negative is
never hidden.

Finished also means visible: **Land Where the Person Looks** (`principles/land-where-the-person-looks.md`).

Source: adapted from pstack skills/principle-prove-it-works, MIT, with jstack 1.0's rule on surfaces; changed for jstack.
