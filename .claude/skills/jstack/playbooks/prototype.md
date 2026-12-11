# Prototype

Use this when a decision can be settled by building something cheap and looking at it: which
layout, which interaction, which density, or for an empirical fork which behaviour, timing or
approach. A fork you could settle by running something is prototyped, not asked. You own the
design decision, not the code. The prototype is a throwaway instrument. The real build follows
**Feature** (`playbooks/feature.md`).

This is the one playbook where the "smallest change" of **Laziness Protocol**
(`principles/laziness-protocol.md`) and the verification bar invert. Speed over polish; code
quality does not matter; no planning. The rigour is in picking the right design cheaply. Propose
variations the person did not ask for, throw an approach away and try another.

1. **Scope the decision the prototype exists to make.** Which layout, which interaction, which
   density, or for an empirical fork which behaviour, timing or approach. No decision means no
   prototype: route to **Feature**.
2. **Gather references when the design space is open.** Search for prior art in the product's own
   kind of tool (other editors, other CAD viewports, other dashboards), summarize a board of themes,
   palettes and layouts, and let the person pick directions before building. Skip this when the
   direction is set. For an interface, the taste in `design/` and the project's design document
   bound the choices.
3. **Build throwaway in an isolated scratch folder,** separate from production source (the
   session's scratchpad, or a folder `project.md` names). For a visual decision, vanilla
   HTML, CSS and JS or the lightest stack that renders the idea, dependencies from a CDN, a dev server with hot reload,
   and
   the project's own tokens where the decision is about the product's look. For a behavioural or
   timing decision, the smallest script that exercises the question. No production framework, no
   tests, no abstractions.
4. **When comparing alternatives, build them behind one switcher** (buttons or a key press), each
   variant labelled. This is **Exhaust the Design Space** (`principles/exhaust-the-design-space.md`)
   made cheap.
5. **Verify on the matching surface.** For a visual decision, screenshot each variant, driven the
   way `project.md` says to drive the app (`harness.md`, "Driving the app"), and drive the
   interaction. For a behavioural or timing decision, observe the thing you are deciding: log the
   timing, print the output, watch the render. Here the observation is the test, not an assertion.
6. **Present alternatives, tradeoffs and a recommendation.** The output is the decision plus the
   throwaway artifact, not shippable code. Hand the chosen direction to **Feature** (or
   **architect**, `skills/architect.md`, for the shape) for the real build. Nothing from the scratch
   folder is committed to the product.

**Reply:** the variants explored, the evidence (screenshots for a visual decision, the observed
output or timing for a behavioural one), the tradeoffs, your recommendation and the scratch path.
Say plainly that the prototype is throwaway.

Source: adapted from pstack skills/poteto-mode/playbooks/prototype.md, MIT; changed for jstack.
