# Principles

The index of the principles jstack's playbooks and skills cite by name. Read it at the start of any
multi-step task, then read the full file for each principle you apply. Name each principle that
changed a decision in the reply, with the decision it changed: a principle named with no decision
behind it was named, not applied.

You do not run a principle; you steer with its name. "Subtract before you add: delete the obsolete
adapters first" redirects the work more precisely than a paragraph, because the rule behind the
name is already read.

Each entry gives when it applies, then the one-line rule. The file is `principles/<name>.md`.

## Core

How much to build, and when to rethink the design.

| Principle | Apply when | Rule |
|---|---|---|
| **Laziness Protocol** (`laziness-protocol.md`) | Refactoring, sizing a diff, or tempted to add abstractions, layers or signal threading. | Bias to deletion and the smallest change that solves the problem; one decision in one place. |
| **Foundational Thinking** (`foundational-thinking.md`) | Before writing logic: core types and data structures, scaffold against feature sequencing, what concurrent actors share. | Get the data shape right first, so the code downstream becomes obvious. |
| **Redesign from First Principles** (`redesign-from-first-principles.md`) | Integrating a new requirement into an existing design. | Redesign as if it had been foundational from day one, instead of bolting it on. |
| **Attack the Premise** (`attack-the-premise.md`) | Two or more fixes that share one premise have failed the same gate. | Write the premise down and test it directly before another fix that assumes it. |
| **Subtract Before You Add** (`subtract-before-you-add.md`) | Sequencing an addition, refactor or rewrite. | Remove dead weight, redundant validators and stub references first, then build on the simpler base. |
| **Minimize Reader Load** (`minimize-reader-load.md`) | Reviewing or shaping code that is hard to trace, or a document that has outgrown reading. | Count layers and hidden state; collapse one-caller wrappers, shrink mutable scope, split long entries. |
| **Outcome-Oriented Execution** (`outcome-oriented-execution.md`) | Planned rewrites and migrations with explicit phase boundaries. | Converge on the target architecture; do not preserve throwaway compatibility states. |
| **Experience First** (`experience-first.md`) | Product, UX or feature-scope tradeoffs. | Choose the user's experience over implementation convenience; fewer polished features over more rough ones. |
| **Exhaust the Design Space** (`exhaust-the-design-space.md`) | A novel interaction or architectural decision with no precedent. | Build two or three competing prototypes and compare them before committing. |
| **Build the Lever** (`build-the-lever.md`) | Any non-trivial work: edits, migrations, analyses, checks. | Build the tool that does or proves it; the tool is what a reviewer reruns. |

## Architecture

Where state, validation and compatibility live.

| Principle | Apply when | Rule |
|---|---|---|
| **Model the Domain** (`model-the-domain.md`) | Stateful logic, or code that branches a lot or repeats a shape assumption across files. | Encode the domain in a structure (state machine, typed model, registry, reducer, the right collection), not scattered conditionals. |
| **Boundary Discipline** (`boundary-discipline.md`) | Wiring validation, error handling, permissions or framework adapters. | Guards at system boundaries, privacy and permission included; trust internal types; keep business logic pure. |
| **Type System Discipline** (`type-system-discipline.md`) | Designing types or a signature in any typed language. | Make illegal states unrepresentable, brand primitives, parse at boundaries, exhaust variants; a value not known is absent. |
| **Make Operations Idempotent** (`make-operations-idempotent.md`) | Commands, lifecycle steps, network writes or loops that run amid crashes and retries. | Converge to the same end state however many times it runs and wherever the last run stopped. |
| **Migrate Callers Then Delete Legacy APIs** (`migrate-callers-then-delete-legacy-apis.md`) | Introducing a new internal API while old callers exist. | Migrate and delete in one wave; stored data changes only by an additive, versioned migration. |
| **Separate Before Serializing Shared State** (`separate-before-serializing-shared-state.md`) | Concurrent actors (agents and sessions included) might write the same file, branch, key or object. | Eliminate the sharing first; serialize only when one shared writer is a real invariant. |

## Verification

What counts as proof.

| Principle | Apply when | Rule |
|---|---|---|
| **Prove It Works** (`prove-it-works.md`) | After a task, before declaring it done. | Verify against the real artifact on the surface a person uses, not a proxy or "it compiles". |
| **Fix Root Causes** (`fix-root-causes.md`) | Debugging. | Trace each symptom to the first place the system went wrong; a guard is a fix only when the state it handles is legitimate. |
| **Sequence Work into Verifiable Units** (`sequence-verifiable-units.md`) | Multi-step work, and how commits and PRs are stacked. | Small units that each end in a check, verified before the next, ordered so the sequence proves itself. |
| **Test Behaviour, Not Implementation** (`test-behavior-not-implementation.md`) | Writing, changing or keeping a test. | Assert what callers can observe; a pinned test is never edited to make a change pass. |
| **Explain the Number** (`explain-the-number.md`) | Before you measure, and before you trust, report or act on a measured number. | Name what limits it and rule out that it measured something else; change the state and check the number moves. |

## Delegation

Keeping parallel and unattended work sane.

| Principle | Apply when | Rule |
|---|---|---|
| **Guard the Context Window** (`guard-the-context-window.md`) | Context fills up: large outputs, long files, repeated reads, fan-out planning. | Route bulk to subagents; keep conclusions in the lead's thread, not payloads. |
| **Never Block on the Human** (`never-block-on-the-human.md`) | Tempted to ask "should I do X?" on reversible work. | Proceed and present; pushing, merging, deleting, messaging and spending wait for the person's word. |

## Meta

| Principle | Apply when | Rule |
|---|---|---|
| **Encode Lessons in Structure** (`encode-lessons-in-structure.md`) | You write the same instruction twice, or a defect got past an instrument that could have caught it. | Encode it as a type, lint, check, test or script in the same change; text is the last resort. |

## Ours

Learned in Form Industries' own projects (`LESSONS.md` in the jstack source has the history).

| Principle | Apply when | Rule |
|---|---|---|
| **One Source, Many Outputs** (`one-source-many-outputs.md`) | One thing is shown or used in more than one form. | One description produces every view of it, and a test holds them together. |
| **Work the Claim a Second Way** (`work-the-claim-a-second-way.md`) | A check is meant to prove a calculation, conversion, geometry or model. | Check against an outside oracle, a hand calculation, a conserved quantity or both ends of a range. |
| **Grade Every Number** (`grade-every-number.md`) | A number is stored, computed or shown. | Measured, published, derived, estimate and placeholder are different; say which, and derive the derived. |
| **Score Before and After** (`score-before-and-after.md`) | A quality is being improved. | Score it first, and use the same captures, checks and files afterwards. |
| **Ratchet, Do Not Remind** (`ratchet-do-not-remind.md`) | A rule is broken twice, or a count should fall. | A check that fails without the rule; a baseline the count may not rise above. |
| **Write the Standard Before the Sweep** (`write-the-standard-before-the-sweep.md`) | A change across a whole application. | Write the rule and its check first, then land one pass proven before and after. |
| **Plan the Second Pass** (`plan-the-second-pass.md`) | Anything that must look or read as real. | The first pass is plainer than the reference; the second pass is in the plan, not a repair. |
| **Stop at Diminishing Returns** (`stop-at-diminishing-returns.md`) | Polish passes, loops and hillclimbs against a score. | When passes stop moving the score, stop and hand the next step to the person. |
| **Land Where the Person Looks** (`land-where-the-person-looks.md`) | Calling work finished, or opening a new track. | Finished means visible on the branch and surface the person runs. |
| **No Is an Answer** (`no-is-an-answer.md`) | Asked whether to do something, or shown an approach. | Give your real judgment; if an addition does not earn its place, say so. |

Source: adapted from pstack README.md (principles table) and skills/poteto-mode (Principles), MIT; changed for jstack.
