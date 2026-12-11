# Ketchup video

Use when the person wants to catch up like **ketchup** (`skills/ketchup.md`), but with a short subtitled video of slides for what happened and the waiting calls as text under it: `/jstack ketchup video`. It needs a headless browser and `ffmpeg`; the Render section says what to do when either is missing.

Follow **ketchup**, but show what happened in a short subtitled video instead of its summary and visuals. Its window starts at the last message the person wrote before `/jstack ketchup video`, not before any earlier ketchup. Writing and rendering the video, outside the repository, is the one exception to ketchup's read-only rule. The reply is ketchup's opening sentence, the embedded video, one line naming any work left that you can do yourself, and the action items. When the video shows a call's options, call each option by the name the video gives it. If the render fails, say so in one line and give only the calls.

## Slides

Use the screenshots, recordings, diffs, and data the work produced, not the session's prose about them. Before you draw, write the one sentence the person should leave with and one line per slide. Drop each slide that does not change what the person knows. Use at most 10 slides, and fewer is better. Neither note goes in the reply.

Each slide makes one point. Build the slides on one picture and change it from slide to slide, rather than cut to an unrelated one. A colour or shape means the same thing on every slide. Show the work in pictures, such as how a system works, a PR stack with each PR's state, a before and after of a fix, or options side by side. Point at what changed with arrows, highlights, and motion. A slide is never a bullet list, a status list, a table, or boxes with nothing connecting them.

Keep text to the minimum. Put each label on the thing it names, in plain words a person would say, not tags like "Tests: pass". Never caption what a picture shows, and never give a fact twice, across slides or in the text under them.

Show what came of each thing the person asked for, and whether it is done, still running, failed, or not checked. Never show something done that still waits on the person. Show any bug found and fixed on the way. If a visible change has no screenshot, say so on its slide and name what changed on screen. Draw only from facts you have. Never invent a number, and never draw a screen you did not capture.

## Subtitles

Give each slide one short subtitle line, about ten words, that says its point the way you would tell the person, from only what that slide shows. Say what the picture means rather than read out its labels. Put the subtitle in a strip below the slide, the same height on every slide and empty except for the subtitle, so it never covers the slide. Set it small, but readable when the video plays at chat size.

## Render

Render one silent landscape video, such as an mp4, with motion between slides. Every frame is the slide itself, edge to edge, above its subtitle strip. Make the frames from the slides, never by recording a screen, and burn each subtitle into its slide's frames so it stays on screen for the slide's whole hold. The hold is the time a slide is fully on screen, not counting the motion into or out of it. Hold each slide long enough to read the words it adds, at least one second for each three words. A slide adds its subtitle and each word that was not on the slide before it, including a label it changes. The first slide adds all its words. Words inside a screenshot do not count.

### What a Claude Code session uses to render

Work in a scratch folder outside the repository (the session's scratchpad when it has one).

1. **The deck is one HTML page.** A fixed stage, such as 1280 by 720 pixels, with the slide area above a subtitle strip of fixed height. Put the screenshots in as `<img>` files beside the page; draw diagrams as inline SVG. Drive every motion from one function of time: the page exposes `window.seek(ms)`, which sets every element's position, opacity and highlight for that instant, so a frame is a pure function of its time and never depends on a running clock. Write the slide list with each slide's start, motion length and hold in one array, and compute the holds from the word counts above before you render.
2. **Frames come from a headless browser.** Check in this order and use the first that is present:
   - Playwright or Puppeteer, already installed in the project or globally: open the page at the stage size, and for each frame call `seek(t)` and save a PNG.
   - An installed Chrome, Chromium or Edge, driven over the DevTools protocol: launch it with `--headless=new --remote-debugging-port=0 --window-size=<w>,<h>`, read the port from its `DevToolsActivePort` file in the profile folder, and from a short Node script use Node's built-in `WebSocket` (Node 22 and later) to send `Runtime.evaluate` with `seek(t)` and then `Page.captureScreenshot`, writing each PNG. This needs no package install.

   The app's own browser pane and Claude in Chrome return screenshots to you, not files on disk, so they check frames but do not make them.
3. **`ffmpeg` encodes the frames.** At 30 frames a second: `ffmpeg -framerate 30 -i frame-%05d.png -c:v libx264 -pix_fmt yuv420p -crf 18 ketchup.mp4`. When the client shows images inline but not video, also make a GIF from the same frames with `ffmpeg`'s `palettegen` and `paletteuse` filters, and embed that.

**What is needed, and what to do without it.** Node is needed for the capture script, a Chromium-family browser or an installed Playwright or Puppeteer for the frames, and `ffmpeg` on `PATH` for the encoding. Check with `node --version`, `ffmpeg -version`, and a look for the browser. Installing any of them is a download: ask the person first, naming the package and its source. If one is missing and the person does not want it installed, the render has failed: say so in one line, name what was missing, and give only the calls.

### Check before you embed

Before you embed the video, check the rendered file. Extract one frame from each slide's hold at chat size (`ffmpeg -ss <time> -i ketchup.mp4 -frames:v 1 -vf scale=640:-1 check-<n>.png`) and look at it: check that its subtitle is readable and covers nothing. Measure each hold by matching the file's frames to the slide, not with a still-frame detector, which counts the faint ends of a fade as still: decode the video back to frames, render each slide's settled state as a reference still from the deck, and count the consecutive frames that match the reference within a small pixel tolerance. Count the words each slide adds against its measured hold. Fix any slide you cannot read in that time, render again, and check again.

Embed the video by its absolute path, in the form the client renders (the desktop app shows a linked local file; a terminal session shows the path). The path is always given, so the person can open it if it does not play inline.

Source: adapted from pstack skills/ketchup-video, MIT; changed for jstack.
