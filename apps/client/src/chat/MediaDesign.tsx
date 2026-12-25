/**
 * Emoji, GIFs and media on `#/design` (2026-12-24): each new piece drawn from fixtures, with no server.
 */

import { EmojiPicker } from "./EmojiPicker";
import type { ChatFile, ChatGif, CompanyEmoji } from "@foundation/protocol";
import { CompanyEmojiView } from "./CompanyEmojiDialog";
import { ReactionPills } from "./Reactions";
import { movingGif } from "./demoGif";
import { GifPicture } from "./Gif";
import { GifShelfView } from "./GifShelf";
import { ChatFiles } from "./Files";
import { VoiceClip } from "./Player";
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

const PHOTOS: ChatFile[] = Array.from({ length: 8 }, (_, i) => ({ id: `demo_photo_${i}`, name: `photo ${i + 1}.jpg`, mime: "image/jpeg", size: 240_000 }));
/** three seconds of silence, as small as a browser reads: 8-bit, 3000 samples a second */
const SILENCE = (() => {
  const rate = 3000;
  const n = rate * 3;
  const word = (x: number, len: number) => Array.from({ length: len }, (_, i) => (x >> (8 * i)) & 255);
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const head = [...text("RIFF"), ...word(36 + n, 4), ...text("WAVEfmt "), ...word(16, 4), ...word(1, 2), ...word(1, 2), ...word(rate, 4), ...word(rate, 4), ...word(1, 2), ...word(8, 2), ...text("data"), ...word(n, 4)];
  return URL.createObjectURL(new Blob([Uint8Array.from([...head, ...new Array<number>(n).fill(128)])], { type: "audio/wav" }));
})();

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
        <div>
          <p className="chat-demo-cap">Several pictures · six, and the rest behind the last; open one and step through with the arrows</p>
          <ChatFiles files={PHOTOS} srcOf={() => MARK} />
        </div>
        <div>
          <p className="chat-demo-cap">A voice clip · play, seek, how long</p>
          <VoiceClip src={SILENCE} name="voice note" />
        </div>
        <div className="chat-media-demo-wide">
          <p className="chat-demo-cap">Company emoji · add one, who added each, one removed</p>
          <CompanyEmojiView inline srcOf={() => MARK} list={[own("shipit", "Ada Lovelace"), own("rev_c", ME), own("old_logo", ME, 1)]} canAdd canRemove={(e) => e.by.name === ME} onAdd={never} onAway={never} onClose={noop} />
        </div>
      </div>
    </div>
  );
}
