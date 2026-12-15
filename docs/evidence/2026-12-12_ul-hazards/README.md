# UL rules with hazard icons, detailed rule and test cards (2026-12-12)

Josh: "Can you apply appropriate icons for the UL rules such as flame ratings and electricity as well, make the cards
more detailed, and lay them out in an easy to read manner".

On the scratch stage `cert-highway` (invented parts, spends nothing) and on `#/design` → Rules and tests, day and night,
Chromium via Playwright at 1600×1000.

- `01_grid-*`: the grid at rest: the parts table, the checklist under it.
- `02_ul-rules-with-hazards-*`: the checklist up close: the hazard strip (Flame, Electrical, Marking, Documents, each
  with its rules and how many fail), then each rule with its icon, its clause in the standard, what it means, what it
  covers, the pips of its tests and where it was read; each test as column, operator and value, with its pass bar and
  the failing parts with what they had.
- `04_failing-test-*`: a failing test under the pointer.
- `10_` / `11_design-hazards-*`: `#/design`, an invented UL table whose rules have no standard heading, so they are
  laid out by what they guard against: Flame, Electrical, Temperature, Marking, Documents, Other.
- `12_design-narrow-viewer-*`: the same at 420 wide, as a viewer (tests stacked under their rule, no presses).
- `grid-*.mp4`, `design-*.mp4`: the same, recorded.

The stage's rules were given their hazards and clauses with `set_checklist_item` (the tool's new `hazard` and `clause`);
a checklist made before today gets its icons read off its words (`hazardOf`).
