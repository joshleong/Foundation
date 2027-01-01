# Plugins

Status: first slice, 2026-12-30. Josh: "plugins that you can install into the vector tool on the right side panel, much
like figma has a store of plugins … it might be interesting for other primitives to have a plugin system as well".

A plugin is **one Rhai script**. It runs in the drawing engine (`crates/foundation-vector`: Rust, built to wasm), says
what it is and which dials it has, and answers shapes. The page draws its dials; the script never draws an interface.

```
apps/client/src/vector/plugins/*.rhai   the plugins that come with Foundation, one file each
apps/client/src/vector/engine/          the engine's wasm (checked in), and the page's side of it
crates/foundation-vector/               the engine: the script host, outlines, words, chance
packages/protocol/src/plugins.ts        what a plugin says about itself, what a dial holds, what a made group keeps
```

## What it can reach

What this page names, and nothing else: no files, no network, no clock, no page. It is stopped after sixty million
operations or ten seconds. The same dials always draw the same shapes, so every random choice comes from a seed. What it
says about itself and every shape it answers are read as untrusted (`pluginAboutFrom`, `vectorNodesFrom`).

## What it makes

- **`make`**: `draw(p)` answers shapes. They go in as one group that carries `made`: the plugin, its version, and every
  dial's value. The group is picked whole; its dials open in the panel and draw it again. *Take apart* leaves plain shapes.
- **`change`**: the same, given the picked shapes as `p.picked`, which it takes the place of. They are kept in `made`, so
  *Take apart* and *Put back* both work.
- **`stand`**: `stand(p)` answers a thing (a bag, a bottle) for the whole drawing to stand on, kept on the sheet as `on`.

The shapes are ordinary shapes. Someone without the plugin sees the drawing whole, and is offered the plugin.

## A script

```rhai
fn about() { #{
    name: "Badge", about: "A round badge.", by: "Foundation", version: 1,
    kind: "make", shelf: "Labels", mark: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z",   // an outline on 16 units
    size: #{ w: 60, h: 60, mm: true },                                             // the sheet a new one gets
    dials: [
        #{ id: "said", name: "Words", kind: "text", value: "Open", under: "Words" },
        #{ id: "ink", name: "Ink", kind: "color", value: "#325bb4" },
    ],
    looks: [ #{ name: "Night", set: #{ ink: "#201e19" } } ],
} }

fn draw(p) { [
    circle(p.w / 2, p.h / 2, p.w / 2).fill(p.ink).named("Ground"),
    words(p.said, p.w / 2, p.h / 2, #{ size: 12, weight: 700, align: "center", color: ink_on(p.ink) }).edits("said"),
] }
```

### Dials

Each is `#{ id, name, kind, … }`, and may have `under` (the heading it stands under; the first one opens), `hint`, and
`when: #{ id: "other", any: [values] }`. `p.<id>` is its value. **Numbers are never whole numbers**: `p.count.to_int()`
where a range or an index needs one, and mind that `1 / 2` written in a script is 0.

| kind | has | `p.<id>` |
|---|---|---|
| `number` | `min max step value unit` | a number |
| `toggle` | `value` | true or false |
| `choice` | `of: [#{ id, name }]`, `value` | the id |
| `picks` | `of`, `value: [ids]` | the ids, in the order picked |
| `color` | `value: "#rrggbb"` | the colour |
| `colors` | `value: […]`, `most` | colours |
| `text` | `value`, `lines` | the words |
| `rows` | `of: [#{ id, name }]` (columns), `value: [#{…}]` | maps of words; typed, or read from a table on the grid |
| `art` | | `()` until given, then `#{ w, h, shape, outline, count }` |
| `seed` | `value` | a number; its press rolls a new one |

`p.w` and `p.h` are the sheet's size. An `art`'s `shape` is what it looks like (place it, never recolour it); `outline` is
its silhouette as one path, to colour, cut or test (`()` for a picture); `count` how many shapes it is made of.

### Drawing

Every change answers a new shape: `let b = a.fill(c)` leaves `a` as it was. Lists may hold lists.

- **Make**: `rect(x,y,w,h)` `ellipse(x,y,w,h)` `circle(cx,cy,r)` `line(x1,y1,x2,y2)` `path(d)` (any SVG path)
  `poly(points, closed)` `smooth(points, closed)` (a curve through them) `group([…])` `group(name, […])`
  `window(x,y,w,h,[…])` (cuts what it holds at its edge).
- **Words**: `words(text, x, y, style)`, `y` the first line's baseline, `x` the start, middle or end as aligned.
  `style`: `#{ size, weight, letter, line, italic, underline, caps, font, color, align: "center"|"right" }`.
  `wide(text, style)`, `broken(text, w, style)` (its lines), `capital(style)` (how tall a capital is), `.letters()`
  (as outlines). Measures are Hanken Grotesk's; another `font` is drawn but measured as if it were that one.
- **Look**: `.fill(c)` `.fill(c, a)` `.fade_to(c1, c2, degrees)` `.bare()` `.line(c, w)` `.round()` `.inside()` `.dash(d)`
  `.radius(r)` `.fade(a)` `.mix("multiply")` `.named(n)` `.mask()`. A shape with neither fill nor line isn't seen.
- **For the editor**: `.edits("dial")`: a double press on it opens that dial (`"rows.3.name"` for a row's cell).
  `.job("cut"|"score"|"engrave"|"skip")`: what a laser does with it.
- **Place**: `.move(dx,dy)` `.to(x,y)` `.turn(deg)` `.turn(deg,x,y)` `.scale(k)` `.scale(kx,ky,x,y)`
  `.into(x,y,w,h,"contain"|"cover")`, and `.x .y .w .h`; `.long` is how many characters its outline comes to.
- **Outlines**: `.unite(b)` `.cut(b)` `.common(b)` `.apart(b)` `.grow(by)` `.soften(r)` (rounds corners) `.simpler(off)`
  `.drawn()` (its line as an outline) `.holds(x,y)` `.along(step)` → `[[x, y, degrees]…]`, `joined([…])` (many shapes of
  one look as one path: do this, a drawing holds 4,000 shapes).
- **Repeats that meet themselves**: `seamed(list, w, h)` (what hangs over an edge is there again at the other)
  `tiled(list, w, h, across, down)` `packed(w, h, radii, gap, even, seed)` → `[[x, y, which]…]`
  `neighbours(points, w, h)` → `[[i, j, dx, dy]…]`.
- **Chance**: `let d = dice(p.seed)`, `d.roll()` 0..1, `d.roll(a, b)`, `d.pick(list)`, `noise(x, y, seed)`.
- **Colour and the rest**: `blend(a, b, t)` `ink_on(c)` `clamp(v, a, b)`, `say("…")` (a line the panel shows).
- `draw` may answer `#{ shapes: […], w, h }` to set the sheet's size as well.

Rhai's own words apply (`for i in 0..n`, `list.push`, `text.split("\n")`, `x.sin()` in radians, `x.to_radians()`). A
top-level `const` is read by every function. A script's function can't change what it is given unless it is called on it.

### Looking at one

`npm run plugin:look -- repeat --with '{"how":"ring"}' --out look.png` runs one in the engine and draws what it answers.

Rhai keeps some words for itself, so they can't be a map's key or a name without quotes: `in is with new default use
case match void null static shared`. A closure (`|x| …`) can't read a top-level `const`: hand it in, or write a loop. A
function of the script gets a copy of everything handed to it: a long list is faster as `list.its_function()` than as
`its_function(list)`.
