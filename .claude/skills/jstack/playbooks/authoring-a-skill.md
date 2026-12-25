# Authoring a skill

Use this when you write or change a skill: a jstack file under `skill/`, a project's own playbook
under `projects/<app>/`, or any other `SKILL.md`. You own the skill's voice.

1. **Draft it with the authoring skill the session has** (`harness.md`, "Tools": the
   `skill-creator` skill where it is installed). A jstack file follows the rules for files under
   `skill/` (a `#` heading and one paragraph saying when to use it, no front matter except
   `SKILL.md`, the source line at the end) and `writing.md`.
2. **Validate the skill.** Front matter, where the file has it, has `name` and `description`, and
   the description names when to use it. Every referenced file exists. Every link to another skill,
   playbook or principle resolves. Nothing in the core names one repository's files, commands or
   people; that belongs in `projects/<app>/`. No doubled curly brace appears except around a dial
   the installer writes, because the installer reads every such pair as a dial.
3. **Write test cases if the change is structural** (a new route, a renamed file, a rule a check can
   hold). Skip them if the change is subjective. For a change whose effect on agents is the
   question, run **Eval** (`playbooks/eval.md`). For ongoing improvements to how jstack picks
   and proves a workflow, start with **SkillOpt** (`playbooks/skillopt.md`).
4. **Stop, or open the PR on the person's word.** Order the commits. Pushing and opening a PR wait
   for the person's word for this task; with it, run **Opening a PR**
   (`playbooks/opening-a-pr.md`). A jstack change is made in the jstack source and installed again,
   never edited in an installed copy.

When in doubt, delete. Keep only prose that changes a decision. Tell the reader to do the thing and
skip the reason; explain only when the rule is confusing without one. Match the tone to the scope.
Point at structural sources (types, READMEs, config) per **Encode Lessons in Structure**
(`principles/encode-lessons-in-structure.md`), and prefer a check that holds a rule to more text
that repeats it. Delegate to other skills by path; do not restate them. A workflow you keep hitting
that no skill captures: propose a new skill. A correction from the person becomes a rule in the
same way: their words, dated and quoted, where the project keeps them, and the general form as a
proposed change to the jstack source.

**Reply:** a summary of the skill, the key design decisions, and the validation notes.

Source: adapted from pstack skills/poteto-mode/playbooks/authoring-a-skill.md, MIT; changed for jstack.
