# Adapt: windows, panes, zoom, input and platforms

Use this when a surface must work in a context it was not drawn for: a narrow window or a half
screen, a split pane, an ultrawide monitor, 200 % zoom, a touch screen or a pen, a high-density
display, a desktop shell instead of a browser tab, a tablet or a phone, or a native iOS or Android
build. The trap is treating adaptation as scaling. The job is rethinking the surface for the new
context. `playbooks/design.md` asks for captures at every width and theme `project.md` names; this
file is what to do with them.

## Assess

1. **The source context.** What was it drawn for (a wide desktop window, a mouse, a fast machine)?
   What assumptions did that make? What works well now?
2. **The target context:**
   - **Window:** narrow, half screen, full screen, ultrawide, a small floating panel.
   - **Input:** mouse, trackpad, touch, pen, keyboard only, a screen reader.
   - **Display:** size, density (1x, 1.5x, 2x, 3x), orientation.
   - **Connection:** fast, slow, offline.
   - **Use:** at a desk for hours, a glance on a tablet in a workshop, one hand on a phone.
   - **Expectations:** what people expect on this platform.
3. **What breaks:** what will not fit (content, navigation, features); what will not work (hover on
   touch, small targets); what is out of place (desktop patterns on a phone, phone patterns on a
   desktop).

## Window sizes

An app window is resized, snapped to half the screen, and put on monitors from a laptop to an
ultrawide. Design the structure for each band.

- **Content-driven breakpoints.** Start narrow, widen until the design breaks, and add a breakpoint
  there. For a tool, three or four bands usually suffice: narrow (under about 640 px, a snapped or
  phone-sized window), medium (640 to 1024, half a laptop screen), wide (1024 to 1600), very wide
  (above 1600). The project's own bands outrank these.
- **Respond to the container, not only the window.** A component that appears in a narrow side
  panel and in a wide main region uses container queries, so it adapts to the space it has.
- **What changes at each band** is structural (`design/craft/layout.md`, Regions and the frame):
  inspector folds into a toggle, then the side list becomes a drawer, toolbars fold their least-used
  groups into a menu, tables pin their first column and scroll the rest, multi-column forms become
  one column.
- **Very wide windows do not stretch text.** Running text keeps its measure; extra width goes to
  the work (more of the canvas, more table columns, a detail pane beside a list), never to wider
  paragraphs or bigger gaps. Cap the width of reading regions.
- **The narrowest supported window still works.** Every core function is reachable; nothing
  overlaps; nothing scrolls sideways except a region designed to (a wide table, a timeline).

## Split panes

- Every pane has a minimum width under which it folds rather than squeezes its content into
  nonsense.
- The work pane is the last to shrink.
- Sizes are remembered per person, and restored on the next launch; a double-press on the divider
  returns to the default.
- When two panes would each fall under their minimum, one folds and leaves a toggle where it was.
- Panes respond to their own width (container queries), so the same panel works docked left, docked
  right or floated.
- The divider's target is at least 8 px across, even when its line is 1 px; its cursor shows it can
  be dragged; it can be moved with the keyboard when focused.

## Zoom levels

Three different zooms, each with its own rule.

- **Browser or app zoom** (Ctrl plus and minus): the whole interface scales. At 200 % (WCAG 1.4.4)
  nothing is cut off, overlaps or needs scrolling on two axes for text (WCAG 1.4.10 asks for reflow
  at the width equivalent of 320 CSS px). Test at 125, 150 and 200 %.
- **The operating system's text size** and Dynamic Type or sp scaling: text grows, the layout must
  let it. Fixed heights on text containers break here.
- **Canvas zoom** (the work scales, the chrome does not): toolbars, handles, selection rings and
  labels keep their screen size; hit targets on the work stay usable at every zoom; text on the work
  stays legible across the zoom range people use and gives way when it cannot (`design/craft/layout.md`,
  Canvases).

## Touch and pen

**Detect the input, not the screen size.** A laptop can have a touch screen; a tablet can have a
keyboard and a trackpad.

```css
/* Fine pointer: mouse, trackpad */
@media (pointer: fine) {
  .button { padding: 8px 16px; }
}

/* Coarse pointer: touch, and some pens */
@media (pointer: coarse) {
  .button { padding: 12px 20px; }  /* a larger target */
}

/* The device can hover */
@media (hover: hover) {
  .card:hover .card-surface { transform: translateY(-2px); }  /* move a child; the card stays the target */
}

/* The device cannot hover */
@media (hover: none) {
  .card { /* no hover-only behaviour: show the action, or use press */ }
}
```

- **Never rely on hover for a function.** Touch cannot hover. An action revealed on hover is shown
  persistently, or on press, under a coarse pointer.
- **Targets:** at least 24 by 24 CSS px everywhere (WCAG 2.5.8, with its spacing exception); 44 by
  44 on touch (iOS 44 pt, Android 48 dp), with space between neighbours.
- **Gestures have alternatives.** A pinch, a two-finger pan or a long press is matched by a visible
  control or a menu row.
- **Pen:** pressure and tilt where the tool draws; hover where the pen supports it (a pen can show a
  cursor before touching); palm rejection by ignoring large contact areas while the pen is active;
  a pen tap is a click, not a drag.
- **Custom controls** (sliders, drag surfaces, resize handles, scrollable strips) declare
  `touch-action` for their axis and handle pointer events, not mouse events only
  (`design/craft/states.md`, interrupted gestures).
- **Feedback on press,** not only on hover: a tone step when the finger lands.
- **Thumb reach** on phones and held tablets: the primary actions lower on the screen.

## High-density displays

- **Hairlines are a pixel on the device, or a pixel in CSS, by choice.** A 1 CSS px line is 2 device
  pixels at 2x; the house's hairline is 1 CSS px unless the project says otherwise. A 0.5 px line
  vanishes at 1x. Never position a hairline at a fractional coordinate (a transform with a half
  pixel, a centred element with an odd width): it blurs into two grey lines.
- **Icons are vectors** (SVG or an icon font drawn for the grid), aligned to whole pixels at their
  usual size.
- **Raster images** come at 1x and 2x at least (`srcset` with width descriptors, or the shell's
  asset scaling); a 1x thumbnail looks soft on most current screens.
- **Canvas and WebGL** size their backing store by `devicePixelRatio` and redraw when it changes
  (a window dragged to a monitor with another density).
- **Mixed-density setups:** the same window moved between a 1x and a 2x monitor must re-render
  crisp, without a restart.

## Desktop shells

When the product runs in a desktop shell (Tauri, Electron, a native wrapper), it is an app, not a
tab, and people expect app behaviour.

- **Window chrome:** a custom title bar keeps the platform's window controls in their place (left on
  macOS, right on Windows), a drag region that does not swallow clicks on controls inside it, and a
  double-click to maximise.
- **Menus:** the application menu on macOS holds the standard items (About, Settings, Hide, Quit)
  and the app's commands with their shortcuts; on Windows and Linux, the commands live in the app.
- **Shortcuts** use Cmd on macOS and Ctrl elsewhere, and never shadow the operating system's own.
- **Files:** drag and drop from the desktop, open-with, recent files, native open and save dialogs.
- **Theme:** follow the system's light and dark setting and accent colour where the product allows,
  and react when it changes while the app runs.
- **Window state:** size, position, maximised state and which monitor are restored on launch, and
  corrected if that monitor is gone.
- **No browser leftovers:** no text selection on chrome, no image dragging out of the UI, no
  right-click "Inspect" in a release build, no page-style scroll bounce on the frame.
- **Start fast:** the first window appears with its frame drawn at once, then fills
  (`design/craft/performance.md`).
- A web app running in a browser tab keeps its browser behaviours (back button, links that open in
  a new tab, find in page); `project.md` says which a product is, and the two must not be mixed.

## Tablets and phones on the web

**Phone (desktop to small):**

- Layout: one column; stacked instead of side by side; full-width components; navigation at the
  bottom or behind a menu.
- Interaction: 44 px targets, not hover-dependent; swipe where it is natural (lists); bottom sheets
  instead of dropdowns; controls in thumb reach; more space between targets.
- Content: progressive disclosure; the primary content first, secondary in tabs or folds; shorter
  text; 16 px text in inputs.
- Navigation: a drawer or bottom bar; less depth; a sticky header for context; a back control in the
  flow.

**Tablet (the hybrid):**

- Two columns (not one, not three); side panels for secondary content; a list and its detail side by
  side; structure that changes with orientation.
- Both touch and pointer; 44 px targets but denser than a phone; drawers for side navigation;
  multi-column forms where they fit.

**Desktop (small to desktop):**

- Several columns; navigation always visible; several panels at once; maximum widths so nothing
  stretches to 4K.
- Hover for extra information, keyboard shortcuts, right-click menus, drag and drop, multi-select
  with Shift and Ctrl or Cmd.
- More information up front: wider tables, richer charts, longer descriptions.

**Safe areas** on phones (the notch, rounded corners, the home indicator):

```css
body {
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
  padding-left: env(safe-area-inset-left);
  padding-right: env(safe-area-inset-right);
}

/* With a floor */
.footer {
  padding-bottom: max(1rem, env(safe-area-inset-bottom));
}
```

Enable it in the viewport tag:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

**Images by width and density:**

```html
<img
  src="preview-800.jpg"
  srcset="preview-400.jpg 400w, preview-800.jpg 800w, preview-1200.jpg 1200w"
  sizes="(max-width: 768px) 100vw, 50vw"
  alt="The run's last frame"
>
```

`srcset` lists the files with their real widths; `sizes` says how wide the image will show; the
browser picks by width and pixel density. Use `<picture>` only when the crop itself must change.

**Tables on a phone:** keep a table a table where comparison across rows matters (pin the first
column, scroll the rest); turn rows into stacked cards only where each row is read alone.

**Print** (a report, a table, a drawing a person prints): page breaks at logical points; navigation
and controls removed; colour reduced; full URLs and folded content expanded; page numbers, the
title and the print date in the margins; charts in a print-safe form.

## Right to left

Use logical properties (`margin-inline-start`, `padding-inline`, `inset-inline-start`) so the layout
mirrors with `dir="rtl"`. Mirror directional icons (back, forward, a progress direction), but not
icons of real objects (a clock, a play button for media), and not numbers or code. Check the rendered
result, not only the CSS (`design/review/audit.md` has the rules for what to flag).

## Implement

- **Mobile first in CSS:** base styles for the narrowest, `min-width` queries layering up.
- **Grid and flex** to reflow; container queries for components; `clamp()` for spacing between
  bounds, never for UI type (`design/craft/type.md`).
- **Hide with care:** `display: none` still downloads what is inside; do not ship a hidden heavy
  component to a phone.
- **Load progressively:** core content first, heavier parts as space and connection allow; lazy-load
  what is off screen.
- **One information architecture across sizes.** The same things are in the same places, only
  arranged differently.

**Avoid:** hiding core functionality on small screens (if it matters, make it work); assuming a
desktop is a fast machine; separate code bases per size; ignoring landscape and tablets; generic
breakpoints instead of the content's own; forgetting touch on desktop.

## Verify

- **Real devices and windows:** a phone, a tablet and a desktop where the product ships to them;
  the desktop app at its narrowest supported window, half screen and full screen on a laptop and on
  a large monitor.
- **Both orientations** on touch devices.
- **Browsers and shells:** each engine the product supports (Chromium is not WebKit).
- **Inputs:** mouse, touch, pen where supported, keyboard only.
- **Zoom:** 125, 150 and 200 %, and the system text size raised.
- **Density:** a 1x and a 2x display; a window moved between them.
- **Slow connections:** throttled.

**Custom controls** (sliders, drag surfaces, resize handles, scrollable strips) need their gesture
exercised, not only a screenshot, in the same batch as the checks above:

- **Primary gesture:** tap it and confirm it responds, then drag it with the target input; the drag
  must complete, not just start.
- **Scroll across it:** a swipe along the page's scroll axis across the control scrolls the page or
  container without moving the control; a drag that starts on the control along its axis moves the
  control, not the page. Neither failure throws an error, so try both.
- **Evidence:** say what produced it: an emulated viewport, synthesized touch through the browser
  tool, which engine, or a physical device. Screenshots and resized windows prove layout, never a
  gesture. Name what stayed untested; unreachable hardware is a reported gap, not a blocker.

When the surface feels native to each context, finish with `design/review/polish.md`.

## Native apps

For a product that ships as a native iOS, iPadOS or Android app (SwiftUI, UIKit, Jetpack Compose,
React Native, Expo, Flutter). On native, the platform's guidelines govern structure, navigation and
interaction in every mode; the product's look comes through the layer the platform leaves open
(tint, type, motion, content).

### Adapting between native contexts

- **Phone to tablet: restructure, do not stretch.** A scaled-up phone UI on a tablet is the failure.
  Use size classes (iOS) or window size classes (Android) to switch structure. Navigation changes
  shape: a tab bar may become a sidebar on iPad; Android's navigation bar becomes a rail or drawer
  at expanded width. Use the width: split view, list and detail side by side, multi-column grids,
  popovers where the phone used sheets. Multitasking is a size, not an edge case: Split View and
  multi-window hand you a phone-width window on a tablet.
- **Orientation and foldables:** landscape restructures (panes side by side, controls moved); never
  clip or letterbox; lock orientation only when the task truly demands it. On foldables, react to
  posture and hinge through window size classes; test folded, unfolded and tabletop.
- **iOS to Android and back: translate idioms, never transplant them.**

  | iOS | Android |
  |---|---|
  | Tab bar | Navigation bar, rail or drawer |
  | Edge-swipe back, back chevron | Predictive Back gesture and button |
  | Switch, segmented control, system pickers | Material switch, chips, Material pickers |
  | Action sheet | Bottom sheet or Material dialog |
  | SF Symbols, SF Pro, Dynamic Type | Material Symbols, Roboto, sp scaling |
  | Semantic system colours, materials | Material colour roles, tonal elevation |
  | System push and sheet transitions | Container transform, shared axis, fade through |

  Rebuild navigation and controls in the target's vocabulary; carry the product's palette intent,
  type accent and motion character through the target's theming.
- **Web to native: reconform, do not reflow.** Replace web navigation with the platform's model,
  HTML-shaped controls with platform controls, hover affordances with touch-first ones, and px type
  with Dynamic Type or sp. Then hold the result to the platform rules below.
- Drive structure from size classes, never from device-model checks. Respect safe areas and window
  insets in every configuration (notch, hinge, status bar, keyboard).

### iOS

The test: would a fluent iPhone user trust this app, or pause at off-spec controls? The tell is
"ported from a website": reinvented navigation bars, custom back gestures, web-shaped buttons,
hover-dependent affordances.

- **Safe area:** lay out inside the safe-area insets; no controls under the notch, Dynamic Island,
  home indicator or rounded corners.
- **System navigation:** a tab bar for two to five top-level sections (sections, never actions), a
  navigation stack for hierarchy, a sheet for self-contained tasks. No custom global navigation.
- **Edge-swipe back stays alive;** never disable or cover it.
- **Large titles** on top-level screens, collapsing to inline on scroll; detail screens inline.
- **Targets:** 44 by 44 pt at least, with room between.
- **Type:** the system text styles (Large Title to Caption) so text follows Dynamic Type; no hard-coded
  point sizes; SF Pro carries the UI; 11 pt floor; body 17 pt.
- **Colour and materials:** semantic system colours (label, secondaryLabel, systemBackground,
  separator, tint), which adapt to Dark Mode and increased contrast; Dark Mode designed and tested;
  one tint colour for interactive elements; system materials for blur behind bars and sheets, never
  hand-rolled glass.
- **Controls:** the platform's switch, segmented control, stepper, pickers, action sheets, alerts,
  context menus and swipe actions; SF Symbols for icons; a sheet for a focused, dismissible sub-task
  with clear Cancel and Done, honouring swipe-to-dismiss unless data would be lost; grouped inset
  lists for settings-shaped content.
- **Motion:** system transitions (push slides, sheets rise, dismissal reverses the entrance); honour
  Reduce Motion with a crossfade instead of parallax and large slides.
- **Capture from the Simulator, never a browser:** `xcrun simctl io booted screenshot <path>` (with
  several booted, use the target's UDID from `xcrun simctl list devices booted`). Capture every device
  class shipped. Flip appearance with `xcrun simctl ui booted appearance dark`, and check a large
  Dynamic Type size for truncation. Simulators give breadth; posture, gestures and performance need
  hardware. Say which produced the evidence.

### Android

The test: would a fluent Android user trust this app, or trip on off-spec components? The common
tell is an iOS app in Android's clothes: bottom-only navigation copied from iPhone, a back arrow
that ignores system Back, Cupertino-shaped switches and dialogs. A Material app that also ships to
iPhone still owes iOS its guarantees there (safe areas, Reduce Motion, edge-swipe back).

- **Navigation matched to size:** a navigation bar (bottom, three to five destinations) at compact
  width; a rail or drawer at expanded width. Never a phone bottom bar untouched on a tablet.
- **System Back always works,** including predictive Back; never trap the person or hijack the
  gesture.
- **Edge to edge with window insets:** status bar, navigation bar, display cutout and keyboard
  insets applied, so content never hides behind them.
- **A top app bar** for screen context, with a floating action button when the screen has one
  primary action (one FAB, never stacked, never for a secondary task).
- **Targets:** 48 by 48 dp at least, 8 dp between.
- **Type:** the Material type scale (Display, Headline, Title, Body, Label, each large, medium and
  small); Roboto as the system face, a brand face themed in through the scale; sp units, never px.
- **Colour:** Material colour roles (primary, on-primary, surface, surface-variant,
  secondary-container, outline, error), which resolve light, dark and contrast variants; Dynamic
  Colour on Android 12 and later where it fits, with a static fallback; dark theme designed, never a
  quick invert; tonal elevation instead of arbitrary shadows.
- **Components:** Material buttons (filled, tonal, outlined, text), switches, chips, snackbars for
  transient feedback (actionable when useful), bottom sheets, Material dialogs only for decisions
  that must interrupt.
- **Motion:** container transform, shared axis and fade through, with standard easing and
  durations; honour the system's remove-animations setting with a crossfade or an instant cut.
- **Capture from the emulator or a device, never a browser:** `adb exec-out screencap -p > <path>`
  (`adb -s <serial>` with several attached). Read the current settings first
  (`adb shell cmd uimode night`, `adb shell settings get system font_scale`), flip with
  `adb shell cmd uimode night yes` and `adb shell settings put system font_scale 1.3`, capture, and
  restore them after. Emulators give breadth; gestures, refresh rates and performance need hardware.
  Say which produced the evidence.

### Native: avoid

A stretched phone layout on a tablet; one platform's controls or navigation ported onto the other;
core functions hidden on smaller devices; orientation locked to dodge a layout bug; simulators
trusted alone.

Source: adapted from impeccable reference/adapt.md, reference/adapt.native.md, reference/ios.md and reference/android.md, Apache-2.0; changed for jstack.
