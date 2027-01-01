/** One person where their picture would be: standing on the bottom edge of the seat, which cuts them (DESIGN.md, "The
 * people of a huddle stand on its frame"). The character they wear, else their figure from the lobby's row. */
import { CouncilSilhouette } from "../characters/Council";
import { readyCharacters, useRoster } from "../characters/roster";
import { TogetherFigure } from "./Together";
import { togetherLooks, type FigureLook } from "./togetherLooks";

export function Standing({ name, look, asleep }: { name: string; look?: FigureLook; asleep?: boolean }) {
  const roster = useRoster();
  const worn = roster.avatars[name] ? readyCharacters(roster).find((c) => c.id === roster.avatars[name]) : undefined;
  const own = look ?? togetherLooks([name])[0];
  return <span className="huddle-portrait together-alone" role="img" aria-label={name}>
    {worn ? <CouncilSilhouette character={worn} portrait /> :
      <span className={"together-seat" + (asleep ? "" : " is-on")}><span className="together-stand"><TogetherFigure look={{ ...own, drop: 0, lean: 0 }} gesture={asleep ? "rest" : own.hair % 2 ? "peace" : "hello"} paired={!asleep} /></span></span>}
  </span>;
}
