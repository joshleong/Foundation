# Picking a library

Use this when a frontend task needs a library, or might: "I need toasts", "what should I use for drag
and drop?", a dropdown about to be built from a `<div>`, a list about to render 5,000 rows. It
matches the task to a short curated list and recommends one library. These are deliberate,
taste-driven picks: do not substitute something outside the list unless the person asks or the task
is not covered. **Design** (`playbooks/design.md`) step 6 comes first: look on the project's specimen
page for a component that already does the job, because a new dependency needs a reason the existing
code cannot hold.

## How to use it

1. **Name the task, not the library the person named.** "I need to show a dropdown" is a task for
   accessible primitives (Base UI), whatever was asked about.
2. **Check what is installed.** Read `package.json` first. If the project already uses a listed
   library, use it. If it uses a competitor (react-window instead of Virtuoso), flag the
   recommendation but do not churn the dependency unasked.
3. **Recommend one library** and say what it is for in one sentence. Do not present a menu when the
   list has a clear answer.
4. **Adding it waits for the person's word.** A new dependency changes the lockfile and brings in
   third-party code; `project.md` may be stricter. Before it goes in, read its licence and write the
   exact licence in the commit (**Design**, "Taking something from outside"). A library with no
   licence, or a paid one, is linked, not adapted.
5. **If the list does not cover the task,** say so plainly and recommend from your own knowledge,
   making clear you have left the list.

## The list

### Components and primitives

| Task | Library |
| --- | --- |
| Unstyled, accessible components (dialogs, popovers, menus, selects) | Base UI (base-ui.com) |
| Command menus (a palette opened with a shortcut) | cmdk (cmdk.paco.me) |
| Toasts and notifications | Sonner (sonner.emilkowal.ski) |
| Drawers and bottom sheets | Base UI Drawer |
| One-time code and verification inputs | input-otp (input-otp.rodz.dev) |
| Tweakable control panels for tuning values while building | Leva (github.com/pmndrs/leva) |

### Motion and visuals

| Task | Library |
| --- | --- |
| General animation (springs, layout animation, enter and exit) | Motion (motion.dev, formerly Framer Motion) |
| Animating numbers (counters, figures, totals) | NumberFlow (number-flow.barvian.me) |
| Animated text components | torph (torph.lochie.me) |
| Syntax highlighting | shiki (shiki.style) |

Reach for Motion when you need springs, layout animation, exit animation or values driven by a
gesture. A plain hover or fade does not need it; CSS transitions are the right tool. A project with
its own spring module (`design/play.md` asks for one shared set of presets) uses that first.

### Charts

| Task | Library |
| --- | --- |
| Live or streaming charts | Liveline (github.com/benjitaylor/liveline) |
| General charts (static or interactive dashboards) | recharts (recharts.org) |

The split: if points arrive live and the chart scrolls with time, Liveline. Everything else,
recharts.

### Interaction and performance

| Task | Library |
| --- | --- |
| Drag and drop in lists, grids and between containers | dnd kit (dndkit.com) |
| Virtualisation (long lists, large tables) | Virtuoso (virtuoso.dev) |

dnd kit brings keyboard and screen-reader dragging and auto-scroll. A free-form canvas where cards
move anywhere, wires are drawn and sections nest is usually the project's own gesture code
(`design/motion/gestures.md`); use dnd kit for lists and grids inside it.

### State and styling

| Task | Library |
| --- | --- |
| State management | zustand (zustand.docs.pmnd.rs) |
| Building `className` strings conditionally | clsx (github.com/lukeed/clsx) |
| Typed, variant-driven styling for Tailwind | cva (cva.style) |
| Theme switching with no flash on load (Next.js) | next-themes (github.com/pacocoursey/next-themes) |

The styling split: clsx for ad hoc conditional classes; cva when a component has real variants
(size, intent, state) that deserve a typed API. They compose: cva takes clsx-style inputs. In a
desktop shell or a plain Vite app, a blocking inline script that sets `data-theme` before first
paint does what next-themes does (`design/motion/layout-shift-catalog.md`).

## Mismatches to catch

- **Toasts built by hand or with a dialog library:** Sonner exists for exactly this.
- **A `<div>` dropdown or dialog with hand-written focus handling:** Base UI handles accessibility,
  focus trapping and dismissal.
- **A number animated by re-rendering its text:** NumberFlow handles digit transitions properly.
- **A 1,000-row list rendered directly:** Virtuoso before paging hacks.
- **A web of `useState` per component passing shared state through props:** zustand.
- **Template-literal `className` ternaries three conditions deep:** clsx, or cva if it is variant
  shaped.
- **A drawer gesture written from scratch:** Base UI Drawer (`design/motion/gestures.md`).

Source: adapted from Emil Kowalski's skills pick-ui-library, MIT; changed for jstack.
