# Windows area picker at 200% scale

An isolated Windows desktop ran the compiled picker in a hidden, offscreen form at 192 DPI. The test invoked its mouse and keyboard handlers by reflection and dispatched messages directly to the form. It never switched desktops, read screen pixels or sent global input.

- The initial bounds matched the virtual screen. Dragging up and left from (591, 437) to (104, 65) selected exactly 487 × 372 pixels. A negative screen origin preserved those dimensions.
- On a normal left release, WinForms raised MouseUp while the form still had capture and released it afterward. The picker accepted the 221 × 160 selection.
- Before the fix a release after forced capture loss still returned OK. After the fix, capture loss, WM_CANCELMODE, Escape and a different button’s release all cancelled the selection. A late left release could not restore it.

These checks used synthetic events. They did not test a visible overlay, physical mouse or mixed-DPI monitors.
