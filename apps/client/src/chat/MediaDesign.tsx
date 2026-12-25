/**
 * Emoji, GIFs and media on `#/design` (2026-12-24): each new piece drawn from fixtures, with no server.
 */

import { EmojiPicker } from "./EmojiPicker";
import { ReactionPills } from "./Reactions";
import "./chat.css";
import "./media.css";

const ME = "Josh Leong";
const noop = () => {};

export function MediaDemo() {
  return (
    <div className="chat-media-demo" data-media-demo>
      <div className="chat-media-demo-row">
        <div>
          <p className="chat-demo-cap">The emoji picker · every emoji this system draws, what I use most first</p>
          <div className="chat-media-demo-pop">
            <EmojiPicker still onPick={noop} onClose={noop} />
          </div>
        </div>
        <div>
          <p className="chat-demo-cap">Reactions · who, on roll-over, on focus and on a long press</p>
          <ReactionPills
            me={ME}
            onToggle={noop}
            onAdd={noop}
            reactions={[
              { emoji: "👍🏽", by: ["Ada Lovelace", ME] },
              { emoji: "🦊", by: ["Kai Moreno"] },
              { emoji: "🎉", by: ["Ada Lovelace", "Kai Moreno", "Noa Berg", "Mei Lin", "Wren"] },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
