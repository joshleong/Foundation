/** One emoji as it is drawn: a character, or the company's own by its `:name:` (else its text, as a server without them has it). */

import { companyEmojiSrc } from "@foundation/protocol";
import { useCompanyEmoji } from "./companyEmoji";

export function EmojiMark({ emoji }: { emoji: string }) {
  const own = useCompanyEmoji(emoji.startsWith(":") ? emoji : "").get(emoji.slice(1, -1));
  if (!emoji.startsWith(":") || !own) return <>{emoji}</>;
  const img = <img className="chat-own-emoji" src={companyEmojiSrc(own.id)} alt="" draggable={false} />;
  if (!own.animated) return img;
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={companyEmojiSrc(own.id, true)} />
      {img}
    </picture>
  );
}
