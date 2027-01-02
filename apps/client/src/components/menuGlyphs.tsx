/**
 * The menus' own icons, one family (2026-12-28, Josh: "redesign the icons to make the functions more apparent"). Each is
 * drawn on 16 units in a 1.4 line, round at its ends, and says what the line does to a thing: the thing itself carries a
 * tint of its part of the menu (`f`), what happens to it is the line (`d`). They tint with the words beside them.
 *
 * A menu names its icon by the character it always used; where one character stood for two different things the line
 * names the drawing (`mark`, menuLayout.ts). A character with no drawing here is set as type (Σ, ƒ, x̄).
 */
interface Drawing {
  d: string;
  f?: string;
}
const SHEET = "M3.5 1.9h5.8l3.2 3.2v9h-9z";
const CARD = "M2 3.5h12v9H2z";
const FRAME = "M2.2 5V2.2H5M11 2.2h2.8V5M13.8 11v2.8H11M5 13.8H2.2V11";

export const DRAWINGS = {
  trash: { d: "M2.8 4.4h10.4M6.4 4.4V2.9h3.2v1.5M4.2 4.4l.6 8.7h6.4l.6-8.7M6.8 7v3.6M9.2 7v3.6", f: "M4.2 4.4h7.6l-.6 8.7H4.8z" },
  x: { d: "M4 4l8 8M12 4l-8 8" },
  plus: { d: "M8 3v10M3 8h10" },
  minus: { d: "M3 8h10" },
  check: { d: "M3 8.6l3.2 3.2L13 4.6" },
  dots: { d: "M3.5 8h.01M8 8h.01M12.5 8h.01" },
  pencil: { d: "M3 13l.7-2.9 6.9-6.9 2.2 2.2-6.9 6.9zM9.2 4.6l2.2 2.2", f: "M3 13l.7-2.9 6.9-6.9 2.2 2.2-6.9 6.9z" },
  undo: { d: "M5.6 3L2.6 6l3 3M2.8 6h6.4a3.6 3.6 0 0 1 0 7.2H6" },
  redo: { d: "M10.4 3l3 3-3 3M13.2 6H6.8a3.6 3.6 0 0 0 0 7.2H10" },
  reset: { d: "M3 3v3.4h3.4M3.3 6.2A5.3 5.3 0 1 1 2.8 9.4" },
  copy: { d: "M5.6 5.6h7.6v7.6H5.6zM3.4 10.4h-.6V2.8h7.6v.6", f: "M5.6 5.6h7.6v7.6H5.6z" },
  duplicate: { d: "M5.6 5.6h7.6v7.6H5.6zM3.4 10.4h-.6V2.8h7.6v.6M9.4 7.6v3.6M7.6 9.4h3.6", f: "M5.6 5.6h7.6v7.6H5.6z" },
  cut: { d: "M5.7 10.4L12.4 2.6M10.3 10.4L3.6 2.6M6 11.9a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0M13.8 11.9a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0" },
  paste: { d: "M5.6 3.2H3.4v10.6h9.2V3.2h-2.2M5.6 2.2h4.8v2.2H5.6zM5.8 7.6h4.4M5.8 10.2h3", f: "M3.4 3.2h9.2v10.6H3.4z" },
  erase: { d: "M6 12.8L2.4 9.2l6-6 4.8 4.8-4.8 4.8zM5.4 6.2l4.8 4.8M6 12.8h7.4", f: "M8.4 3.2l4.8 4.8-3 3-4.8-4.8z" },
  expand: { d: "M9.6 2.4h4v4M13.4 2.6L9.4 6.6M6.4 13.6h-4v-4M2.6 13.4l4-4" },
  contract: { d: "M13.4 6.6h-4v-4M9.6 6.4l4-4M2.6 9.4h4v4M6.4 9.6l-4 4" },
  frame: { d: FRAME, f: "M5 5.4h6v5.2H5z" },
  neuron: { d: "M5.4 7.2l5-2.9M5.4 8.8l5 2.9M5.6 8a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0M14 3.6a1.8 1.8 0 1 1-3.6 0a1.8 1.8 0 0 1 3.6 0M14 12.4a1.8 1.8 0 1 1-3.6 0a1.8 1.8 0 0 1 3.6 0", f: "M5.6 8a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0" },
  open: { d: "M9 2.6h4.4V7M13.2 2.8L7.6 8.4M6.4 3.6H2.8v9.6h9.6V9.6" },
  share: { d: "M13.6 2.4L2.2 6.8l4.6 2.4 2.4 4.6zM6.8 9.2l3-3", f: "M13.6 2.4L2.2 6.8l4.6 2.4 2.4 4.6z" },
  ping: { d: "M10.6 8a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 0 1 5.2 0zM10.6 5.4v3.4a1.6 1.6 0 0 0 3.2 0V8a5.8 5.8 0 1 0-2.4 4.7" },
  said: { d: "M6 3.2L2.6 6.4 6 9.6M2.8 6.4h6.4a4 4 0 0 1 4 4v2.4" },
  page: { d: `${SHEET}M9.2 2v3.2h3.2M5.8 8h4.4M5.8 10.6h4.4`, f: SHEET },
  link: { d: "M6.8 9.2a2.7 2.7 0 0 0 3.9 0l2.2-2.2a2.75 2.75 0 0 0-3.9-3.9l-.9.9M9.2 6.8a2.7 2.7 0 0 0-3.9 0L3.1 9a2.75 2.75 0 0 0 3.9 3.9l.9-.9" },
  ports: { d: "M2 5.2h9M8.6 2.8L11 5.2 8.6 7.6M14 10.8H5M7.4 8.4L5 10.8l2.4 2.4" },
  tab: { d: "M1.8 12.8V5.4h1.6l1-2h4.2l1 2h4.6v7.4z", f: "M1.8 5.4h12.4v7.4H1.8z" },
  window: { d: `${CARD}M2 6.2h12M4 4.9h.01M5.8 4.9h.01`, f: "M2 3.5h12v2.7H2z" },
  globe: { d: "M13.8 8A5.8 5.8 0 1 1 2.2 8a5.8 5.8 0 0 1 11.6 0zM2.4 8h11.2M8 2.2c3.2 3.4 3.2 8.2 0 11.6M8 2.2C4.8 5.6 4.8 10.4 8 13.8" },
  // where a card lies
  pin: { d: "M5.8 2.4h4.4M6.4 2.6v4.2L4.2 9.2h7.6L9.6 6.8V2.6M8 9.4v4.4", f: "M6.4 2.6h3.2v4.2l2.2 2.4H4.2l2.2-2.4z" },
  unpin: { d: "M5.8 2.4h4.4M6.4 2.6v4.2L4.2 9.2h7.6L9.6 6.8V2.6M8 9.4v4.4M2.4 13.2L13.4 3" },
  pinLeft: { d: `${CARD}M6.4 3.5v9`, f: "M2 3.5h4.4v9H2z" },
  pinRight: { d: `${CARD}M9.6 3.5v9`, f: "M9.6 3.5H14v9H9.6z" },
  cells: { d: "M2.4 2.4h11.2v11.2H2.4zM8 2.4v11.2M2.4 8h11.2", f: "M2.4 2.4H8V8H2.4z" },
  float: { d: "M5.4 2.4h8.2v8.2H5.4zM2.4 6.2v.01M2.4 9v.01M2.4 11.6v2h2M7 13.6h.01M9.8 13.6h.01", f: "M5.4 2.4h8.2v8.2H5.4z" },
  toFront: { d: "M5 5h8.6v8.6H5zM2.4 9.4v-7h7", f: "M5 5h8.6v8.6H5z" },
  forward: { d: "M2.4 7.4h11.2v6H2.4zM8 5.2V1.8M5.9 3.7L8 1.6l2.1 2.1", f: "M2.4 7.4h11.2v6H2.4z" },
  backward: { d: "M2.4 2.6h11.2v6H2.4zM8 10.8v3.4M5.9 12.3L8 14.4l2.1-2.1" },
  toBack: { d: "M2.4 2.4H11V11H2.4zM13.6 6.6v7h-7" },
  fill: { d: `${CARD}M6.2 6.4L4.2 8l2 1.6M9.8 6.4l2 1.6-2 1.6`, f: CARD },
  asCard: { d: "M2 3h12v10H2zM4.4 5.4h4.8v3.8H4.4z", f: "M4.4 5.4h4.8v3.8H4.4z" },
  minimize: { d: "M2 9.8h12v3H2zM8 2.4v4.8M5.8 5.2L8 7.4l2.2-2.2", f: "M2 9.8h12v3H2z" },
  restore: { d: "M2 6.2h12v7H2zM8 4.6V1.8M5.9 3.7L8 1.6l2.1 2.1", f: "M2 6.2h12v7H2z" },
  fold: { d: "M6 3.6L10.4 8 6 12.4" },
  unfold: { d: "M3.6 6L8 10.4 12.4 6" },
  hideBack: { d: "M2.4 5V2.4H5M7 2.4h2M11 2.4h2.6V5M13.6 7v2M13.6 11v2.6H11M9 13.6H7M5 13.6H2.4V11M2.4 9V7M5 6.4h6M5 9.4h4" },
  showBack: { d: "M2.4 2.4h11.2v11.2H2.4zM5 6.4h6M5 9.4h4", f: "M2.4 2.4h11.2v11.2H2.4z" },
  // a pile
  offPile: { d: "M2.4 10.4v3.2H10M5 7.4h6.4v3.8H5zM8.2 5.2V1.6M6.2 3.4l2-2 2 2", f: "M5 7.4h6.4v3.8H5z" },
  spread: { d: "M1.8 4.6h3.4v6.8H1.8zM6.3 4.6h3.4v6.8H6.3zM10.8 4.6h3.4v6.8h-3.4z", f: "M6.3 4.6h3.4v6.8H6.3z" },
  markdown: { d: "M1.4 3.6h13.2v8.8H1.4zM3.8 10V6l1.9 2.2L7.6 6v4M11.4 6v3.8M9.8 8.4l1.6 1.6L13 8.4" },
  // a picture
  picture: { d: `${CARD}M3 11.6l3-3.2 2 1.9 2.6-2.9 2.6 2.7M6.6 6.3a1.05 1.05 0 1 1-2.1 0a1.05 1.05 0 0 1 2.1 0`, f: "M3 11.6l3-3.2 2 1.9 2.6-2.9 2.6 2.7v1.6H3z" },
  fitWhole: { d: `${CARD}M5 5.6h6v4.8H5z`, f: "M5 5.6h6v4.8H5z" },
  crop: { d: "M4.6 1.6v9.8h9.8M1.6 4.6h9.8v9.8", f: "M4.6 4.6h6.8v6.8H4.6z" },
  contrast: { d: "M13.8 8A5.8 5.8 0 1 1 2.2 8a5.8 5.8 0 0 1 11.6 0zM8 2.2v11.6", f: "M8 2.2a5.8 5.8 0 0 1 0 11.6z" },
  cutout: { d: "M10.4 5.4a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 0 1 4.8 0M3.8 13.4c.4-2.6 2-4 4.2-4s3.8 1.4 4.2 4M2 4.4V2h2.4M11.6 2H14v2.4M2 7v2M14 7v2", f: "M10.4 5.4a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 0 1 4.8 0M3.8 13.4c.4-2.6 2-4 4.2-4s3.8 1.4 4.2 4z" },
  background: { d: `${CARD}M2 8l4.5-4.5M2 12l8.5-8.5M5.5 12.5L14 4M9.5 12.5L14 8` },
  // what a section takes
  note: { d: "M2.6 2.6h10.8v7.2l-3.6 3.6H2.6zM13.2 9.8H9.8v3.4M5.2 5.6h5.6M5.2 8h3", f: "M2.6 2.6h10.8v7.2l-3.6 3.6H2.6z" },
  text: { d: "M3.2 5V3h9.6v2M8 3v10M6.2 13h3.6" },
  record: { d: "M6 3.8a2 2 0 0 1 4 0v3.6a2 2 0 0 1-4 0zM3.6 7.2a4.4 4.4 0 0 0 8.8 0M8 11.8v2.2", f: "M6 3.8a2 2 0 0 1 4 0v3.6a2 2 0 0 1-4 0z" },
  table: { d: "M2 3h12v10H2zM2 6.4h12M2 9.7h12M6.2 3v10", f: "M2 3h12v3.4H2z" },
  map: { d: "M8 14c-2.8-3.2-4.2-5.4-4.2-7.4a4.2 4.2 0 0 1 8.4 0C12.2 8.6 10.8 10.8 8 14zM9.5 6.5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 0 1 3 0", f: "M8 14c-2.8-3.2-4.2-5.4-4.2-7.4a4.2 4.2 0 0 1 8.4 0C12.2 8.6 10.8 10.8 8 14z" },
  upload: { d: "M8 10.4V2.8M5 5.6l3-3 3 3M2.6 10v3.2h10.8V10" },
  download: { d: "M8 2.6v7.6M5 7.4l3 3 3-3M2.6 10v3.2h10.8V10" },
  app: { d: "M2.6 2.6h4.4V7H2.6zM9 2.6h4.4V7H9zM2.6 9H7v4.4H2.6zM9 9h4.4v4.4H9z", f: "M2.6 2.6H7V7H2.6z" },
  spark: { d: "M7 2.4c.5 3.2 1.8 4.5 5 5-3.2.5-4.5 1.8-5 5-.5-3.2-1.8-4.5-5-5 3.2-.5 4.5-1.8 5-5zM12.6 10.6v3M11.1 12.1h3", f: "M7 2.4c.5 3.2 1.8 4.5 5 5-3.2.5-4.5 1.8-5 5-.5-3.2-1.8-4.5-5-5 3.2-.5 4.5-1.8 5-5z" },
  pane: { d: `${CARD}M9.6 3.5v9M11.2 6h1.2M11.2 8h1.2`, f: "M9.6 3.5H14v9H9.6z" },
  huddle: { d: "M2.6 10V8.2a5.4 5.4 0 0 1 10.8 0V10M2.6 9h2v4h-2zM11.4 9h2v4h-2z", f: "M2.6 9h2v4h-2zM11.4 9h2v4h-2z" },
  hash: { d: "M6.2 2.6L4.8 13.4M11.2 2.6L9.8 13.4M2.8 6h10.8M2.4 10h10.8" },
  // each machine by what it is: a box of containers, a small chip, a whole computer, a screen on a cable
  containers: { d: "M1.8 8.2h12.4c0 3.2-2 5-5.6 5-3.8 0-6.4-1.8-6.8-5zM3.4 8V5.6h2.4V8M5.8 8V5.6h2.4V8M8.2 8V5.6h2.4V8M5.8 5.4V3h2.4v2.4", f: "M1.8 8.2h12.4c0 3.2-2 5-5.6 5-3.8 0-6.4-1.8-6.8-5z" },
  chip: { d: "M4.2 4.2h7.6v7.6H4.2zM6.6 6.6h2.8v2.8H6.6zM6 4V2M10 4V2M6 14v-2M10 14v-2M4 6H2M4 10H2M14 6h-2M14 10h-2", f: "M4.2 4.2h7.6v7.6H4.2z" },
  tower: { d: "M4.2 1.8h7.6v12.4H4.2zM6.4 4.4h3.2M6.4 6.6h3.2M8 11.6h.01", f: "M4.2 8.8h7.6v5.4H4.2z" },
  remote: { d: "M2 2.6h12v7.2H2zM8 9.8v2.4M8 12.2H4.6M8 12.2h3.4M3.6 12.2a1 1 0 1 1-.01 0M12.4 12.2a1 1 0 1 1-.01 0", f: "M2 2.6h12v7.2H2z" },
  /** a shape with its points out: a drawing, apart from the pencil that renames */
  drawing: { d: "M3.6 11.8C4 6.6 7 3.8 12 3.6M2.4 11.6h2.4V14H2.4zM11.4 2.4h2.4v2.4h-2.4zM6.2 3.4L11 3.6M3.4 6.4l.2 5", f: "M2.4 11.6h2.4V14H2.4zM11.4 2.4h2.4v2.4h-2.4z" },
  channel: { d: "M2.2 2.8h11.6v8H7.4L4.2 13.6v-2.8h-2zM6.9 4.8l-.6 4M9.7 4.8l-.6 4M5.6 6h5M5.4 7.8h5", f: "M2.2 2.8h11.6v8H7.4L4.2 13.6v-2.8h-2z" },
  bridge: { d: "M1.8 11.6h12.4M3.6 11.4V6.2M12.4 11.4V6.2M3.6 6.4c1.2 3 7.6 3 8.8 0M1.8 7.8l1.8-1.4M14.2 7.8l-1.8-1.4M8 8.8v2.6", f: "M3.6 6.4c1.2 3 7.6 3 8.8 0v5H3.6z" },
  /** what a bag or a bottle wears; what goes out as a file; a script that draws */
  onThing: { d: "M4.6 4.4h6.8l1 9.4H3.6zM4.6 4.4l.8-2.2h5.2l.8 2.2M6 7.4h4v3.4H6z", f: "M6 7.4h4v3.4H6z" },
  brush: { d: "M13.6 2.4L7.4 8.6M7.3 8.2a2.5 2.5 0 0 0-3.1 2.4c0 1.4-.9 2.2-2 2.5c2.7 1.3 6.9.6 6.9-2.7a2.5 2.5 0 0 0-1.8-2.2z", f: "M7.3 8.2a2.5 2.5 0 0 0-3.1 2.4c0 1.4-.9 2.2-2 2.5c2.7 1.3 6.9.6 6.9-2.7a2.5 2.5 0 0 0-1.8-2.2z" },
  askPicture: { d: "M2 3h7M2 3v10h12V7.4M2 11l3.4-3.4L9 11.2l1.8-1.8L14 12.4M12.4 1.8v4M10.4 3.8h4", f: "M2 11l3.4-3.4L9 11.2l1.8-1.8L14 12.4V13H2z" },
  plugin: { d: "M6.2 3.4a1.8 1.8 0 0 1 3.6 0v.8h3v3h-.8a1.8 1.8 0 0 0 0 3.6h.8v3H3.2v-9.6h3z", f: "M6.2 3.4a1.8 1.8 0 0 1 3.6 0v.8h3v3h-.8a1.8 1.8 0 0 0 0 3.6h.8v3H3.2v-9.6h3z" },
  unite: { d: "M2.4 2.4h7.4v3.8h3.8v7.4H6.2V9.8H2.4z", f: "M2.4 2.4h7.4v3.8h3.8v7.4H6.2V9.8H2.4z" },
  minusFront: { d: "M2.4 2.4h7.4v3.8H6.2v3.6H2.4zM9.8 6.2h3.8v7.4H6.2V9.8", f: "M2.4 2.4h7.4v3.8H6.2v3.6H2.4z" },
  intersect: { d: "M2.4 2.4h7.4v7.4H2.4zM6.2 6.2h7.4v7.4H6.2z", f: "M6.2 6.2h3.6v3.6H6.2z" },
  exclude: { d: "M2.4 2.4h7.4v7.4H2.4zM6.2 6.2h7.4v7.4H6.2z", f: "M2.4 2.4h7.4v3.8H6.2v3.6H2.4zM9.8 6.2h3.8v7.4H6.2V9.8h3.6z" },
  machine: { d: "M2 3h12v8H2zM6 13.6h4M8 11v2.6M5 6l1.6 1.2L5 8.4M8 8.6h2.4", f: "M2 3h12v8H2z" },
  helm: { d: "M12 8a4 4 0 1 1-8 0a4 4 0 0 1 8 0M9.2 8a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 0 1 2.4 0M8 1.8v5M8 9.2v5M1.8 8h5M9.2 8h5M3.7 3.7l3.4 3.4M8.9 8.9l3.4 3.4M12.3 3.7L8.9 7.1M7.1 8.9l-3.4 3.4" },
  figure: { d: "M10.2 4.4a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 0 1 4.4 0M3.6 13.8c0-3.2 1.7-5 4.4-5s4.4 1.8 4.4 5z", f: "M3.6 13.8c0-3.2 1.7-5 4.4-5s4.4 1.8 4.4 5z" },
  mesh: { d: "M8 1.9l5.3 3.05v6.1L8 14.1l-5.3-3.05v-6.1zM2.7 4.95L8 8l5.3-3.05M8 8v6.1", f: "M8 1.9l5.3 3.05L8 8 2.7 4.95z" },
  collection: { d: "M4.4 5.2h9.2v8H4.4zM2.4 10.6V3.2h8.8", f: "M4.4 5.2h9.2v8H4.4z" },
  pipeline: { d: "M1.8 6h3.6v4H1.8zM10.6 6h3.6v4h-3.6zM5.6 8h4.4M8.2 6.2L10 8l-1.8 1.8", f: "M10.6 6h3.6v4h-3.6z" },
  tool: { d: "M9.6 6.4l-6 6 1.2 1.2 6-6M9.2 3.4a3 3 0 0 1 3.8-.6l-1.8 1.8.4 1 1 .4 1.2-1.8" },
  // a section on the grid
  grid: { d: "M2.4 2.4h11.2v11.2H2.4zM6.1 2.4v11.2M9.9 2.4v11.2M2.4 6.1h11.2M2.4 9.9h11.2" },
  splitColumns: { d: `${CARD}M8 2v12`, f: "M8 3.5h6v9H8z" },
  splitRows: { d: "M2.6 2.2h10.8v11.6H2.6zM1.4 8h13.2", f: "M2.6 8h10.8v5.8H2.6z" },
  merge: { d: `${CARD}M4.2 8h2.6M5.6 6.6L7 8 5.6 9.4M11.8 8H9.2M10.4 6.6L9 8l1.4 1.4`, f: CARD },
  addLeft: { d: "M7.6 3h6.4v10H7.6zM3.4 5.8v4.4M1.2 8h4.4", f: "M7.6 3H14v10H7.6z" },
  addRight: { d: "M2 3h6.4v10H2zM12.6 5.8v4.4M10.4 8h4.4", f: "M2 3h6.4v10H2z" },
  addAbove: { d: "M3 7.6h10V14H3zM8 1.2v4.4M5.8 3.4h4.4", f: "M3 7.6h10V14H3z" },
  addBelow: { d: "M3 2h10v6.4H3zM8 10.4v4.4M5.8 12.6h4.4", f: "M3 2h10v6.4H3z" },
  tidy: { d: "M2.4 2.6h5v5h-5zM9.6 2.6h4v2.6h-4zM9.6 7.4h4v6h-4zM2.4 9.8h5v3.6h-5z", f: "M2.4 2.6h5v5h-5z" },
  pick: { d: "M2.6 2.6h1.6M6.4 2.6h1.6M10.2 2.6h1.6M2.6 6.4V8M2.6 10.2v1.6M13.4 2.6v1.6M7 7l6.6 2.6-2.9 1.1-1.1 2.9z", f: "M7 7l6.6 2.6-2.9 1.1-1.1 2.9z" },
  archive: { d: "M2 3h12v3H2zM3 6v7.4h10V6M6.4 8.8h3.2", f: "M2 3h12v3H2z" },
  putBack: { d: "M2.4 8.4v5h11.2v-5M8 2v7.4M5.2 6.8L8 9.6l2.8-2.8", f: "M2.4 10.6h11.2v2.8H2.4z" },
  // a table
  left: { d: "M13 8H3.2M6.8 4.2L3 8l3.8 3.8" },
  right: { d: "M3 8h9.8M9.2 4.2L13 8l-3.8 3.8" },
  up: { d: "M8 13V3.2M4.2 6.8L8 3l3.8 3.8" },
  down: { d: "M8 3v9.8M4.2 9.2L8 13l3.8-3.8" },
  toTop: { d: "M3 2.6h10M8 13.4V5.6M4.6 8.8L8 5.4l3.4 3.4" },
  toBottom: { d: "M3 13.4h10M8 2.6v7.8M4.6 7.2L8 10.6l3.4-3.4" },
  upAll: { d: "M4.2 7.4L8 3.6l3.8 3.8M4.2 12L8 8.2l3.8 3.8" },
  downAll: { d: "M4.2 4L8 7.8 11.8 4M4.2 8.6L8 12.4l3.8-3.8" },
  mergeRows: { d: "M3 2.4h10v11.2H3zM8 4.2v2.6M6.6 5.6L8 7l1.4-1.4M8 11.8V9.2M6.6 10.4L8 9l1.4 1.4" },
  clock: { d: "M13.8 8A5.8 5.8 0 1 1 2.2 8a5.8 5.8 0 0 1 11.6 0zM8 4.6V8l2.4 1.6" },
  filter: { d: "M2.4 3.2h11.2L9.4 8.2v4.6l-2.8-1.4V8.2z", f: "M2.4 3.2h11.2L9.4 8.2H6.6z" },
  dashed: { d: "M6.6 2.4a5.8 5.8 0 0 1 2.8 0M12.2 4a5.8 5.8 0 0 1 1.4 2.4M13.6 9.6a5.8 5.8 0 0 1-1.4 2.4M9.4 13.6a5.8 5.8 0 0 1-2.8 0M3.8 12a5.8 5.8 0 0 1-1.4-2.4M2.4 6.4A5.8 5.8 0 0 1 3.8 4" },
  // the rest
  play: { d: "M5 3l7.6 5L5 13z", f: "M5 3l7.6 5L5 13z" },
  stop: { d: "M4 4h8v8H4z", f: "M4 4h8v8H4z" },
  ring: { d: "M12.4 8a4.4 4.4 0 1 1-8.8 0a4.4 4.4 0 0 1 8.8 0" },
  live: { d: "M10 8a2 2 0 1 1-4 0a2 2 0 0 1 4 0M4.2 4.2a5.4 5.4 0 0 0 0 7.6M11.8 4.2a5.4 5.4 0 0 1 0 7.6", f: "M10 8a2 2 0 1 1-4 0a2 2 0 0 1 4 0" },
  target: { d: "M13.2 8A5.2 5.2 0 1 1 2.8 8a5.2 5.2 0 0 1 10.4 0M10 8a2 2 0 1 1-4 0a2 2 0 0 1 4 0" },
  zoom: { d: "M11.4 7A4.4 4.4 0 1 1 2.6 7a4.4 4.4 0 0 1 8.8 0M10.3 10.3l3.3 3.3" },
  star: { d: "M8 2.2l1.75 3.7 4.05.5-3 2.8.8 4L8 11.2l-3.6 2 .8-4-3-2.8 4.05-.5z", f: "M8 2.2l1.75 3.7 4.05.5-3 2.8.8 4L8 11.2l-3.6 2 .8-4-3-2.8 4.05-.5z" },
  settings: { d: "M2 5h2.2M8 5h6M2 11h6M11.8 11H14M8 5a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0M11.8 11a1.9 1.9 0 1 1-3.8 0a1.9 1.9 0 0 1 3.8 0" },
  thread: { d: "M2.4 3h11.2v7.6H7.2L4 13.4v-2.8H2.4zM5 5.8h6M5 8h3.6", f: "M2.4 3h11.2v7.6H7.2L4 13.4v-2.8H2.4z" },
  spot: { d: "M8 1.8v3M8 11.2v3M1.8 8h3M11.2 8h3M11.2 8a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 0 1 6.4 0" },
  command: { d: "M2 3h12v10H2zM4.6 6l2 2-2 2M8.2 10.2h3" },
  branch: { d: "M4.6 5v6M11.4 6.6c0 2.4-3.4 1.8-6.4 3.6M6.2 3.4a1.6 1.6 0 1 1-3.2 0a1.6 1.6 0 0 1 3.2 0M6.2 12.6a1.6 1.6 0 1 1-3.2 0a1.6 1.6 0 0 1 3.2 0M13 5a1.6 1.6 0 1 1-3.2 0A1.6 1.6 0 0 1 13 5" },
  // the way back to the grid (an arrow coming down into it), and where a thing stands on it (one cell lit)
  toGrid: { d: "M2.4 6.6h7v7h-7zM5.9 6.6v7M2.4 10.1h7M14 2L8.6 7.4M8.4 3.6v4h4", f: "M5.9 6.6h3.5v3.5H5.9z" },
  onGrid: { d: "M2.4 2.4h11.2v11.2H2.4zM6.1 2.4v11.2M9.9 2.4v11.2M2.4 6.1h11.2M2.4 9.9h11.2", f: "M6.1 6.1h3.8v3.8H6.1z" },
  // the sheet's own
  paint: { d: "M3 2.6h8.6v3.6H3zM11.6 4.2h1.8v3.6H7.6v2M6.6 9.8h2v3.8h-2z", f: "M3 2.6h8.6v3.6H3z" },
  freeze: { d: "M2 2.6h12v10.8H2zM2 6h12M6 2.6v10.8", f: "M2 2.6h12V6H6v7.4H2z" },
  rules: { d: "M2 2.6h12v10.8H2zM2 6.2h12M2 9.8h12M7.6 2.6v10.8", f: "M7.6 6.2H14v3.6H7.6z" },
  sort: { d: "M4.6 3v9.6M2.4 10.4l2.2 2.4 2.2-2.4M9 4h5M9 7.4h3.8M9 10.8h2.4" },
  functions: { d: "M9.8 3.2c-1.6-.7-2.7 0-3 1.8L5.6 11c-.3 1.8-1.4 2.4-2.8 1.8M4.4 6.8h4M9.6 8.2l3.8 4.4M13.4 8.2l-3.8 4.4" },
  newTable: { d: "M14 8.4V3H2v10h6.4M2 6.4h12M6.2 3v10M12 10.4v4M10 12.4h4", f: "M2 3h12v3.4H2z" },
  width: { d: "M2 8h12M4.6 5.4L2 8l2.6 2.6M11.4 5.4L14 8l-2.6 2.6" },
} satisfies Record<string, Drawing>;

export type MenuMark = keyof typeof DRAWINGS;

/**
 * Which part of the menu a line belongs to, said by the tint of its icon's solid half (2026-12-30, Josh: "we need better
 * icons to distinguish between different parts"): things you put down, where a thing lies, people and talk, machines,
 * and what goes out or in. The line of the drawing stays the words' ink. Agents keep violet and removing keeps red, by
 * their row; one that is in no part has the ink's own tint.
 */
export type MenuPart = "thing" | "place" | "talk" | "machine" | "out";
const PARTS: Record<MenuPart, readonly MenuMark[]> = {
  thing: ["note", "text", "record", "table", "map", "upload", "app", "drawing", "picture", "brush", "askPicture", "page", "mesh", "figure", "collection", "pipeline", "tool", "duplicate", "plugin", "markdown", "onThing", "asCard"],
  place: ["pin", "unpin", "pinLeft", "pinRight", "cells", "float", "toFront", "forward", "backward", "toBack", "fill", "minimize", "restore", "frame", "tidy", "splitColumns", "splitRows", "merge", "addLeft", "addRight", "addAbove", "addBelow", "archive", "putBack", "grid", "pick", "offPile", "spread", "unite", "minusFront", "intersect", "exclude"],
  talk: ["ping", "share", "said", "thread", "huddle", "channel", "bridge", "hash", "live"],
  machine: ["machine", "containers", "chip", "tower", "remote", "helm", "command", "neuron", "pane", "ports", "branch"],
  out: ["copy", "paste", "download", "link", "open", "tab", "window", "globe"],
};
const PART_OF = new Map<MenuMark, MenuPart>((Object.entries(PARTS) as Array<[MenuPart, readonly MenuMark[]]>).flatMap(([part, marks]) => marks.map((m) => [m, part] as const)));
export const partOf = (mark: MenuMark): MenuPart | undefined => PART_OF.get(mark);

/** the characters the menus name their icons by, and the drawing each is */
const BY_CHAR: Record<string, MenuMark> = {
  "🗑": "trash", "✕": "x", "+": "plus", "＋": "plus", "−": "minus", "✓": "check", "…": "dots", "✎": "pencil", "↶": "undo", "↷": "redo",
  "↺": "reset", "⧉": "copy", "⿻": "duplicate", "✂": "cut", "⎘": "paste", "⌫": "erase", "⤢": "expand", "⤡": "contract", "⛶": "frame",
  "⌬": "neuron", "↗": "open", "@": "ping", "↩": "said", "▤": "page", "⌁": "link", "🔗": "link", "⇄": "ports", "◈": "tab", "◉": "globe",
  "◧": "pinLeft", "◨": "pane", "⌗": "cells", "✥": "float", "◳": "fill", "◱": "asCard", "▁": "minimize", "▢": "restore", "▸": "fold", "▾": "unfold",
  "⇱": "offPile", "⊞": "table", "M↓": "markdown", "◐": "contrast", "¶": "note", T: "text", "◍": "map", "⇪": "upload", "✦": "spark", "#": "hash",
  "⎈": "helm", "☺": "figure", "❖": "collection", "⇢": "pipeline", "⚒": "tool", "▦": "grid", "◫": "splitColumns", "⬓": "splitRows", "☐": "pick",
  "⊟": "archive", "▣": "machine", "▭": "window", "↑": "up", "↓": "down", "←": "left", "→": "right", "⤒": "toTop", "⤓": "toBottom", "⇈": "upAll",
  "⇊": "downAll", "⇕": "mergeRows", "⇔": "merge", "⇤": "addLeft", "⇥": "addRight", "⏷": "filter", "◌": "dashed", "▷": "play", "▶": "play",
  "■": "stop", "○": "ring", "●": "live", "◎": "target", "⊙": "zoom", "★": "star", "⚙": "settings", "≡": "thread", "◦": "ring", "⌖": "spot",
  "⌘": "command", "⑂": "branch", "↔": "width",
};

export const markOf = (icon?: string, mark?: MenuMark): MenuMark | undefined => mark ?? (icon ? BY_CHAR[icon] : undefined);

export function MenuGlyph({ mark }: { mark: MenuMark }) {
  const g: Drawing = DRAWINGS[mark];
  return (
    <svg className="menu-glyph" width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={mark === "dots" ? 2 : 1.4} strokeLinecap="round" strokeLinejoin="round" data-mark={mark} data-part={partOf(mark)} aria-hidden>
      {g.f && <path className="menu-glyph-solid" d={g.f} stroke="none" />}
      <path d={g.d} />
    </svg>
  );
}
