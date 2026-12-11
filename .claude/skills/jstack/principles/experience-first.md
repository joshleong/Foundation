# Experience first

Apply when product, UX or feature-scope tradeoffs come up. Choose the user's experience over
implementation convenience; ship fewer polished features over more rough ones.

## The rule

When implementation convenience conflicts with the experience of the person using the work, choose
the experience.

- Every feature, control and option must be justified. A setting is a decision handed to the user;
  make it for them when you can.
- Ship less, ship better. A polished experience with three features beats a rough one with ten.
- Prototype before committing. Design decisions are cheaper in a throwaway sketch than in
  production code (**Prototype**, `playbooks/prototype.md`).
- Get the details right: transitions, alignment, spacing, feedback, empty, loading and error
  states. The design playbook and `design/` carry the detail.
- Tighten the core loop. Every feature serves the central workflow or gets out of its way.

## Who the user is

The user is whoever consumes the work. For an interface that is the person at the screen. For a
library or an internal API it is the colleague who imports it. The engineer who maintains the code
next is a user too. Weigh their experience the same way, and explain the impact of a change from
their side: what they can now do, what they no longer have to do, what they will see.

## Sequence and target

Foundations serve the experience. **Foundational Thinking** (`principles/foundational-thinking.md`)
governs the sequence of work. This principle governs the target.

Source: adapted from pstack skills/principle-experience-first, MIT; changed for jstack.
