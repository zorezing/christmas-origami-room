// dog-profile.mjs — v11 sitting-dog profile union, iteration 2.
//
// ARCHITECTURE (pure hinge tree, exact unit-square tiling, same sheet)
// ----------------------------------------------------------------------
// Octagon core (root) + 4 corner-pocket chains. Each pocket is a chain
// strip -> cap -> tip:
//   strip  folds 178deg BEHIND the core (support layer; projection
//          inside the profile union, verified in tests).
//   cap    folds back 178deg, near-coplanar with the core, protruding
//          beyond the core chord as a shaped quad bump.
//   tip    corner triangle folds behind the cap by a per-pocket angle:
//          shallow angles (55-105deg) leave it as an angled feature
//          flap whose point protrudes beyond the cap in projection
//          (ear point, snout point, tail point); 140deg tucks the paw
//          tip mostly behind the leg cap.
// Adjacency body-strip-cap-tip (x4) is a pure tree, so every operated
// hinge is a bridge in the dual graph (no CLOSED_LOOP), closure holds
// exactly, and unfold is the exact reverse. Faces tile the unit square
// exactly with shared vertex ids and no T-junctions.
//
// Iteration-2 changes vs iteration 1 (cropped black blob):
//   * Core recessed / reshaped: short top segment = head top, long
//     back-slope chord, short right segment = nose/chest front, base
//     segment shorter than the paw-to-haunch span.
//   * Caps are strongly asymmetric shaped quads (not symmetric slices):
//     ear cap high on the back slope with a deep neck notch below it,
//     snout cap protruding right with chin notch below, narrow front
//     leg cap, haunch cap lower-left. Tips are angled feature flaps,
//     not all tucked flat behind.
//   * Silhouette proofs are FITTED in frame with margin (iteration 1
//     rendered in sheet coords and cropped the protrusions).
// Honest limit (see README): a single cap face in a corner pocket can
// be at most a quadrilateral in a tree tiling (the tip must cut off
// the corner), and a cap bump's protrusion/width ratio is <= ~0.5, so
// features are fat origami bumps + angled tip points, not thin
// drawn-dog limbs. Outline alone reads as a sitting animal with head
// block, snout point, neck/chin notches, front leg and haunch; ink
// (eye/nose/collar/ear shading) carries the final dog read in-room.
//
// Conventions match patterns.js buildProfileAsset output exactly:
// string face ids, vertices, faces[{id,role,verts}], edges, rootFace,
// operations[{id,label,start,end,axis,movingFace,angleDeg,easing}],
// support, home, outerColor, outerArt, content, plus
// profileFaces/supportFaces metadata. Sheet u right = head, v down,
// v=0 top, v=1 sitting base; faces CCW in (u,v); folding toward the
// inner (+Y sheet) side is behind the profile.
//
// INTEGRATION (coordinator): copy to js/dog-profile.mjs, then in
// patterns.js:
//   import { buildDogAsset } from './dog-profile.mjs?v=11';
//   export const assets = [buildDogAsset(),
//     ...SPECS.slice(1).map(buildProfileAsset)];  // SPECS[0] was dog
// No change to origami-assets.js / fold-engine.js. Cache-bust ?v=11.

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const round3 = (x) => Math.round(x * 1000) / 1000;

// Core octagon, perimeter order:
//   A rear, B head-top back, C head-top front, D nose, E chest,
//   F front-paw base, G haunch base, H rear base.
// Pockets are chords A-B (ear), C-D (snout), E-F (front leg),
// G-H (haunch). cap/tip fractions are distances from chord endpoints
// toward the square corner along each boundary edge; asymmetry orients
// each cap quad. tipDeg = tip fold behind cap (shallow = angled
// feature flap point, steep = tucked behind).
export const DOG_SPEC = {
  id: 'dog',
  label: 'Cream sitting dog',
  paperSizeM: 0.26,
  home: { position: [0.28, 0, -0.05], yawDeg: -18 },
  outerColor: '#f0dfc2',
  core: [
    [0, 0.62], [0.45, 0], [0.71, 0], [1, 0.26],
    [1, 0.40], [0.63, 1], [0.37, 1], [0, 0.79],
  ],
  pockets: [
    { name: 'ear', chord: [0, 1], corner: [0, 0],
      role: 'ear / back of head', cap: [0.42, 0.07], tip: [0.92, 0.44],
      tipDeg: 55 },
    { name: 'head', chord: [2, 3], corner: [1, 0],
      role: 'snout / forehead', cap: [0.22, 0.06], tip: [0.90, 0.60],
      tipDeg: 60 },
    { name: 'leg', chord: [4, 5], corner: [1, 1],
      role: 'front leg and paw', cap: [0.15, 0.25], tip: [0.80, 0.85],
      tipDeg: 140 },
    { name: 'haunch', chord: [6, 7], corner: [0, 1],
      role: 'haunch / tail base', cap: [0.09, 0.32], tip: [0.60, 0.94],
      tipDeg: 105 },
  ],
  stripDeg: 178,
  content: {
    title: 'i love you',
    paragraphs: [
      'i love you —\nfor every ordinary day that felt warmer because you were in it.',
      'for the laughs we did not plan, the quiet we did not need to fill, and the way home stopped being a place and started being a person.',
      'merry christmas. stay close, stay warm, and let me keep choosing you in every small way there is.',
    ],
    signature: '— your dog, faithfully',
  },
};

export function buildDogAsset(spec = DOG_SPEC) {
  const verts = [];
  const vid = (p) => {
    const i = verts.findIndex((q) =>
      Math.abs(q[0] - p[0]) < 1e-12 && Math.abs(q[1] - p[1]) < 1e-12);
    if (i >= 0) return i;
    verts.push([...p]);
    return verts.length - 1;
  };
  spec.core.forEach(vid);

  const faces = [{ id: 'body', role: 'body: sitting-dog core profile (root)',
    verts: spec.core.map(vid) }];
  const opDefs = [];
  const profileFaces = ['body'];
  const supportFaces = [];

  for (const pk of spec.pockets) {
    const P = spec.core[pk.chord[0]], Q = spec.core[pk.chord[1]];
    const C = pk.corner;
    const X = lerp(P, C, pk.cap[0]), Y = lerp(Q, C, pk.cap[1]);
    const U = lerp(P, C, pk.tip[0]), V = lerp(Q, C, pk.tip[1]);
    const stripId = `${pk.name}Strip`, tipId = `${pk.name}Tip`;
    faces.push({ id: stripId,
      role: `${stripId}: support strip, folds behind core (${pk.role})`,
      verts: [P, Q, Y, X].map(vid) });
    faces.push({ id: pk.name,
      role: `${pk.name}: ${pk.role} profile cap, Z-folded near-coplanar`,
      verts: [X, U, V, Y].map(vid) });
    faces.push({ id: tipId,
      role: `${tipId}: ${pk.role} angled feature flap / corner tip`,
      verts: [U, C, V].map(vid) });
    profileFaces.push(pk.name, tipId);
    supportFaces.push(stripId);
    opDefs.push([`fold-${stripId}`, `fold ${pk.role} support strip behind core`,
      stripId, P, Q, -spec.stripDeg, 0.45]);
    opDefs.push([`fold-${pk.name}`, `bring ${pk.role} cap near-coplanar with core`,
      pk.name, X, Y, spec.stripDeg, 0.45]);
    opDefs.push([`fold-${tipId}`, `angle ${pk.role} tip flap behind cap`,
      tipId, U, V, -pk.tipDeg, 0.35]);
  }

  const area2 = (vs) => vs.reduce((s, v, i) => {
    const a = verts[v], b = verts[vs[(i + 1) % vs.length]];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
  for (const f of faces) if (area2(f.verts) < 0) f.verts.reverse();

  const edgeMap = new Map();
  for (const f of faces) {
    f.verts.forEach((a, i) => {
      const b = f.verts[(i + 1) % f.verts.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeMap.has(key))
        edgeMap.set(key, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
      edgeMap.get(key).faces.push(f.id);
    });
  }
  const edges = [...edgeMap.values()].map((e, i) => ({
    id: i, a: e.a, b: e.b, faces: e.faces,
    kind: e.faces.length === 2 ? 'crease' : 'boundary',
  }));

  let t = 0;
  const operations = opDefs.map(([id, label, movingFace, A, B, angleDeg, dur]) => {
    const op = { id, label, start: round3(t), end: round3(t + dur),
      axis: [vid(A), vid(B)], movingFace, angleDeg, easing: 'smoothstep' };
    t += dur;
    return op;
  });

  const outerArt = {
    faceShades: {
      body: '#ecd9b4',
      earStrip: '#c99a5e', ear: '#d9b878', earTip: '#9a683c',
      headStrip: '#c99a5e', head: '#f5e6c8', headTip: '#e0c491',
      legStrip: '#e6cfa5', leg: '#f5e6c8', legTip: '#d9b878',
      haunchStrip: '#e6cfa5', haunch: '#e0c491', haunchTip: '#b98a52',
    },
    shapes: [
      // eye + nose on core head (sheet coords; ink to re-check vs outline)
      { type: 'ellipse', face: 'root', c: [0.80, 0.17], r: [0.024, 0.032], fill: '#2e2620' },
      { type: 'ellipse', face: 'root', c: [0.807, 0.158], r: [0.006, 0.008], fill: '#ffffff' },
      { type: 'ellipse', face: 'root', c: [0.955, 0.31], r: [0.034, 0.027], fill: '#2e2620' },
      { type: 'line', face: 'root', pts: [[0.93, 0.36], [0.88, 0.41], [0.83, 0.42]],
        stroke: '#6b4a2f', width: 0.007 },
      // collar across neck/chest
      { type: 'poly', face: 'root', fill: '#b23a2e',
        pts: [[0.66, 0.30], [0.92, 0.43], [0.90, 0.48], [0.64, 0.35]] },
      { type: 'ellipse', face: 'root', c: [0.78, 0.465], r: [0.021, 0.027],
        fill: '#e3b23c', stroke: '#9a7414', width: 0.004 },
      // haunch curve + front-leg separation + tail curve
      { type: 'line', face: 'root', pts: [[0.24, 0.62], [0.38, 0.66], [0.46, 0.82], [0.42, 0.97]],
        stroke: '#9a7a4a', width: 0.008 },
      { type: 'line', face: 'root', pts: [[0.72, 0.58], [0.70, 0.97]],
        stroke: '#9a7a4a', width: 0.008 },
      { type: 'line', face: 'root', pts: [[0.10, 0.66], [0.20, 0.58], [0.30, 0.58]],
        stroke: '#9a7a4a', width: 0.008 },
    ],
  };

  return {
    id: spec.id, label: spec.label, paperSizeM: spec.paperSizeM,
    durationSec: round3(t), vertices: verts, faces, edges,
    rootFace: 'body', operations,
    support: { foldedEuler: [-90, 0, 0], flatEuler: [0, 0, 0],
      eulerOrder: 'XYZ', eulerUnits: 'deg', liftM: spec.paperSizeM / 2 },
    home: spec.home, outerColor: spec.outerColor, innerColor: '#fff8ec',
    outerArt, content: { ...spec.content, outerArt },
    profileFaces, supportFaces,
    designNote: 'v11 iteration 2 profile union: recessed octagon core + ' +
      'asymmetric shaped caps (ear/snout/front-leg/haunch) near-coplanar ' +
      'with angled tip feature flaps; strips are support layers behind. ' +
      'Pure hinge-tree adjacency, exact tiling, same-sheet reverse unfold.',
  };
}

export const dogAsset = buildDogAsset();
export default dogAsset;
