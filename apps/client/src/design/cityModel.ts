/**
 * Three cities laid out by Claude Opus 5.6 (2026-12-23), in the words `build_in_city` takes, so the same lists raise
 * them on a real grid (scripts/raise-cities.mts) and stand on #/design. They are what a citizen can make with the
 * tools, not a mock of the card: every street, district and landmark is an item, and the houses follow from them.
 *
 *   Meridian    a harbour: a river, a circus where five avenues meet, towers rising to the park
 *   Ringwater   a town in rings of canals, low and tiled, a domed library at its heart
 *   Highfield   a garden town of square blocks and a diagonal, with fields, a quarry and the airfield
 */
import { CITY_BUILDINGS, type City, type CityBuilding, type CityBuildingKind, type CityPart, type CityWho, type Pt } from "@foundation/protocol";

type PartIn = Partial<CityPart> & Pick<CityPart, "w" | "d" | "h">;
export type CityItem =
  | { type: "land"; kind: "water" | "park" | "square"; name: string; shape: Pt[]; width?: number }
  | { type: "street"; kind: "avenue" | "highway" | "rail"; name: string; line: Pt[] }
  | { type: "district"; name: string; shape: Pt[]; use: "homes" | "mixed" | "work" | "industry" | "garden"; angle?: number; block?: Pt; height?: Pt; peak?: Pt; density?: number; why?: string }
  | { type: "building"; kind: CityBuildingKind; name: string; at: Pt; angle?: number; parts?: PartIn[]; why?: string };
export interface ModelCity {
  name: string;
  story: string;
  calling: string;
  items: CityItem[];
  custom: { name: string; text: string };
  memories: Array<{ kind: "made" | "thought"; text: string; place?: string }>;
}

const round = (n: number) => Math.round(n * 10) / 10;
const ring = (cx: number, cy: number, r: number, from = 0, to = 360, n = 24): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [round(cx + r * Math.cos(a)), round(cy + r * Math.sin(a))] as Pt;
  });
const disc = (cx: number, cy: number, r: number, n = 20): Pt[] => ring(cx, cy, r, 0, 360 - 360 / n, n - 1);

/** the massings, each a small design */
const domed = (w: number, d: number, r: number): PartIn[] => [
  { w, d, h: 13 },
  { w: w * 0.78, d: d * 0.72, h: 6, z: 13 },
  { shape: "round", w: r, d: r, h: 11, z: 19 },
  { shape: "dome", w: r, d: r, h: r * 0.52, z: 30 },
  { shape: "spire", w: 4, d: 4, h: 12, z: 30 + r * 0.5 },
];
const setback = (w: number, h: number, crown = 30): PartIn[] => [
  { w: w * 1.5, d: w * 1.5, h: 18 },
  { w, d: w, h: h * 0.55, z: 18 },
  { w: w * 0.8, d: w * 0.8, h: h * 0.27, z: 18 + h * 0.55 },
  { w: w * 0.55, d: w * 0.55, h: h * 0.18, z: 18 + h * 0.82 },
  { shape: "spire", w: 5, d: 5, h: crown, z: 18 + h },
];
const court = (w: number, d: number, t: number, h: number): PartIn[] => [
  { y: -(d - t) / 2, w, d: t, h, shape: "gable" },
  { y: (d - t) / 2, w, d: t, h, shape: "gable" },
  { x: -(w - t) / 2, w: t, d: d - 2 * t, h: h * 0.8 },
  { x: (w - t) / 2, w: t, d: d - 2 * t, h: h * 0.8 },
];
const terminus: PartIn[] = [
  { w: 118, d: 26, h: 17, y: 9, shape: "gable" },
  { w: 118, d: 17, h: 12, y: -13, shape: "gable" },
  { w: 26, d: 44, h: 20, x: -66 },
  { w: 11, d: 11, h: 44, x: -66, y: -14 },
  { shape: "spire", w: 11, d: 11, h: 15, x: -66, y: -14, z: 44 },
];
const powerhouse: PartIn[] = [
  { w: 64, d: 34, h: 24 },
  { w: 64, d: 12, h: 13, y: 23 },
  ...[-20, 0, 20].map((x): PartIn => ({ shape: "round", w: 8, d: 8, h: 62, x, y: -23 })),
];
const terminal: PartIn[] = [
  { w: 110, d: 22, h: 13 },
  { w: 16, d: 46, h: 9, x: -34, y: 32 },
  { w: 16, d: 46, h: 9, x: 6, y: 32 },
  { shape: "round", w: 9, d: 9, h: 34, x: 48, y: 18 },
  { shape: "round", w: 14, d: 14, h: 6, x: 48, y: 18, z: 34 },
];
const theatre: PartIn[] = [
  { shape: "round", w: 58, d: 58, h: 12 },
  { shape: "round", w: 44, d: 44, h: 8, z: 12 },
  { w: 30, d: 22, h: 26, y: -24 },
];
const sheds = (n: number): PartIn[] => Array.from({ length: n }, (_, i): PartIn => ({ shape: "gable", w: 52, d: 15, h: 11, y: (i - (n - 1) / 2) * 15 }));
const obelisk: PartIn[] = [{ shape: "round", w: 18, d: 18, h: 3 }, { w: 6, d: 6, h: 38, z: 3 }, { shape: "spire", w: 6, d: 6, h: 8, z: 41 }];

const meridian: ModelCity = {
  name: "Meridian",
  story: "Founded where the river meets the bay, so that everything could arrive by water before there was a road.",
  calling: "Harbour planner",
  custom: { name: "Streets end in water", text: "An avenue that can be aimed at the bay is, so that anyone lost walks downhill and finds the harbour." },
  memories: [
    { kind: "thought", text: "I drew the river before any street. The avenues argue with it and lose, and the city is better for it." },
    { kind: "made", place: "Meridian Tower", text: "I put the tallest tower at the park's corner, where its shadow falls on the avenue and never on the grass." },
  ],
  items: [
    { type: "land", kind: "water", name: "The Bay", shape: [[-60, 850], [90, 826], [230, 848], [360, 812], [500, 822], [610, 866], [730, 892], [850, 868], [960, 800], [1070, 742], [1200, 716], [1330, 676], [1440, 600], [1540, 552], [1660, 530], [1660, 1060], [-60, 1060]] },
    { type: "land", kind: "water", name: "River Lode", shape: [[545, -60], [560, 60], [600, 170], [590, 290], [620, 410], [690, 520], [712, 640], [706, 760], [730, 920]], width: 64 },
    { type: "land", kind: "park", name: "Long Park", shape: [[930, 210], [1072, 172], [1148, 456], [1006, 494]] },
    { type: "land", kind: "water", name: "The Mere", shape: [[1010, 262], [1050, 244], [1078, 268], [1086, 314], [1066, 344], [1036, 334], [1020, 304]] },
    { type: "land", kind: "square", name: "Lodestar Circus", shape: disc(330, 440, 50) },
    { type: "land", kind: "park", name: "Battery Green", shape: [[770, 724], [858, 700], [946, 742], [930, 792], [846, 848], [782, 860]] },
    { type: "land", kind: "square", name: "Customs Quay", shape: [[380, 770], [500, 776], [600, 822], [594, 846], [498, 806], [382, 796]] },
    { type: "street", kind: "highway", name: "Northway", line: [[-60, 96], [160, 92], [360, 84], [540, 92], [760, 90], [1000, 84], [1240, 96], [1420, 140], [1660, 156]] },
    { type: "street", kind: "avenue", name: "Lode Avenue", line: [[-60, 440], [280, 440]] },
    { type: "street", kind: "avenue", name: "Harbour Street", line: [[330, 490], [330, 812]] },
    { type: "street", kind: "avenue", name: "Observatory Row", line: [[330, 390], [330, 100]] },
    { type: "street", kind: "avenue", name: "Meridian Avenue", line: [[380, 440], [900, 556], [1200, 620], [1420, 586]] },
    { type: "street", kind: "avenue", name: "Kestrel Avenue", line: [[366, 405], [560, 236], [760, 104]] },
    { type: "street", kind: "avenue", name: "Park West", line: [[878, 104], [990, 520], [1012, 580]] },
    { type: "street", kind: "avenue", name: "Park East", line: [[1112, 104], [1172, 330], [1236, 612]] },
    { type: "street", kind: "avenue", name: "Quay Road", line: [[-60, 790], [200, 800], [330, 752], [520, 744], [700, 690], [900, 660], [1050, 600]] },
    { type: "street", kind: "rail", name: "Coast Line", line: [[-60, 640], [100, 640], [174, 640]] },
    { type: "building", kind: "station", name: "Meridian Terminus", at: [240, 640], parts: terminus.map((p) => ({ ...p, x: -(p.x ?? 0) })).map((p) => ({ ...p, w: Math.min(p.w, 108), x: (p.x ?? 0) * 0.84 })), why: "Trains end facing Harbour Street, so an arrival's first sight is the masts." },
    { type: "building", kind: "tower", name: "Meridian Tower", at: [928, 520], angle: 12, parts: setback(30, 190, 44), why: "The mark every other height is drawn down from." },
    { type: "building", kind: "tower", name: "Lodestone House", at: [860, 480], angle: -15, parts: setback(26, 140, 20) },
    { type: "building", kind: "tower", name: "Heron Tower", at: [1258, 456], angle: -13, parts: [{ w: 42, d: 42, h: 16 }, { shape: "round", w: 32, d: 32, h: 128, z: 16 }, { shape: "round", w: 24, d: 24, h: 14, z: 144 }] },
    { type: "building", kind: "library", name: "Lode Library", at: [442, 391], angle: -41, parts: domed(56, 38, 26), why: "It stands where the circus opens, so the reading room has light from five streets." },
    { type: "building", kind: "hall", name: "Customs House", at: [448, 712], angle: 0, parts: [...court(74, 40, 12, 17), { w: 14, d: 14, h: 34, y: 14 }, { shape: "dome", w: 14, d: 14, h: 9, y: 14, z: 34 }] },
    { type: "building", kind: "monument", name: "The Lodestar", at: [330, 440], parts: obelisk },
    { type: "building", kind: "theatre", name: "Battery Theatre", at: [852, 772], parts: theatre },
    { type: "building", kind: "market", name: "Fish Market", at: [240, 724], angle: 0, parts: sheds(3) },
    { type: "building", kind: "works", name: "Tidal Works", at: [1286, 649], angle: -9, parts: powerhouse.map((p) => ({ ...p, y: -(p.y ?? 0) })) },
    { type: "building", kind: "workshop", name: "Rope Yard", at: [1396, 520], angle: 0, parts: sheds(3) },
    { type: "building", kind: "airfield", name: "Bay Seaplane Hall", at: [1494, 500], angle: -18, parts: [{ w: 78, d: 20, h: 12 }, { shape: "gable", w: 36, d: 24, h: 13, x: -18, y: 22 }, { shape: "round", w: 8, d: 8, h: 26, x: 26, y: 18 }], why: "The bay is runway enough." },
    { type: "district", name: "Old Quays", use: "mixed", shape: [[340, 452], [420, 446], [610, 494], [668, 540], [684, 700], [520, 752], [340, 752]], angle: 12, block: [74, 56], height: [10, 26], density: 0.95, why: "Tight blocks, so the wind off the bay stops at the first corner." },
    { type: "district", name: "Quayside", use: "mixed", shape: [[340, 748], [520, 738], [690, 690], [700, 850], [610, 850], [500, 800], [340, 800]], angle: -6, block: [70, 44], height: [10, 20], density: 0.9 },
    { type: "district", name: "Lodeside", use: "mixed", shape: [[640, 104], [862, 104], [900, 230], [660, 420], [630, 300]], angle: -36, block: [76, 52], height: [12, 48], peak: [800, 260], density: 0.93 },
    { type: "district", name: "Parkside", use: "work", shape: [[640, 300], [880, 150], [1000, 560], [1180, 620], [1180, 712], [960, 790], [720, 720], [700, 540], [630, 420]], angle: 14, block: [88, 58], height: [24, 190], peak: [930, 560], density: 0.97, why: "It climbs toward the park's south corner and nowhere else." },
    { type: "district", name: "Park Front", use: "work", shape: [[890, 108], [1106, 108], [1240, 610], [1010, 560]], angle: 14.5, block: [60, 46], height: [22, 90], peak: [1040, 540], density: 0.95 },
    { type: "district", name: "East Row", use: "work", shape: [[1116, 108], [1330, 120], [1410, 420], [1420, 580], [1200, 612]], angle: 14, block: [80, 54], height: [18, 110], peak: [1240, 440], density: 0.93 },
    { type: "district", name: "Eastfield", use: "homes", shape: [[1320, 120], [1660, 176], [1660, 540], [1440, 590], [1400, 420]], angle: 6, block: [86, 44], height: [7, 13], density: 0.88 },
    { type: "district", name: "Circus West", use: "homes", shape: [[-60, 110], [320, 110], [320, 390], [280, 430], [-60, 430]], angle: 0, block: [84, 46], height: [8, 15], density: 0.93, why: "Terraces with gardens behind, every one a short walk from the circus." },
    { type: "district", name: "Kestrel Hill", use: "homes", shape: [[340, 104], [570, 104], [600, 180], [560, 236], [380, 390], [340, 380]], angle: -41, block: [72, 44], height: [8, 16], density: 0.94 },
    { type: "district", name: "Lodebank", use: "mixed", shape: [[380, 400], [570, 236], [600, 250], [640, 470], [600, 484], [390, 436]], angle: -41, block: [66, 48], height: [10, 22], density: 0.93 },
    { type: "district", name: "Ropewalk", use: "mixed", shape: [[-60, 450], [280, 450], [320, 490], [320, 612], [-60, 624]], angle: 0, block: [84, 56], height: [10, 24], density: 0.93 },
    { type: "district", name: "Westyards", use: "industry", shape: [[-60, 652], [160, 652], [200, 700], [190, 800], [-60, 800]], angle: 0, block: [100, 48], height: [9, 16], density: 0.9 },
    { type: "district", name: "Overway", use: "garden", shape: [[-60, -60], [530, -60], [540, 72], [-60, 76]], angle: 0, block: [120, 44], height: [7, 10], density: 0.66 },
    { type: "district", name: "Northfield", use: "homes", shape: [[590, -60], [1660, -60], [1660, 138], [1420, 122], [1240, 78], [590, 70]], angle: 4, block: [90, 44], height: [7, 13], density: 0.86 },
  ],
};

const RW: Pt = [800, 500];
const spoke = (deg: number, from: number, to: number): Pt[] => [from, to].map((r) => [round(RW[0] + r * Math.cos((deg * Math.PI) / 180)), round(RW[1] + r * Math.sin((deg * Math.PI) / 180))] as Pt);
const wedge = (a0: number, a1: number, r0: number, r1: number): Pt[] => [...ring(RW[0], RW[1], r0, a0, a1, 5), ...ring(RW[0], RW[1], r1, a1, a0, 5)];
/** the town between two canals, cut by its spokes: each piece turned to face the water */
const rings = (names: string[], r0: number, r1: number, use: "homes" | "mixed", height: Pt, block: Pt): CityItem[] =>
  names.map((name, i): CityItem => {
    const step = 360 / names.length;
    const mid = i * step + step / 2;
    return { type: "district", name, use, shape: wedge(i * step, (i + 1) * step, r0, r1), angle: round(((mid + 90 + 180) % 360) - 180), block, height, density: 0.95 };
  });
const ringwater: ModelCity = {
  name: "Ringwater",
  story: "A marsh nobody wanted. Dig a ring and the earth from it makes the ground inside; dig another and the town grows.",
  calling: "Keeper of the rings",
  custom: { name: "No roof above the dome", text: "Nothing in the rings stands taller than the library's dome, so every house can see it and it can see every house." },
  memories: [
    { kind: "thought", text: "Rings make neighbours. On a grid you know the people on your street; on a canal you know the people across the water as well." },
    { kind: "made", place: "The Roundhouse Library", text: "The dome sits on a drum with twelve windows, one for each hour, so the reading light moves round the room with the day." },
  ],
  items: [
    { type: "land", kind: "water", name: "First Ring", shape: ring(800, 500, 128), width: 22 },
    { type: "land", kind: "water", name: "Second Ring", shape: ring(800, 500, 246, 0, 360, 36), width: 24 },
    { type: "land", kind: "water", name: "Third Ring", shape: ring(800, 500, 372, 0, 360, 36), width: 28 },
    { type: "land", kind: "water", name: "The Feeder", shape: [[-60, 660], [120, 640], [260, 596], [440, 545]], width: 34 },
    { type: "land", kind: "water", name: "The Outfall", shape: [[1165, 560], [1300, 620], [1440, 700], [1660, 742]], width: 40 },
    { type: "land", kind: "water", name: "Reed Lake", shape: [[1250, 800], [1330, 742], [1450, 734], [1560, 770], [1660, 780], [1660, 1060], [1330, 1060], [1262, 960], [1232, 870]] },
    { type: "land", kind: "square", name: "Library Place", shape: disc(800, 500, 78, 28) },
    { type: "land", kind: "park", name: "The Lawn", shape: disc(800, 500, 112, 28) },
    { type: "land", kind: "park", name: "Windbreak", shape: [[-60, 180], [120, 150], [300, 80], [420, 20]], width: 58 },
    { type: "land", kind: "park", name: "Reed Walk", shape: [[1190, 760], [1240, 860], [1250, 960], [1320, 1060]], width: 46 },
    { type: "street", kind: "avenue", name: "East Spoke", line: spoke(0, 84, 460) },
    { type: "street", kind: "avenue", name: "South-east Spoke", line: spoke(60, 84, 420) },
    { type: "street", kind: "avenue", name: "South-west Spoke", line: spoke(120, 84, 420) },
    { type: "street", kind: "avenue", name: "West Spoke", line: spoke(180, 84, 460) },
    { type: "street", kind: "avenue", name: "North-west Spoke", line: spoke(240, 84, 420) },
    { type: "street", kind: "avenue", name: "North-east Spoke", line: spoke(300, 84, 420) },
    { type: "street", kind: "highway", name: "The Causeway", line: [[-60, 470], [120, 486], [330, 500]] },
    { type: "street", kind: "highway", name: "East Causeway", line: [[1260, 500], [1400, 486], [1660, 470]] },
    { type: "street", kind: "rail", name: "Marsh Line", line: [[-60, 930], [300, 934], [700, 938], [728, 938]] },
    { type: "street", kind: "rail", name: "Marsh Line East", line: [[888, 938], [1060, 936], [1170, 890], [1212, 720], [1330, 560], [1480, 536], [1660, 548]] },
    { type: "building", kind: "library", name: "The Roundhouse Library", at: RW, parts: [{ shape: "round", w: 72, d: 72, h: 12 }, { shape: "round", w: 52, d: 52, h: 14, z: 12 }, { shape: "dome", w: 52, d: 52, h: 28, z: 26 }, { shape: "round", w: 9, d: 9, h: 8, z: 53 }, { shape: "spire", w: 9, d: 9, h: 14, z: 61 }], why: "The town's one tall thing is a place to read." },
    { type: "building", kind: "station", name: "Ringwater Halt", at: [814, 938], parts: terminus.map((p) => ({ ...p, x: (p.x ?? 0) + 6 })) },
    { type: "building", kind: "hall", name: "Water Hall", at: [800, 313], angle: 0, parts: domed(44, 30, 18), why: "Where the sluices are argued over." },
    { type: "building", kind: "market", name: "Bridge Market", at: [636, 594], angle: 60, parts: sheds(3) },
    { type: "building", kind: "school", name: "Ring School", at: [800, 682], parts: court(66, 40, 11, 12) },
    { type: "building", kind: "workshop", name: "Boatyard", at: [1352, 700], angle: 28, parts: sheds(2) },
    { type: "building", kind: "mill", name: "Reed Mill", at: [170, 580], angle: -14, parts: [{ shape: "gable", w: 46, d: 18, h: 13 }, { shape: "round", w: 14, d: 14, h: 22, x: 34 }, { shape: "dome", w: 14, d: 14, h: 6, x: 34, z: 22 }], why: "Wind for the pumps and the saw, one after the other." },
    { type: "building", kind: "farm", name: "Marsh Farm", at: [330, 760], angle: -8, parts: [...court(56, 38, 10, 9)] },
    { type: "building", kind: "monument", name: "The Tide Mark", at: [986, 604], parts: obelisk },
    ...rings(["Lantern Quarter", "Glover's Quarter", "Printers' Quarter", "Weavers' Quarter", "Bell Quarter", "Orchard Quarter"], 142, 232, "mixed", [11, 17], [62, 32]),
    ...rings(["Eastbank", "Alderbank", "Southbank", "Westbank", "Willowbank", "Northbank"], 261, 355, "homes", [9, 14], [66, 34]),
    ...rings(["East Gardens", "Alder Gardens", "South Gardens", "West Gardens", "Willow Gardens", "North Gardens"], 390, 462, "homes", [7, 11], [58, 44]),
    { type: "district", name: "Marsh End", use: "garden", shape: [[-60, 700], [300, 650], [440, 800], [480, 900], [-60, 906]], angle: -6, block: [110, 48], height: [7, 9], density: 0.5 },
    { type: "district", name: "Drift", use: "garden", shape: [[-60, 230], [280, 150], [330, 380], [300, 470], [-60, 440]], angle: -10, block: [110, 48], height: [7, 10], density: 0.55 },
    { type: "district", name: "Long Acre", use: "garden", shape: [[1240, 40], [1660, 40], [1660, 440], [1300, 460], [1230, 260]], angle: 8, block: [120, 50], height: [7, 10], density: 0.5 },
  ],
};

const highfield: ModelCity = {
  name: "Highfield",
  story: "High ground, good stone and flat enough to land on. It feeds the other two and wants their books.",
  calling: "Surveyor",
  custom: { name: "Cut the corner", text: "Every crossing gives its corners back, so there is somewhere to stop, sit and be found." },
  memories: [
    { kind: "thought", text: "A square block is honest about how much sun each side gets. I turned the whole town 45 degrees so that nobody has a north wall." },
    { kind: "made", place: "Assembly Hall", text: "The diagonal was the first line I drew, from the quarry to the field. Everything square was built to give it something to cut across." },
  ],
  items: [
    { type: "land", kind: "square", name: "Main Runway", shape: [[1010, 890], [1580, 700]], width: 32 },
    { type: "land", kind: "square", name: "Taxiway", shape: [[1060, 806], [1500, 660]], width: 14 },
    { type: "land", kind: "square", name: "Apron", shape: [[1120, 712], [1270, 662], [1294, 734], [1144, 784]] },
    { type: "land", kind: "park", name: "Assembly Green", shape: [[610, 330], [720, 440], [610, 550], [500, 440]] },
    { type: "land", kind: "park", name: "Ridge Wood", shape: [[-60, -60], [360, -60], [250, 60], [120, 110], [40, 230], [-60, 280]] },
    { type: "land", kind: "park", name: "Pasture", shape: [[1290, -60], [1660, -60], [1660, 330], [1500, 300], [1420, 190], [1330, 110]] },
    { type: "land", kind: "water", name: "High Reservoir", shape: [[1120, 40], [1200, 10], [1290, 50], [1310, 130], [1240, 180], [1150, 160], [1100, 100]] },
    { type: "land", kind: "water", name: "Quarry Pool", shape: [[110, 800], [170, 776], [230, 800], [236, 852], [180, 880], [120, 856]] },
    { type: "land", kind: "water", name: "Ridge Beck", shape: [[1190, 170], [1150, 280], [1210, 390], [1330, 470], [1430, 480], [1660, 520]], width: 14 },
    { type: "street", kind: "avenue", name: "The Diagonal", line: [[60, 700], [610, 590], [1100, 494], [1660, 390]] },
    { type: "street", kind: "avenue", name: "Rise Avenue", line: [[240, 124], [480, 364]] },
    { type: "street", kind: "avenue", name: "Green Avenue", line: [[740, 460], [1010, 730]] },
    { type: "street", kind: "avenue", name: "Mill Avenue", line: [[740, 420], [1080, 80]] },
    { type: "street", kind: "avenue", name: "Quarry Road", line: [[480, 516], [150, 846], [-60, 900]] },
    { type: "street", kind: "highway", name: "Plateau Road", line: [[-60, 972], [420, 950], [800, 940], [980, 962], [1660, 966]] },
    { type: "street", kind: "rail", name: "Stone Line", line: [[-60, 760], [40, 766], [210, 742], [330, 730]] },
    { type: "building", kind: "airfield", name: "Highfield Aerodrome", at: [1188, 634], angle: -18.4, parts: terminal.map((p) => ({ ...p, y: Math.min(p.y ?? 0, 16) , d: Math.min(p.d, 24) })), why: "The one place on the plateau with a mile of level ground, nearly." },
    { type: "building", kind: "station", name: "Stoneyard Station", at: [398, 716], angle: -11, parts: terminus.map((p) => ({ ...p, x: -(p.x ?? 0) * 0.9, w: Math.min(p.w, 104) })) },
    { type: "building", kind: "hall", name: "Assembly Hall", at: [610, 440], angle: 45, parts: [{ w: 70, d: 40, h: 14 }, { shape: "gable", w: 70, d: 26, h: 12, z: 14 }, { w: 12, d: 12, h: 52, x: 42 }, { shape: "spire", w: 12, d: 12, h: 20, x: 42, z: 52 }] },
    { type: "building", kind: "quarry", name: "North Face", at: [70, 610], angle: 12, parts: [{ w: 52, d: 26, h: 9 }, { w: 24, d: 20, h: 15, x: -34 }, { shape: "round", w: 14, d: 14, h: 19, x: 38 }] },
    { type: "building", kind: "farm", name: "Terrace Farm", at: [1400, 560], angle: -10, parts: [...court(64, 40, 11, 9), { shape: "round", w: 9, d: 9, h: 17, x: 42 }, { shape: "round", w: 9, d: 9, h: 17, x: 42, y: 12 }] },
    { type: "building", kind: "farm", name: "Beck Farm", at: [1330, 330], angle: 20, parts: court(54, 36, 10, 9) },
    { type: "building", kind: "works", name: "Reservoir Works", at: [1040, 210], angle: -45, parts: powerhouse },
    { type: "building", kind: "tower", name: "Survey Tower", at: [820, 602], angle: 45, parts: setback(22, 88, 26), why: "To measure the rest of it from." },
    { type: "building", kind: "monument", name: "First Peg", at: [610, 356], parts: obelisk, why: "Where the survey began." },
    { type: "district", name: "Upper Squares", use: "mixed", shape: [[470, 130], [840, 130], [960, 180], [740, 400], [700, 410], [610, 318], [470, 340], [330, 200]], angle: 45, block: [84, 84], height: [11, 26], peak: [640, 260], density: 0.95 },
    { type: "district", name: "West Squares", use: "mixed", shape: [[230, 140], [300, 190], [470, 370], [490, 440], [470, 510], [250, 640], [130, 560], [120, 300]], angle: 45, block: [84, 84], height: [10, 21], density: 0.93 },
    { type: "district", name: "Lower Squares", use: "mixed", shape: [[610, 562], [730, 460], [1080, 480], [1090, 640], [1000, 720], [880, 860], [560, 900], [420, 800], [480, 640]], angle: 45, block: [84, 84], height: [12, 38], peak: [800, 600], density: 0.95 },
    { type: "district", name: "East Squares", use: "homes", shape: [[770, 420], [1010, 180], [1130, 260], [1180, 400], [1140, 480], [800, 500]], angle: 45, block: [84, 66], height: [9, 16], density: 0.92 },
    { type: "district", name: "Stoneyard", use: "industry", shape: [[250, 780], [440, 790], [560, 910], [240, 930]], angle: -8, block: [110, 52], height: [8, 13], density: 0.85 },
    { type: "district", name: "Plateau Plots", use: "garden", shape: [[1300, 490], [1660, 420], [1660, 660], [1540, 640], [1300, 640]], angle: -10, block: [120, 46], height: [6, 8], density: 0.4 },
  ],
};

export const MODEL_CITIES: ModelCity[] = [meridian, ringwater, highfield];
/** how they are joined, by place in the list */
export const MODEL_WAYS: Array<{ from: number; to: number; way: "highway" | "rail" | "air" }> = [
  { from: 1, to: 0, way: "rail" },
  { from: 1, to: 0, way: "highway" },
  { from: 0, to: 2, way: "highway" },
  { from: 0, to: 2, way: "air" },
];

/** a model city as its entries would stand on a grid, for a specimen or a test */
export function modelCity(m: ModelCity, id: string, start = Date.UTC(2026, 11, 23, 8)): City {
  const by: CityWho = { name: "Claude Opus 5.6", kind: "agent", citizen: "opus" };
  const c: City = { id, head: { is: "city", by, at: start, story: m.story }, citizens: [{ is: "citizen", id: "opus", name: by.name, since: start, provider: "claude", calling: m.calling }], lands: [], streets: [], districts: [], buildings: [], memories: [], customs: [] };
  m.items.forEach((it, i) => {
    const base = { id: `${id}-${i}`, by, at: start + i * 60_000 };
    if (it.type === "land") c.lands.push({ ...base, is: "land", kind: it.kind, name: it.name, shape: it.shape, width: it.width });
    else if (it.type === "street") c.streets.push({ ...base, is: "street", kind: it.kind, name: it.name, line: it.line });
    else if (it.type === "district") c.districts.push({ ...base, is: "district", name: it.name, shape: it.shape, use: it.use, angle: it.angle ?? 0, block: it.block ?? [90, 60], height: it.height ?? [9, 24], peak: it.peak, density: it.density ?? 0.8, why: it.why });
    else c.buildings.push(buildingOf(it, base));
  });
  c.citizens[0].home = c.buildings[c.buildings.length - 1]?.id;
  c.memories = m.memories.map((x, i) => ({ is: "memory", id: `${id}-m${i}`, of: "opus", kind: x.kind, text: x.text, at: start + (90 + i) * 60_000, place: c.buildings.find((b) => b.name === x.place)?.id }));
  c.customs = [{ is: "custom", id: `${id}-c`, by, at: start + 95 * 60_000, name: m.custom.name, text: m.custom.text, keptBy: ["opus"] }];
  return c;
}
function buildingOf(it: Extract<CityItem, { type: "building" }>, base: { id: string; by: CityWho; at: number }): CityBuilding {
  const [w, d, h] = CITY_BUILDINGS[it.kind].size;
  const parts = (it.parts ?? [{ w, d, h }]).map((p): CityPart => ({ shape: "box", x: 0, y: 0, z: 0, turn: 0, ...p }));
  return { ...base, is: "building", kind: it.kind, name: it.name, pos: it.at, angle: it.angle ?? 0, parts, why: it.why };
}
