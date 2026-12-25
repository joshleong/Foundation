/**
 * Emoji, GIFs and media on `#/design` (2026-12-24): each new piece drawn from fixtures, with no server.
 */

import { EmojiPicker } from "./EmojiPicker";
import type { ChatGif, CompanyEmoji } from "@foundation/protocol";
import { CompanyEmojiView } from "./CompanyEmojiDialog";
import { ReactionPills } from "./Reactions";
import { movingGif } from "./demoGif";
import { GifPicture } from "./Gif";
import { GifShelfView } from "./GifShelf";
import "./chat.css";
import "./media.css";

const ME = "Josh Leong";
const noop = () => {};
const never = async () => {};
/** a mark of no colour of its own (greys on whatever ground), so the page needs no file */
const MARK = "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><g fill='gray'><rect width='64' height='64' rx='8' fill-opacity='.25'/><path d='M14 40 32 14l18 26-18 10z' fill-opacity='.8'/></g></svg>");
const own = (name: string, by: string, archivedAt: number | null = null): CompanyEmoji => ({ id: `demo_${name}`, name, by: { id: by, name: by }, createdAt: 0, animated: false, archivedAt });

/** three GIFs made on the page, in greys (this chapter has no pictures of its own) */
const GIFS: Array<ChatGif & { src: string }> = [
  ["dance.gif", 240, 160, "The first bracket came off whole", "Ada Lovelace", true],
  ["slow clap.gif", 160, 160, "", "Kai Moreno", false],
  ["loading.gif", 200, 120, "still slicing…", "Noa Berg", false],
].map(([name, w, h, words, by, kept], i) => ({
  file: { id: `demo_gif_${i}`, name: name as string, mime: "image/gif", size: 24_000, w: w as number, h: h as number },
  words: words as string,
  from: { message: "", channel: { id: "", name: "#printer-room" }, by: by as string },
  at: 0,
  kept: kept as boolean,
  src: `data:image/gif;base64,${btoa(String.fromCharCode(...movingGif((w as number) / 4, (h as number) / 4, 6 + i, [200, 200, 200], [90 + i * 20, 90 + i * 20, 90 + i * 20])))}`,
}));
const gifSrc = (f: { id: string }) => GIFS.find((g) => g.file.id === f.id)!.src;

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
        <div>
          <p className="chat-demo-cap">A GIF · hold it still, keep it on your shelf</p>
          <GifPicture file={GIFS[0].file} src={GIFS[0].src} />
        </div>
        <div>
          <p className="chat-demo-cap">The GIF shelf · from your conversations and the ones you kept</p>
          <div className="chat-gifs">
            <GifShelfView gifs={GIFS} q="" onQ={noop} onPick={noop} onKeep={noop} onAdd={noop} srcOf={gifSrc} />
          </div>
        </div>
        <div className="chat-media-demo-wide">
          <p className="chat-demo-cap">Company emoji · add one, who added each, one removed</p>
          <CompanyEmojiView inline srcOf={() => MARK} list={[own("shipit", "Ada Lovelace"), own("rev_c", ME), own("old_logo", ME, 1)]} canAdd canRemove={(e) => e.by.name === ME} onAdd={never} onAway={never} onClose={noop} />
        </div>
      </div>
    </div>
  );
}
