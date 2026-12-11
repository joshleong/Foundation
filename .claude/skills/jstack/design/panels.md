# Panels, studios and the building interface

Read this before drawing or changing a screen people build in: a tool's panel, a studio's page, an
inspector, the side menu and its lists, a drawer, a library strip, a menu, a pane about someone, a
guided setup, or anything that takes over the screen. The owner's review of one such screen, in his
words: "bad padding, layout, colors", "bad typography design", "bad physicality, card design", "bad
animation", "bad generic default image", "what is this?" (of a decorative banner), "floating, not
situated". Each is a rule below.

## Gestalt first

- **One frame, a few regions.** A screen is a small number of regions that meet at hairlines:
  a list, the work, an inspector, a foot. Each region has one job and one name. Regions align to
  one column grid; their heads share one baseline and one height.
- **Group by nearness, not boxes.** Things that belong together sit 4 to 8 px apart; groups sit
  16 to 24 apart; regions are parted by a hairline. A box round a group is the last resort, and
  a box inside a box is a fault.
- **One reading order.** Top left is what this is; then what you set; then what it makes; the
  one action sits at the end of that path, in the same place on every screen.
- **Everything is situated.** Nothing floats over the work without an anchor: a library strip is
  the foot of its region, flush to its edges; a drawer is a column of the frame with a hairline,
  not a card hovering over the page with a shadow; a status line belongs to a bar. A small control
  (a pill, a bell, a count) sits against the edge or the control it is about, at the grid's gap,
  never loosely between two things.
- **Situated inspectors and drawers.** An inspector for a picked thing opens inline, beneath or
  beside the work, with a hairline rule; it never floats unanchored over unrelated text.
- **The grid closes.** Columns and gutters add up to the region's width; cards in a row share a
  height; rows of chips end on one edge or wrap as whole rows.
- **Widths.** A panel works at each width the project names (for example 260, 400 and 560 px).
  At the narrowest, decoration leaves, secondary groups take their own row, and every control row
  wraps cleanly or stacks with no horizontal overflow; on a coarse pointer targets are 44 px
  (`craft/adapt.md`).

## Typography

- One family, two weights, the scale's sizes only. A region's title is the 16 px role in
  semibold; a section label inside it is the 11 px role, muted, not bold, not capitals unless it
  is an eyebrow; running text is 13 with a 20 px line; controls are 12.
- **A measure.** Running text is 45 to 70 characters wide; it never runs to the edge of a wide
  panel and never breaks one orphan word onto a line (balance short lines).
- Titles do not repeat: a drawer whose bar says the tool's name does not print the name again as
  a headline under it.
- A title set in tracked capitals is a short noun phrase; a sentence goes in a lede under it.
- A description is one sentence that says what the thing does for the person. Disclaimers,
  licences and where keys are kept go in one muted line at the foot or behind an info key.
- **Explanations are read once.** A paragraph that teaches is a first-run note with a way to see it
  again, not a permanent paragraph under a heading (`craft/first-use.md`).
- **Tabular numbers and units.** Every metric, duration, count, dimension and amount is set in
  tabular figures, with its unit once.
- Truncation is designed: one line and an ellipsis with the full text on hover, or wrap at word
  boundaries with a set line count. Never clipped mid-glyph by a neighbour.

## Colour and pictures

- Chrome is neutral. A studio is not themed with its own dark banner, gradient or glow.
- **No decoration that asks "what is this?"** Every picture, mark and shape on a working screen
  is either the person's own work, a live preview of what will be made, or a control. A hero
  banner, an ornamental reticle or a stock illustration is removed, not restyled.
- **No generic default image.** Before there is work, the stage shows an honest empty state in
  the frame's true shape (the aspect ratio that will be made, its safe areas or guides if the tool
  has them) with one line on what to do first. The first real output replaces it.
- State chips (Ready, Web only, Ordinary project) are quiet: muted text on the carrier tone, a
  state colour only as a small dot and only when the state needs attention.

## Cards and tiles in a panel

- A tile that starts something (a tool, a template) is a flat face with a hairline: icon, name,
  and at most one muted line. It is flat at rest, a tone step when pointed at, and gains a shadow
  only when it is picked up to be dragged.
- A secondary action on a tile (push to the board) appears on hover or focus inside the tile's
  own corner, on the 4 px grid; it never overlaps the tile's edge or sits half outside it.
- "Add to board" style actions are ordinary buttons at the end of the reading path, the button
  height from the scale, never a giant tile with a heavy bottom edge.
- Lists of options (engines, formats, lenses) are rows or one segmented control, not a pile of
  bordered cards and not a cloud of pills of different widths. Many options: a list with a
  filter, the chosen one marked once, by a fill.
- **The primary action keeps its weight.** One primary button per surface. After anything is
  taken away for calm, check that the one main action still reads as the main action and has not
  become a bare link beside a pill.

## Lists in the side menu

The owner, 2026-12-09: "Chats in the left panel should show the chatrooms, should pull from [the
chat app] to create a lists of the DMs and channels that the user is part of, it should immediately
open [it] as a tab on the right. It should collapse the chat channels in the [chat] app."

- **A list in the side menu is the whole list.** It shows every item the person belongs to, pulled
  from the app that owns them, not only the ones they pinned. Order: what they kept, in their own
  order; then each kind under its own eyebrow (rooms by name, people by most recent). An empty group
  has no eyebrow.
- **A press opens beside the work.** An item pressed in the side menu opens in the app's tab of the
  right panel, next to what the person was doing, not in place of it.
- **A list is the list: never two.** When the side menu lists an app's items, the app's own list of
  the same items folds while it is open. Two lists of the same things side by side make the person
  wonder which one is real. The folded list keeps a control to bring it back.

## Menus

The owner, 2026-12-09: "The context menu over the section or grid itself to add more primitives is to
large and long, it should be shortened, and have a page index below to swipe between more features."
And: "Context menu when over the bar should show more of the features of the section."

- **A menu is about where it was opened.** Over a thing's bar or head: that thing's own features, in
  words. Over a surface's paper: what can be put there. The two never repeat each other's rows, and
  what is under the pointer comes first.
- **One page at a time.** A grouped menu shows one page of about seven rows under its caption, with an
  index of dots under it; the wheel, a swipe, the arrows beside the caption or the left and right keys
  turn it, one page a gesture. It is never longer than its top rows, one page and its icon row, and
  never scrolls inside itself.
- **Contextual rows earn the first page.** What only makes sense here (leave a note on this card, who
  put it here, unlock it) comes before the general list.
- **Short rows.** A row is its name; a description, where one is needed, is a few words in muted
  type, never a sentence.
- An action that cannot be done here is shown with the reason in one muted line, not hidden, when a
  person would look for it.
- **One menu component.** Every menu in the product is drawn by the shared one, so the page rule and
  the row rules hold everywhere by construction; a test holds the page length (`language.md`,
  rule 4).

## A pane about someone, and a guided setup

The owner, 2026-12-09, of an agent's pane: "the profile image is clipped off, the pill tags I think
could be rendered larger with more thoughtful icons … her about information should be in her
profile. The rest should be a thoughtfully and typographically constructed conversation, with the
text box built into the [product's] UI." And of adding one: "a two column grid with very minimal
descriptions … an index panel that goes to the next step … always guide the user to the right way of
doing things, show errors and warnings and next steps as cards with illustrations and animations."

- **A portrait is whole.** A picture of a person or a character is fitted inside its frame and stands
  on its foot. A circle that cuts the head or the ears is a fault; so is a frame so small the face
  cannot be read.
- **What someone is goes in the profile, in the open.** Facts about them are tags with a mark each
  and a short fact list, not a fold named About. The name is printed once on the screen.
- **A conversation is typeset.** Turns, the last one open; the ask, the work and the answer are three
  different things and look it. Reasoning is a card of its own and is shown whole where it is the
  thing being read. A step that touched an object names the object. Nothing that was computed is
  clipped without a way to open it.
- **The box you write in belongs to the pane.** It is the pane's foot, in the system's own controls,
  and takes what a person has: words, a voice, a picture dropped on it.
- **Many options are a grid of small tiles** with a mark, a name and one line of about five words.
  The sentence that explains an option is on the option's own page.
- **A setup is an index of steps,** one step on screen at a time, Back and Next in one place, the
  next step never open before the one it needs. Other ways to the same end sit under the main path
  as rows; one that is not built yet is shown with the reason.
- **An error is a card, and it can be put away.** It says what happened in a title, why in a
  sentence, what to do in at most three steps, and carries the one action that does it. A drawing
  may act the step out: it moves a few beats and rests.
- **A control over the work must take the press.** Anything that floats over a surface is checked
  for what is on top at its own middle, in every state of the thing it floats over (`language.md`,
  rule 6).

## Anything that takes over the screen

The owner, 2026-12-09, of a picture opened from a table cell: "it was very difficult to get back to
the grid, the preview took over the screen, please test for this in the future."

- It says how to leave it, in words, in the same place and the same form on every overlay of the
  product (for example a pill: an arrow and *Back to the grid*, its key on its tip), not a lone ✕ in
  a far corner.
- It leaves on Esc. Esc leaves the topmost overlay only; a line being typed is let go of first; a
  region that reads Esc for itself first (a spreadsheet: the edit, then the range) is left to.
- It puts the person back exactly where they were: the camera, the selection and the keyboard.
  Opening it does not move what is under it (re-opening the place it already shows reframes it: do
  not).
- Opened by a deliberate act, never by selecting (a click selects; a second, named control opens).
- It sits on its layer in the layer order (`language.md`, rule 2), never on a number of its own.
- Held by one browser check that opens every overlay and leaves each by the key and by the pointer.
  A new overlay is added to that check's list in the same change, so none can be left off.

## Loading

- A loading state keeps the layout: the frame, the heads and the controls are drawn at once in
  their final places, and what arrives fills them without moving anything.
- It never blocks what already works. A panel waiting for one list still lets the person use the
  rest of the panel; a refresh keeps the old content readable until the new one replaces it.
- Its mark is the project's choice, named in `project.md`: a spinner or progress ring, or a sheen
  over the shape of what is coming. One kind across the product (`craft/states.md`).

## Motion

- A drawer or panel opens as a slide of its own region on the shared clock, with its content
  already laid out; nothing cross-fades through other content, nothing draws a line through an
  icon, nothing overlaps mid-way. If two things would overlap during a transition, one leaves
  before the other arrives.
- Nothing animates between panes or views that a hand did not change. What should already be
  there is there.
- Hover and press are tone steps and a small press scale, never on a disabled control. No bounce on
  chrome. Springs are for things that are held (`play.md`).
- Reduced motion: the end state, at once; a loop becomes a still mark (`language.md`, rule 8).

## Check

- Squint at the screen: three or four regions, one dark thing per region.
- Draw the column lines: does every left edge sit on one?
- Read only the region titles and the buttons: is the path through the screen clear?
- Point at anything decorative and ask the owner's question: "what is this?"
- Is anything floating? Give it an edge to belong to.
- Is the same list on screen twice? Fold one.
- Open every menu: is any taller than one page?
- Open every overlay and leave it by Esc and by pointer: are you back where you were?
- At the narrowest width: does anything spill, and is the primary action still the primary action?
