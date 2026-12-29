import "./edit-hint.css";

/**
 * How a card of words is written in, said on the card itself (2026-12-28, Josh: "indicate … double click to edit, or if
 * it is selected … press enter to edit"): under the pointer or in the hand, the double-click; picked, the key. It waits a
 * moment before it speaks, and goes once the caret is in the words.
 */
export function EditHint({ below = false }: { /** a line of words has no room inside: it says so under itself */ below?: boolean }) {
  return (
    <span className={"edit-hint" + (below ? " is-below" : "")} aria-hidden>
      <span className="edit-hint-press">Double-click to edit</span>
      <span className="edit-hint-key">
        Press <kbd>Enter</kbd> to edit
      </span>
    </span>
  );
}
