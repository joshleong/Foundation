# How

Use for "how does X work", for a code walkthrough before changing something, and for placement,
ownership and layering questions ("where should this live", "which package owns this", "is this the
right layer"). It explains a subsystem's architecture, its runtime flow and the mental model a new
contributor needs. For motivation ("why was it built this way"), use **why** (`skills/why.md`).

If the scope is ambiguous, state your interpretation and explore. The person can redirect.

## 1. Explain

Start one read-only subagent that explores and explains in one pass. `harness.md` names the agent
type and model for read-only search; the brief also says "do not edit files", and you check the
working tree is unchanged afterwards. Give it the person's question, the repository path, a pointer
to `project.md` for the layers and their names, and this brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and
> write an explanation that a senior engineer unfamiliar with this area could read and walk away
> with a solid mental model. They should understand the architecture well enough to start working
> in it confidently. You have read-only access to the codebase. Cite real `file:line` locations for
> every claim about the code, and say where you inferred something instead of reading it.

When the question is narrow and you already know which files hold the answer, read them yourself
instead of starting an agent (**Guard the Context Window**,
`principles/guard-the-context-window.md`).

## 2. Present

Present the subagent's output. Light edits for clarity, or context from the conversation, are fine.
Do not substantially rewrite it. Check two or three of its `file:line` citations before you present
it; a citation that does not resolve means the explanation is re-run, not patched.

Source: adapted from pstack skills/how, MIT; changed for jstack.
