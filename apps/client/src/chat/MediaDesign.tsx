/**
 * Emoji, GIFs and media on `#/design` (2026-12-24): each new piece drawn from fixtures, with no server.
 */

import { EmojiPicker } from "./EmojiPicker";
import type { CompanyEmoji } from "@foundation/protocol";
import { CompanyEmojiView } from "./CompanyEmojiDialog";
import { ReactionPills } from "./Reactions";
import "./chat.css";
import "./media.css";

const ME = "Josh Leong";
const noop = () => {};
const never = async () => {};
/** a mark of no colour of its own (greys on whatever ground), so the page needs no file */
const MARK = "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><g fill='gray'><rect width='64' height='64' rx='8' fill-opacity='.25'/><path d='M14 40 32 14l18 26-18 10z' fill-opacity='.8'/></g></svg>");
const own = (name: string, by: string, archivedAt: number | null = null): CompanyEmoji => ({ id: `demo_${name}`, name, by: { id: by, name: by }, createdAt: 0, animated: false, archivedAt });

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
        <div className="chat-media-demo-wide">
          <p className="chat-demo-cap">Company emoji · add one, who added each, one removed</p>
          <CompanyEmojiView inline srcOf={() => MARK} list={[own("shipit", "Ada Lovelace"), own("rev_c", ME), own("old_logo", ME, 1)]} canAdd canRemove={(e) => e.by.name === ME} onAdd={never} onAway={never} onClose={noop} />
        </div>
      </div>
    </div>
  );
}
