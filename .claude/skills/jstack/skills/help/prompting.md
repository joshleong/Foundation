# Word the prompt

Read this before you help someone word a `/jstack` prompt, or when a run drifts and they want a one-line steer. **help** (`skills/help/README.md`) routes here.

A prompt states the intent and the check for done. The playbook supplies the steps, so a few plain sentences beat a spec.

## Put in

- **The goal.** Say what is wrong or what the person wants.
- **The done check.** It can pass or fail. "Make it better" and a duration are not checks. "The inspector shows the card's real fields and saving one survives a reload" is.
- **The proof to show.** Ask for the real command output, a screenshot or a video of the flow on the real surface (browser, desktop window, device), the stored value, or a before and after number.
- **What the person already knows.** A symptom, a repro step, a log, a link, a screenshot or the file that fails to import saves the agent a search.
- **The real constraints.** "repro first", "don't change any code yet", "zero behaviour change", "only tokens, no raw colours", and "let me review before proceeding" each change what the agent does.

## Leave out

- **The how.** Say what to achieve, and leave the agent room to find a better way.
- **A list of skills or steps.** A hand-written order drops or reorders steps the playbook keeps. Name a skill only to override one choice.
- **The person's theory of the cause,** until the agent restates the problem. A stated guess narrows the search.

## Load the context first

- For a noisy report, ask the agent to restate the underlying issue in its own words and in plain English before it does anything else (**in-your-own-words**). A misreading shows up before any code exists.
- In a fresh session, **recall** earlier work on the topic. Old sessions hold context that the new agent lacks.
- Before a change to unfamiliar code, ask **how** for the mechanics and **why** for the reasons. An agent with no traced model fixes the symptom at the first plausible spot.
- Ask **teach** to make the case for a choice, as in "convince me it fixes the cause and not the symptom". A case is easier to check than a summary.

## Design before the plan

- Never take the first design. Ask for prototypes of a few options, with screenshots or videos for UI, and pick from the evidence. For a surface, the design skill's specimen page comes first: the component alone, at every width and theme, before any screen uses it.
- Let prototypes answer the open questions. Do not review an abstract plan adversarially, because reviewers invent risks that never happen.
- For a shared package or API, ask for the README or a tutorial first, then work back to the code. The doc becomes the target the agent checks itself against.
- Ask for the plan only after the design is settled. Each step of the plan ends in a check.

## Follow up short

- "do it", "continue", and "keep going until done" are whole prompts once the session holds the task.
- Start with "new task" when the subject changes. Otherwise the agent treats the message as the next step of the last task.

## Before stepping away

- Say "I'm going to bed" or "I'm stepping away" so the agent stops asking about reversible choices.
- Write done as checks every iteration can run, and give `/loop` that predicate, not a duration.
- Ask for a fresh worktree off a named base.
- Pre-answer what the agent would stop for, such as "don't ask me before committing". Pushing, merging, releasing, deleting data, messaging anyone and anything paid still wait for your word unless you give it in the prompt, and `project.md` may forbid even that.
- Ask for a decision log to audit later (**show-me-your-work**).
- Give an exit: "if you're truly stuck after a few hours, stop and write up why".

## Steer in one line

- Restate the goal: "I said the goal is to repro. I did not ask for a fix yet."
- Name the principle: "apply prove it works. Show me the real output, not the build log."
- Name the rule: "write the decision before the restyle. What is this panel for?"
- A principle name works because the agent already read the rule. Its reply names the decision the rule changed.

Source: adapted from pstack skills/poteto-help references/prompting.md, MIT; changed for jstack.
