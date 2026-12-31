/** What can be done to what is picked, as the small bar shows it and as the keys ask for it: runs an action, and writes what it answers as one step. */
import { useCallback, useMemo, useRef } from "react";
import { vectorWithin, type VectorNode } from "@foundation/protocol";
import { toast } from "../state/ui";
import { shapeId } from "./drawings";
import type { Change } from "./edit";
import { alive, pointActs, targetsOf, type PointAt, type PointEdit, type Target } from "./points";
import { pageEngine, pathActions } from "./tools";
import type { Act } from "./toolsBar";
import type { Desk } from "./toolsDesk";

export interface ActsFor {
  desk: Desk;
  targets: readonly Target[];
  chosen: string[];
  /** the picked points, in direct selection; null in any other tool */
  at: PointAt[] | null;
  /** the bar has nothing to offer now (a viewer, words being typed, a tool that draws) */
  quiet: boolean;
  write(c: Change): boolean;
  onPoints(e: PointEdit): void;
  onShapes(ids: string[]): void;
}
const PAIRS = new Set(["unite", "minus", "intersect", "exclude", "divide"]);

export function useActs(now: ActsFor): { acts: Act[][]; run(id: string, by?: number): void } {
  const { desk, targets, chosen, at, quiet } = now;
  const live = useRef(now);
  live.current = now;
  const run = useCallback(async (id: string, by?: number) => {
    const was = live.current;
    const { nodes, places } = was.desk;
    /** an answer that took a while is written only over the shapes it was made from */
    const unchanged = (ids: readonly string[]) => {
      const mine = vectorWithin(nodes, ids);
      const by = new Map(live.current.desk.nodes.map((n) => [n.id, n]));
      const ok = live.current.desk.nodes === nodes || nodes.every((n: VectorNode) => !mine.has(n.id) || JSON.stringify(by.get(n.id)) === JSON.stringify(n));
      if (!ok) toast("Those shapes changed meanwhile: do it again", "warn");
      return ok;
    };
    const point = pointActs.find((a) => a.id === id);
    const shape = pathActions.find((a) => a.id === id);
    try {
      if (point) {
        const mine = targetsOf(nodes, places, was.chosen);
        const picked = was.at ? alive(mine, was.at) : [];
        if (!point.enabled(mine, picked)) return;
        const got = await point.run(nodes, mine, picked, { fresh: shapeId, engine: pageEngine, by });
        if (got && unchanged(mine.map((t) => t.id)) && live.current.write(got.change)) live.current.onPoints(got);
      } else if (shape?.enabled(nodes, was.chosen)) {
        const got = await shape.run(nodes, was.chosen, { by });
        if (!got || !unchanged(was.chosen) || !live.current.write(got)) return;
        live.current.onShapes(got.ids);
        if (got.said) toast(got.said, "ok");
      }
    } catch (e) {
      toast((e as Error).message, "warn");
    }
  }, []);

  const { nodes } = desk;
  const acts = useMemo((): Act[][] => {
    if (quiet) return [];
    if (at) {
      if (!targets.length) return [];
      const picked = alive(targets, at);
      const act = (id: string): Act => {
        const { name, glyph, key, amount, enabled } = pointActs.find((x) => x.id === id)!;
        return { id, name, glyph, key, amount, off: !enabled(targets, picked) };
      };
      const shut = act("close");
      return [["corner", "smooth", "symmetric", "round"].map(act), ["join", "average", "cut"].map(act), [act("reverse"), shut.off ? act("open") : shut, act("remove")]];
    }
    if (!chosen.length) return [];
    const can = pathActions.filter((a) => a.enabled(nodes, chosen)).map(({ id, name, glyph, amount }): Act => ({ id, name, glyph, amount: amount && { ...amount, value: amount.value(nodes, chosen) } }));
    return [can.filter((a) => PAIRS.has(a.id)), can.filter((a) => !PAIRS.has(a.id))].filter((g) => g.length);
  }, [quiet, at, targets, chosen, nodes]);
  return { acts, run };
}
