/**
 * Vision's tools on this device (2026-12-05; the shape is packages/protocol/src/formtools.ts, the server
 * apps/server/src/formtools.ts): the catalogue the server's runner lists, read once and kept; adding a tool card (a
 * person's own add, an ordinary board change); and the Run press, which only a person makes, at the server's computer.
 */

import { useEffect, useSyncExternalStore } from "react";
import { TOOL_H, TOOL_W, toolPorts, uid, VISION_NATIVE, visionPorts, type ToolCatalog, type ToolRunState, type ToolSpec } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { getUi } from "../state/ui";
import { fetchCapabilities, onCapabilities, type ServerCapabilities } from "./capabilities";
import { api, SERVER } from "./api";
import { addPanel, getState, type PanelMeta } from "../state/store";
import { activeBoard } from "../sync/board";
import { isLocalServer } from "../server/model";
import type { MenuItem } from "../components/menuLayout";

let catalog: ToolCatalog | null = null;
let loading: Promise<ToolCatalog> | null = null;
const subs = new Set<() => void>();

async function readCatalog(): Promise<ToolCatalog> {
  if (!FLOWFORM) {
    let caps = await fetchCapabilities();
    // The capability store retries temporary errors. Do not probe the tool
    // runner or cache an empty catalog while the server is still starting.
    if (!caps.loaded) {
      let off: (() => void) | undefined;
      caps = await new Promise<ServerCapabilities>(resolve => {
        off = onCapabilities(next => { if (next.loaded) resolve(next); });
      });
      off?.();
    }
    if (caps.grids === "sync") return { tools: [], reason: "Vision tools run on a full Foundation server." };
  }
  return api<ToolCatalog>("/api/tools/catalog");
}

/** the catalogue, read from the server once (it lists Vision's tools, or none and why) */
export function loadFormTools(): Promise<ToolCatalog> {
  if (catalog) return Promise.resolve(catalog);
  loading ??= readCatalog()
    .then((c) => {
      catalog = c;
      for (const fn of subs) fn();
      return c;
    })
    .finally(() => (loading = null));
  return loading;
}

/** the catalogue if it was read (asks for it, for next time, if not) */
export function formToolsNow(): ToolCatalog | null {
  if (!catalog) void loadFormTools().catch(() => {});
  return catalog;
}

/** the catalogue, once it's here (asks for it the first time) */
export function useFormTools(): ToolCatalog | null {
  const c = useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => catalog,
  );
  useEffect(() => {
    if (!c) void loadFormTools().catch(() => {});
  }, [c]);
  return c;
}

/** a tool card, as a person adds it: the tool's ports, no values yet (the tool's own fill them) */
export function addToolCard(sectionId: string, spec: ToolSpec, at: Partial<Pick<PanelMeta, "float" | "x" | "y">> = {}): PanelMeta {
  return addPanel(sectionId, { panel: "tool", name: spec.name, ports: toolPorts(spec), w: TOOL_W, h: TOOL_H, tool: { id: spec.id, params: {} }, ...at });
}

/** the section menu's Vision tools column: each tool, its about on roll-over; why there are none, when there are none */
export function toolMenuItems(sectionId: string, at: (w: number, h: number) => Partial<Pick<PanelMeta, "float" | "x" | "y">>): MenuItem[] {
  const items: MenuItem[] = [{ heading: "Vision tools", group: "tools" }];
  const board = activeBoard();
  if (!FLOWFORM && atServerComputer() && board && !board.isReadOnly && getUi().role !== "viewer") {
    items.push({
      icon: "◎", label: "Vision desktop", group: "tools", hint: "Preview a window and bring in projects, systems and CAD from this computer",
      action: () => {
        if (activeBoard() !== board || board.isReadOnly || getUi().role === "viewer" || !getState().sections[sectionId]) return;
        addPanel(sectionId, { panel: "connector", connector: VISION_NATIVE, name: "Vision desktop", ports: visionPorts(), w: 560, h: 400, ...at(560, 400) });
      },
    });
  }
  if (!catalog) {
    void loadFormTools().catch(() => {});
    return [...items, { icon: "⚒", label: "Reading Vision's tools…", group: "tools", disabled: true }];
  }
  if (!catalog.tools.length) return [...items, { icon: "⚒", label: "No design tools here", hint: catalog.reason, group: "tools", disabled: true }];
  return [...items, ...catalog.tools.map((t): MenuItem => ({ icon: "⚒", label: t.name, hint: t.about, group: "tools", action: () => addToolCard(sectionId, t, at(TOOL_W, TOOL_H)) }))];
}

/** this device talks to a server on its own computer (where Run is answered: network.ts LOCAL_ONLY) */
export const atServerComputer = () => isLocalServer(SERVER || window.location.origin);

/** a person's Run: the server runs the tool on its computer and answers with the card's state when it ends */
export async function runToolCard(panelId: string): Promise<ToolRunState> {
  const board = activeBoard()?.boardId ?? "company";
  const r = await api<{ run: ToolRunState }>(`/api/boards/${encodeURIComponent(board)}/tools/${encodeURIComponent(panelId)}/run`, { method: "POST", json: { request_id: uid("run") } });
  return r.run;
}
