/**
 * A real STEP file (AP214, a B-rep solid) for the browser checks, made here so no part of anyone's is needed: a
 * profile in the X–Z plane, counter-clockwise, extruded along Y into a closed shell of planar faces. OpenCascade reads
 * it as a CAD package wrote it.
 */
type V = [number, number, number];

export function stepPrism(name: string, profile: Array<[number, number]>, depth: number): string {
  const lines: string[] = [];
  let n = 0;
  const add = (s: string) => {
    lines.push(`#${++n}=${s};`);
    return `#${n}`;
  };
  const f = (v: number) => (Number.isInteger(v) ? `${v}.` : String(v));
  const pt = (p: V) => add(`CARTESIAN_POINT('',(${p.map(f).join(",")}))`);
  const dir = (d: V) => add(`DIRECTION('',(${d.map(f).join(",")}))`);
  const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const unit = (v: V): V => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  const ctx = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ctx})`);
  const pctx = add(`PRODUCT_CONTEXT('',${ctx},'mechanical')`);
  const product = add(`PRODUCT('${name}','${name}','',(${pctx}))`);
  const form = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const dctx = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${ctx},'design')`);
  const def = add(`PRODUCT_DEFINITION('design','',${form},${dctx})`);
  const shape = add(`PRODUCT_DEFINITION_SHAPE('','',${def})`);
  const mm = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const rad = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const sr = add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const tol = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${mm},'distance_accuracy_value','')`);
  const gctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${tol}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`);

  // the corners: the profile at y = 0 and at y = depth
  const k = profile.length;
  const corners: V[] = [...profile.map(([x, z]): V => [x, 0, z]), ...profile.map(([x, z]): V => [x, depth, z])];
  const verts = corners.map((c) => add(`VERTEX_POINT('',${pt(c)})`));
  const edges = new Map<string, { id: string; a: number; b: number }>();
  const edge = (a: number, b: number) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    let e = edges.get(key);
    if (!e) {
      const d = sub(corners[b], corners[a]);
      const line = add(`LINE('',${pt(corners[a])},${add(`VECTOR('',${dir(unit(d))},${f(Math.hypot(...d))})`)})`);
      e = { id: add(`EDGE_CURVE('',${verts[a]},${verts[b]},${line},.T.)`), a, b };
      edges.set(key, e);
    }
    return add(`ORIENTED_EDGE('',*,*,${e.id},${e.a === a ? ".T." : ".F."})`);
  };
  /** a face through corners in order, counter-clockwise seen from outside */
  const face = (ring: number[]) => {
    const p = ring.map((i) => corners[i]);
    // Newell's normal
    const nrm: V = [0, 0, 0];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      nrm[0] += (a[1] - b[1]) * (a[2] + b[2]);
      nrm[1] += (a[2] - b[2]) * (a[0] + b[0]);
      nrm[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    const plane = add(`PLANE('',${add(`AXIS2_PLACEMENT_3D('',${pt(p[0])},${dir(unit(nrm))},${dir(unit(sub(p[1], p[0])))})`)})`);
    const loop = add(`EDGE_LOOP('',(${ring.map((a, i) => edge(a, ring[(i + 1) % ring.length])).join(",")}))`);
    return add(`ADVANCED_FACE('',(${add(`FACE_OUTER_BOUND('',${loop},.T.)`)}),${plane},.T.)`);
  };
  const idx = [...Array(k).keys()];
  // the profile is counter-clockwise in X–Z seen from −Y: that face looks along −Y
  const faces = [face(idx), face(idx.map((i) => k + i).reverse()), ...idx.map((i) => face([(i + 1) % k, i, k + i, k + ((i + 1) % k)]))];
  const solid = add(`MANIFOLD_SOLID_BREP('${name}',${add(`CLOSED_SHELL('',(${faces.join(",")}))`)})`);
  const origin = add(`AXIS2_PLACEMENT_3D('',${pt([0, 0, 0])},${dir([0, 0, 1])},${dir([1, 0, 0])})`);
  const rep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${solid},${origin}),${gctx})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(${shape},${rep})`);
  return [
    "ISO-10303-21;",
    "HEADER;",
    `FILE_DESCRIPTION(('${name}'),'2;1');`,
    `FILE_NAME('${name}.step','2026-12-11T00:00:00',(''),(''),'','','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    "ENDSEC;",
    "DATA;",
    ...lines,
    "ENDSEC;",
    "END-ISO-10303-21;",
    "",
  ].join("\n");
}

/** a bracket: a base, a riser and a lip, 80 × 30 × 50 mm */
export const bracketStep = () =>
  stepPrism(
    "bracket",
    [
      [0, 0],
      [80, 0],
      [80, 10],
      [30, 10],
      [30, 42],
      [44, 42],
      [44, 50],
      [18, 50],
      [18, 10],
      [0, 10],
    ],
    30,
  );
