# Audit: the technical check

Use this to check what can be measured in the built surface: accessibility, keyboard and focus,
contrast, hit targets, reduced motion, performance, theming, adaptation and the integrity of the
implementation. It documents; it does not fix. Its findings go to the craft files and
`playbooks/design.md` to be fixed. It is a code-level and measurement-level audit, not a design
critique (that is `design/review/critique.md`). The second half covers native iOS and Android apps.

## The scan

Check five dimensions and score each 0 to 4. Measure in the running product through the session's
browser tool, run the gates `project.md` names, and read the source. When the app cannot run and
committed screenshot fixtures exist, check them and their freshness against the current tokens and
components.

### 1. Accessibility

**Check:**

- **Contrast:** text under 4.5:1, or under 3:1 for large text (7:1 for AAA); controls, icons, focus
  rings and chart marks under 3:1; measured against the real background, in every state and both
  themes.
- **Reduced motion:** `prefers-reduced-motion` has a deliberate alternative that keeps state changes
  and hierarchy legible. Flag a global "0.01 ms on everything" that destroys useful feedback,
  flashing above three times a second, and motion that blocks focus, reading or the task
  (`design/motion/`).
- **Names, roles and states:** interactive elements with no role, no accessible name, or no state
  (`aria-pressed`, `aria-expanded`, `aria-selected`, `aria-checked`, `aria-disabled`); icon-only
  buttons without a name; custom widgets without the matching pattern (a toolbar, a tree, a grid,
  a menu, a tab list).
- **Keyboard:** see "Keyboard and focus" below.
- **Semantics:** heading levels that skip; missing landmarks (`main`, `nav`, regions with names);
  `div`s acting as buttons or links.
- **Text alternatives:** pictures, icons that carry meaning, charts and canvases without a text
  alternative; decorative pictures that are not hidden.
- **Forms:** inputs without labels; errors not tied to their field (`aria-describedby`) or not
  announced; required fields not marked.
- **Announcements:** live regions for loading, saved, errors and arriving messages; not so many that
  a screen reader never stops talking.

**Score:** 0 inaccessible (fails WCAG A); 1 major gaps (few names, no keyboard path); 2 partial (some
effort, significant gaps); 3 good (WCAG AA mostly met, minor gaps); 4 excellent (WCAG AA fully met,
near AAA).

### 2. Performance

**Check:**

- **Layout thrashing:** layout properties read and written in loops.
- **Expensive animation:** layout properties animated casually; unbounded blur, filter or shadow
  effects; effects that visibly drop frames.
- **Missing optimisation:** images not sized or lazy-loaded; assets not compressed; long lists not
  virtualised.
- **`will-change` overuse:** applied broadly or left on at rest.
- **Bundle:** unnecessary imports, unused dependencies, heavy code in the first load.
- **Rendering:** needless re-renders; missing memoisation; work on the main thread during drags.
- **The project's performance gate** (`project.md`) and its numbers.

**Score:** 0 severe (thrash, nothing optimised); 1 major (no virtualisation, expensive animation); 2
partial; 3 good (minor improvements possible); 4 excellent (fast, lean). Details:
`design/craft/performance.md`.

### 3. Theming

**Check:**

- **Hard-coded values:** colours, sizes, radii, durations not from tokens.
- **The night theme:** missing night values; contrast failures at night; shadows that vanish and
  take the hierarchy with them.
- **Token misuse:** a primitive token used where a semantic one belongs; a state colour used for
  decoration.
- **Theme switching:** values that do not update when the theme changes while the app runs.
- **Forced colours:** focus, selection and state still visible in Windows high-contrast mode.

**Score:** 0 no theming (everything hard-coded); 1 minimal tokens; 2 partial (tokens exist, used
inconsistently); 3 good (minor hard-coded values); 4 excellent (a full token system, both themes
composed).

### 4. Adaptation

**Check:**

- **Fixed widths** that break narrow windows; regions that squeeze instead of fold.
- **Hit targets:** interactive targets under 24 by 24 CSS px fail WCAG 2.2 AA (SC 2.5.8) unless an
  exception applies: spacing, an equivalent control, inline text, the browser's own styling, or an
  essential size. The spacing exception passes when a 24 CSS px circle centred on the target's box
  overlaps no other target and no other undersized target's circle. On touch, 44 by 44 is the bar
  (iOS 44 pt, Android 48 dp).
- **Touch that breaks:** custom sliders, drag surfaces, resize handles and scrollable strips whose
  primary gesture fails under touch, that swallow page scroll or lose the drag to it, or that stay
  stuck after an interrupted gesture. Code signs: mouse-only handlers; no `touch-action` on a
  pointer-event drag surface; drag state nothing clears on `pointercancel`, `lostpointercapture` or
  `blur`. Exercise the gesture when the browser tool can synthesize touch (a rendered viewport
  proves layout, not the gesture); say what produced the evidence and what stayed untested.
- **Horizontal scroll** on narrow windows, outside regions designed to scroll.
- **Zoom and text scaling:** layouts that break at 200 % or with a larger system text size.
- **Missing bands:** no structure for narrow or very wide windows.
- **High density:** blurry hairlines at fractional positions; 1x rasters on 2x screens; canvases not
  sized by `devicePixelRatio`.

**Right to left,** on surfaces that declare `dir="rtl"` on `html` or `body` (flag only where the
rendered result is actually wrong):

- **Physical directional properties:** `margin-left` and `right`, `padding-left` and `right`,
  `text-align: left` and `right`, `float`, `border-left` and `right` where logical ones
  (`margin-inline-start`, `padding-inline-end`, `text-align: start`, `border-inline-start`) are
  expected. A direction-scoped override such as `[dir="rtl"] .x { margin-right: 1rem }` is right only
  if it also clears the opposite base property (`margin-left: 0`); otherwise both apply.
- **Physical positioning:** `left` or `right` instead of `inset-inline-start` or `inset-inline-end`.
  `left: 50%; transform: translateX(-50%)` centres correctly in both directions; replacing `left`
  with `inset-inline-start` there breaks the centring, because `translateX` does not mirror.
- **Directional icons:** arrows and chevrons pointing the wrong way for the reading order. A page
  built only for right to left may ship icons already drawn the right way; check the rendered icon
  before calling a missing flip a defect.
- **Scope:** `lang` alone does not set direction (browsers take it from `dir`), but an RTL-script
  `lang` (`ar`, `fa`, `ur`, `ps`, `ckb`, `he`, `yi`, `ug`, `sd`, `dv`) with no `dir` is worth noting.

**Score:** 0 one size only; 1 major issues; 2 partial (works narrow, rough edges); 3 good (minor
target or overflow issues); 4 excellent (every window size, proper targets, gestures work under
touch). On RTL surfaces, one less for pervasive rendered RTL failures.

### 5. Implementation integrity

Run the project's design gates and check each finding in place. Look for repeated shortcuts in the
implementation, drift from the design system, misleading or decorative content, and structure that
could belong to any product. Hold the surface against `design/craft/craft-floor.md` and
`design/review/tells.md`. Keep measured findings apart from visual judgment, and call out false
findings.

**Score:** 0 systemic drift; 1 major repeated failures; 2 several verified issues; 3 minor isolated
issues; 4 coherent and intentional.

**A desktop app** (Electron, Tauri on Windows, another CEF or WebView2 shell): launch it with a
debugging port on 127.0.0.1 only (`--remote-debugging-port=9222`, or
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`), never exposed beyond the
machine, seed the state to audit, keep the window on screen (a hidden one skips the pixel contrast
reads), and measure and capture through that port. Leave the window as you found it. Tauri on macOS
and Linux exposes no such port: audit the source and say the rendered checks did not run.

## Keyboard and focus

The keyboard path is checked by hand on every audit, because no scan proves it.

- **Everything reachable.** Every action a pointer can take has a keyboard path: drag has a move
  command or arrow keys on the focused item; a canvas has keyboard selection and nudging; a hover
  menu has a focus equivalent.
- **A sensible order.** Tab follows the visual and reading order, region by region. Positive
  `tabindex` values are a fault.
- **Composite widgets are one stop.** A toolbar, a tab list, a tree, a grid, a menu bar and a radio
  group take one Tab stop, and arrow keys move inside them (roving `tabindex` or
  `aria-activedescendant`). Home and End go to the ends; type-ahead finds items in long lists.
- **Focus is visible.** Every focusable element shows a ring of at least 2 px with 3:1 contrast
  against what is around it, not removed with `outline: none` and nothing in its place. `:focus-visible`
  keeps the ring off pointer clicks where that is the platform's habit.
- **Focus is managed.** Opening a dialog or a popover moves focus into it; it is trapped there while
  open; closing returns focus to what opened it. Deleting the focused item moves focus to a
  neighbour, not to the top of the page. A route or view change puts focus at the new content's
  start.
- **No traps.** Focus never gets stuck in an element (an embedded editor, an iframe, a canvas) with
  no key to leave; where a region takes Esc or Tab for itself, its way out is documented in its
  hint.
- **Esc leaves the top overlay only** (`design/panels.md`).
- **Shortcuts do not collide** with the browser, the operating system or assistive technology, are
  listed in the shortcut sheet, and single-key shortcuts can be turned off or work only when the
  relevant region has focus (WCAG 2.1.4).
- **Skip past repetition:** a way to jump past long repeated navigation to the work.

## Hit targets

Measure the target, not the mark: the clickable box of each control, including padding and any
pseudo-element that extends it.

- 24 by 24 CSS px at least everywhere (with the spacing exception above).
- 44 by 44 on touch, with space between neighbours.
- Small marks (a 12 px close glyph, a 6 px handle) get a larger invisible target; check the target
  does not overlap a neighbour's.
- A resize handle or a divider has a target at least 8 px across even when its line is 1 px.
- Targets that move under the pointer (on hover, on load) are a fault: hovering never moves a
  neighbour or the hovered element out from under the pointer.

## The report

### Audit score

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | ? | the most serious issue, or "none" |
| 2 | Performance | ? | |
| 3 | Theming | ? | |
| 4 | Adaptation | ? | |
| 5 | Implementation integrity | ? | |
| | **Total** | **??/20** | **band** |

**Bands:** 18 to 20 excellent (minor polish); 14 to 17 good (address the weak dimensions); 10 to 13
acceptable (significant work needed); 6 to 9 poor (a major overhaul); 0 to 5 critical (fundamental
issues).

### Integrity verdict

Start the prose here. Pass or fail: does the implementation express a coherent system made for this
product? Cite verified evidence.

### Summary

- The audit score and band.
- The number of issues by severity (P0, P1, P2, P3).
- The three to five most serious issues.
- The recommended next steps.

### Findings by severity

Tag every issue P0 to P3:

- **P0 blocking:** prevents the task. Fix at once.
- **P1 major:** significant difficulty, or a WCAG AA failure. Fix before anyone else sees it.
- **P2 minor:** an annoyance with a workaround. Fix in the next pass.
- **P3 polish:** no real effect on people. Fix if there is time.

For each issue:

- **[P?] Name**
- **Where:** component, file, line
- **Dimension:** accessibility, performance, theming, adaptation or integrity
- **Effect:** how it affects people
- **Standard:** the WCAG criterion or platform guideline it breaks, if any
- **Fix:** how to fix it
- **Read:** the craft file for the fix

### Patterns

Recurring problems that point at a systemic gap rather than a one-off: "hard-coded colours in 15
components; they belong on tokens", "touch targets under 44 px throughout the phone layout". A
pattern is fixed at its root (a token, a shared component), not instance by instance.

### What works

Good practice to keep and repeat.

### Next steps

In priority order (P0, then P1, then P2), each with its findings and the craft file that holds the
fix, ending with `design/review/polish.md` when any fix was recommended. Keep P3s few: a long tail of
minor issues buries the ones that matter. Run the audit again after fixes to see the score move.

**Avoid:** issues without their effect; generic recommendations; skipping what works; making
everything P0; false findings reported without checking.

### Save it

After delivering the report in the reply, save it (from the score table to the next steps) in the
surface's evidence folder as `audit.md`, with the date, the scores, the total of 20 and the count by
severity. Mention the path in one line. Saving never replaces delivering the report first.

## Native apps

For a native iOS, iPadOS or Android app (SwiftUI, UIKit, Compose, React Native, Flutter), audit from
the source and the device captures; no browser measurement applies. Score against the native section
of `design/craft/adapt.md` (both platforms for an app that ships to both). The report keeps the same
shape as above.

### 1. Accessibility (VoiceOver, TalkBack)

- **Missing labels:** interactive elements without accessibility labels, traits or roles, or state.
- **Reading and focus order:** illogical traversal, unreachable controls, focus lost on navigation.
- **Text scaling:** fixed point sizes defeating Dynamic Type, px instead of sp; layouts that clip or
  overlap at large sizes.
- **Targets:** under 44 pt (iOS) or 48 dp (Android), or crammed.
- **Reduce Motion ignored:** parallax and large slides with no crossfade alternative.
- **Contrast:** text failing in either appearance.

**Score:** 0 screen reader unusable; 1 major gaps (unlabelled controls, no scaling); 2 partial (labels
exist, order or scaling breaks); 3 good; 4 excellent (labelled, ordered, scales cleanly, Reduce
Motion honoured).

### 2. Performance

- **Slow start:** heavy work before the first frame.
- **Lists not recycled:** long content without FlatList, LazyColumn or List recycling.
- **Main-thread jank:** synchronous work in scroll or gesture paths; dropped frames at 60 or 120 Hz.
- **Wasted rendering:** needless re-renders (React Native) or recompositions (Compose); missing
  memoisation or keys.
- **Images:** full-size images decoded for thumbnails; no caching.
- **Weight:** a bloated bundle or binary; unused dependencies.

**Score:** 0 janky everywhere; 1 major (lists not recycled, slow start); 2 partial; 3 good; 4
excellent.

### 3. Appearance and theming

- **Hard-coded colours** instead of semantic system colours (iOS), Material colour roles (Android)
  or the project's tokens.
- **A broken dark appearance:** missing dark variants, poor contrast, quick inverts.
- **Dynamic Colour** (Android 12 and later): no static fallback, or ignored where it fits.
- **Off-platform materials:** hand-rolled blur where system materials or tonal elevation are
  expected.

**Score:** 0 everything hard-coded; 1 minimal tokens; 2 partial; 3 good; 4 semantic throughout, both
appearances designed.

### 4. Platform conformance

Against the native section of `design/craft/adapt.md`, including its trust tests:

- **Broken system gestures:** edge-swipe back disabled (iOS), predictive Back hijacked (Android).
- **Inset violations:** content under the notch, Dynamic Island, home indicator, status bar or
  keyboard.
- **Off-platform navigation:** custom global navigation, overloaded tab bars, one platform's patterns
  on the other.
- **Web-shaped controls:** HTML-style buttons, custom toggles, hover-dependent affordances.
- **Icon drift:** mixed icon sets instead of SF Symbols or Material Symbols.
- **System drift:** repeated shortcuts or decorative patterns that fight the product, the platform
  or the design system.

**Score:** 0 a web port; 1 heavy violations (three or four kinds); 2 some (one or two noticeable); 3
mostly conformant; 4 fully native (a fluent person trusts every screen).

### 5. Adaptivity

- **Stretched phone layouts** on tablets instead of size classes.
- **Orientation:** landscape clipped, ignored, or locked without reason.
- **Keyboard:** inputs hidden behind the keyboard; no inset adjustment.
- **Multitasking:** Split View or multi-window breaking the layout.
- **Foldables:** layouts that ignore the hinge and posture.

**Score:** 0 one screen size only; 1 major breakage; 2 partial; 3 good; 4 adapts across sizes,
orientations and windowing.

**Native report:** the same table with the five native dimensions; a **platform conformance
verdict** in place of the integrity verdict (does it read as a native app or a ported website? list
the violations plainly); findings cite the HIG or Material rule they break; saved the same way.

Source: adapted from impeccable reference/audit.md and reference/audit.native.md, Apache-2.0; changed for jstack.
