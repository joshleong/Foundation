# Motion plan template

Use this when `improve.md` writes a plan, or whenever motion work is handed to a jstack worker: the
structure every plan follows. The executor may be a worker with no context and no taste: the plan
contains everything, exactly. No references to "the audit above" or "the easing we discussed".

````markdown
# NNN: <short imperative title>

- **Status:** TODO
- **Commit:** <output of `git rev-parse --short HEAD` when this plan was written>
- **Severity:** HIGH | MEDIUM | LOW
- **Category:** <audit category>
- **Estimated scope:** <n files, rough size>

## Problem

What is wrong, where, and why it matters to how the product feels. Cite every
location as `path/to/file.tsx:123` and include the current code as it stands:

```css
/* src/components/dropdown.css:14, current */
.dropdown { transition: all 400ms ease-in; }
```

## Target

The exact end state. Every value spelled out: curves, durations, spring
settings, media queries. Never "use a nicer easing":

```css
/* target */
.dropdown {
  transition: transform 200ms var(--ease-out), opacity 200ms var(--ease-out);
  transform-origin: var(--transform-origin);
}
```

## Project conventions to follow

How this codebase already does it, with one example the executor should
copy (token names, file placement, prop patterns):

- Easing tokens live in `src/styles/tokens.css`; add new curves there, for example `--ease-out: cubic-bezier(0.23, 1, 0.32, 1);`
- <example file:line that already does this correctly>

## Steps

1. <One concrete edit per step: the file, what changes, the resulting code.>
2. ...

## Boundaries

- Do NOT touch <files or components out of scope>.
- Do NOT change markup or structure: motion properties only (unless a step says otherwise).
- Do NOT add dependencies.
- Do NOT commit, push or merge; leave the change in the worktree for review.
- If a step does not match the code you find (drift since the commit stamp), STOP and report instead of improvising.

## Verification

- **Mechanical:** <the exact gates `project.md` names (typecheck, lint, tests, build), with the expected outcome>.
- **Feel check:** run the app the way `project.md` says, trigger <interaction>, and confirm:
  - <an observable check, for example "the dropdown grows from its trigger, not from its centre">
  - <for example "toggling it quickly never restarts the animation from zero">
  - In DevTools, set playback to 10% (Animations panel) and confirm <detail>.
  - Turn on `prefers-reduced-motion` (Rendering panel) and confirm movement is gone but opacity feedback remains.
  - Capture the interaction normal and reduced with the project's capture tool, and keep the frames as evidence.
- **Done when:** <criteria a machine or an eye can check>.
````

## Notes for the plan's author

- One plan per finding. Two findings that share every file and one fix pattern (the same easing
  token swap across components) may become one plan.
- Take every value from `audit.md` or the project's tokens; never approximate from memory.
- The feel check is not optional. Motion can be mechanically correct and still feel wrong; give the
  executor (or the person reviewing its diff) concrete things to watch for in slow motion.
- Write the plan in house style (`writing.md`): plain words, the exact value, no hedging.

Source: adapted from Emil Kowalski's skills improve-animations PLAN-TEMPLATE, MIT; changed for jstack.
