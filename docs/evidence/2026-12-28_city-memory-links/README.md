# From a City memory to the Grid

The scripted citizen made two notes with the same title. Only the public work memory
offers **Show on Grid**. The private memory gives no title or destination.

| Day in WebKit | Night in Chromium |
| --- | --- |
| ![Daytime memories with one public link](day.png) | ![Nighttime memories with one public link](night.png) |

In `apps/client/e2e/city-memory.spec.ts`, selecting the city and pressing **Go in**
opens the sidebar. Before the change the card tools could intercept that press.
The check moves and renames the public note while the city is open. Enter on the
link selects that exact note in view. A viewer follows it by click in a window
without native full screen. Deleting the note removes the link and leaves the memory.

The same spec opens a 240 × 140 city in a Free section. After moving **Go in** clear
of the card tools, the hint covered the name. Hiding it below 200 px tall leaves room
for the name and the entrance.

| After moving the entrance | With the short-card rule |
| --- | --- |
| ![The instructions cover Harbour](small-before.png) | ![Harbour and Go in are both clear](small.png) |

Both engines ran on local test data. No live agents or packaged desktop app were used.
