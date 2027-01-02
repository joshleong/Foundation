/**
 * The design language's chapters: the parts of the living reference (`#/design`, apps/client/src/design), in order.
 * A design card on a grid draws one of them.
 */
export const DESIGN_CHAPTERS = [
  { id: "foundations", name: "Foundations" },
  { id: "controls", name: "Controls" },
  { id: "motion", name: "Motion and effects" },
  { id: "floor", name: "The floor and its chrome" },
  { id: "cards", name: "Cards" },
  { id: "search", name: "Search and the hand" },
  { id: "live", name: "Huddles and Slack" },
  { id: "chat", name: "ChatForm" },
  { id: "machines", name: "Machines" },
  { id: "agents", name: "Agents" },
  { id: "council", name: "The council" },
  { id: "today", name: "Today" },
  { id: "own", name: "Foundation's own" },
] as const;
export type DesignChapter = (typeof DESIGN_CHAPTERS)[number]["id"];
