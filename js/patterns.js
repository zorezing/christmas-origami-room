// patterns.js — original single-square crease patterns for the Christmas paper room.
//
// Design (documented simplification, blueprint §§6/15 profile-first figurine):
// each animal is ONE square sheet partitioned into polygon faces that tile
// [0,1]^2 exactly. The face adjacency graph is a tree. The root "body" panel
// is an octagonal sitting profile whose outline alternates sheet-boundary
// segments (rear, head top, chest, sitting base) with four diagonal chords.
// Each chord is a hinge to a corner pocket cut off the square:
//   top-left pocket  -> tail panel + tail-tip panel (raised behind the back)
//   top-right pocket -> ear/beak panel + tip panel (dog: floppy ear folded
//                       over the cheek; fox: pointed ear held up; duck:
//                       orange beak panel tipped toward the viewer)
//   bottom corners   -> front/hind paw panels folded forward to lie as feet
// No disconnected anatomical panels, no cuts, no morph/fade: the folded
// animal and the flat note sheet are the same faces under rigid hinge
// rotations. Silhouette readability comes from (a) the profile proportions,
// (b) pocket flaps protruding past / lying over the root outline at authored
// angles, (c) per-face outer shades and printed eye/nose/beak/leg ink in
// paper space (outerArt below, drawn by paper.js makeOuterTexture).
//
// Conventions (blueprint §§3-4):
//   sheet point  p(u,v) = (L*(u-0.5), 0, L*(0.5-v))   inner/message side = +Y
//   faces are CCW in (u,v); u increases toward the head, v increases downward
//   in the folded profile (v=0 head top, v=1 sitting base on the table).
//   operation angleDeg is a right-hand rotation about the directed axis
//   axis[0] -> axis[1] (rest sheet positions), applied to the moving subtree.
//   Positive ear/tail/paw angles fold the pocket toward the viewer (+Z after
//   support rotation); negative tail angles raise it behind the back (-Z).
//   support.foldedEuler is in DEGREES, order 'XYZ' (single X rotation here):
//   Rx(-90deg) stands the root profile plane vertical, outer colour facing +Z
//   (viewer), inner note side facing -Z; liftM then puts the sitting base
//   edge (v=1) exactly on local y=0. flatEuler [0,0,0] with lift 0 leaves
//   the sheet flat in the XZ plane, inner side up.
//   home.position is tabletop-local metres (y=0 = table surface), yawDeg is
//   rotation about +Y applied by the placement node, not part of folding.
//
// outerArt contract (consumed by paper.js outer texture + silhouette proof):
//   faceShades: { [faceId]: cssColor } — fill for that face's polygon.
//     Face role strings are "<faceId>: <description>" so the shade survives
//     the origami-assets adapter, which renumbers face ids but keeps roles.
//   shapes: printed ink in paper-space (u,v), each shape lying inside one
//     face so it folds rigidly with that face:
//     { type:'poly', pts:[[u,v]...], fill?, stroke?, width?, alpha? }
//     { type:'line', pts:[[u,v]...], stroke, width?, alpha? }
//     { type:'ellipse', c:[u,v], r:[ru,rv], fill?, stroke?, width?, alpha? }
//     width/radii are in sheet units (fraction of L).
//   outerArt is also attached to content.outerArt because the adapter
//   carries `content` through to the paper mesh unchanged.

function signedArea2(verts, vertices) {
  let s = 0;
  for (let i = 0; i < verts.length; i++) {
    const [x1, y1] = vertices[verts[i]];
    const [x2, y2] = vertices[verts[(i + 1) % verts.length]];
    s += x1 * y2 - x2 * y1;
  }
  return s;
}

function buildAsset(spec) {
  const names = Object.keys(spec.vertices);
  const idOf = Object.fromEntries(names.map((n, i) => [n, i]));
  const vertices = names.map((n) => [...spec.vertices[n]]);

  const faces = spec.faces.map(([id, role, vertNames]) => {
    let verts = vertNames.map((n) => idOf[n]);
    if (signedArea2(verts, vertices) < 0) verts = [...verts].reverse(); // CCW in (u,v)
    return { id, role, verts };
  });

  // Derived edges: every polygon side; kind 'crease' if shared by two faces,
  // 'boundary' if it lies on the square perimeter (exactly one face).
  const edgeMap = new Map();
  for (const face of faces) {
    for (let i = 0; i < face.verts.length; i++) {
      const a = face.verts[i];
      const b = face.verts[(i + 1) % face.verts.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeMap.has(key)) edgeMap.set(key, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
      edgeMap.get(key).faces.push(face.id);
    }
  }
  const edges = [...edgeMap.values()].map((e, i) => ({
    id: i,
    a: e.a,
    b: e.b,
    faces: e.faces,
    kind: e.faces.length === 2 ? 'crease' : 'boundary',
  }));

  // Ordered fold operations, flat -> animal, sequential non-overlapping
  // windows. Unfold is the exact reverse traversal of this timeline.
  let t = 0;
  const operations = spec.operations.map(([id, label, movingFace, axisNames, angleDeg, dur]) => {
    const op = {
      id,
      label,
      start: round3(t),
      end: round3(t + dur),
      axis: axisNames.map((n) => idOf[n]),
      movingFace,
      angleDeg,
      easing: 'smoothstep',
    };
    t += dur;
    return op;
  });

  return {
    id: spec.id,
    label: spec.label,
    paperSizeM: spec.paperSizeM,
    durationSec: round3(t),
    vertices,
    faces,
    edges,
    rootFace: 'body',
    operations,
    support: {
      foldedEuler: [-90, 0, 0],
      flatEuler: [0, 0, 0],
      eulerOrder: 'XYZ',
      eulerUnits: 'deg',
      liftM: round6((spec.baseV - 0.5) * spec.paperSizeM),
    },
    home: spec.home,
    outerColor: spec.outerColor,
    innerColor: '#fff8ec',
    outerArt: spec.outerArt,
    landmarks: Object.fromEntries(
      Object.entries(spec.landmarks).map(([k, n]) => [k, idOf[n]]),
    ),
    content: { ...spec.content, outerArt: spec.outerArt },
    designNote: spec.designNote,
  };
}

const round3 = (x) => Math.round(x * 1000) / 1000;
const round6 = (x) => Math.round(x * 1e6) / 1e6;

// Shared topology (7 faces). Root profile vertices in outline order:
//   Hb base/hind-paw chord foot (bottom edge)  Hl hind-paw chord top (left)
//   A  back/haunch top (left edge)             P  back top (top edge)
//   Q  head top (top edge)                     C  snout/beak point (right)
//   F  chest/front-paw chord top (right)       Fb front-paw chord foot (bottom)
// Corner pockets: tail A-TL-P, ear/beak Q-TR-C (each split by a tip cut),
// hind paw Hl-BL-Hb, front paw F-BR-Fb.
function animalSpec(cfg) {
  const headId = cfg.headPanel; // 'ear' | 'beak'
  const tipId = cfg.headPanel + 'Tip';
  return {
    ...cfg,
    baseV: 1, // sitting base is the sheet bottom edge
    vertices: {
      Hb: [cfg.hbU, 1],
      Hl: [0, cfg.hlV],
      A: [0, cfg.aV],
      P: [cfg.pU, 0],
      Q: [cfg.qU, 0],
      C: [1, cfg.cV],
      F: [1, cfg.fV],
      Fb: [cfg.fbU, 1],
      TL: [0, 0],
      TR: [1, 0],
      BR: [1, 1],
      BL: [0, 1],
      headT1: [cfg.headCut[0], 0],
      headT2: [1, cfg.headCut[1]],
      tailT1: [0, cfg.tailCut[0]],
      tailT2: [cfg.tailCut[1], 0],
    },
    faces: [
      ['body', `body: ${cfg.roles.body}`, ['Hb', 'Hl', 'A', 'P', 'F', 'Fb']],
      ['head', `head: ${cfg.roles.headPanel}`, ['P', 'Q', 'C', 'F']],
      [headId, `${headId}: ${cfg.roles.head}`, ['Q', 'headT1', 'headT2', 'C']],
      [tipId, `${tipId}: ${cfg.roles.headTip}`, ['headT1', 'TR', 'headT2']],
      ['tail', `tail: ${cfg.roles.tail}`, ['A', 'tailT1', 'tailT2', 'P']],
      ['tailTip', `tailTip: ${cfg.roles.tailTip}`, ['tailT1', 'TL', 'tailT2']],
      ['frontPaw', 'frontPaw: front foot panel, folds forward toward the viewer', ['F', 'BR', 'Fb']],
      ['hindPaw', 'hindPaw: hind foot panel, folds forward toward the viewer', ['Hl', 'BL', 'Hb']],
    ],
    operations: [
      ['fold-tail-tip', cfg.opLabels.tailTip, 'tailTip', ['tailT1', 'tailT2'], cfg.angles.tailTip, 0.55],
      ['fold-tail', cfg.opLabels.tail, 'tail', ['A', 'P'], cfg.angles.tail, 0.95],
      ['fold-head-panel', 'tilt the head panel toward the viewer', 'head', ['P', 'F'], cfg.angles.headPanel, 0.8],
      ['fold-ear-panel', cfg.opLabels.head, headId, ['Q', 'C'], cfg.angles.head, 0.8],
      ['fold-head-tip', cfg.opLabels.headTip, tipId, ['headT1', 'headT2'], cfg.angles.headTip, 0.55],
      ['fold-hind-paw', 'fold hind foot forward toward the viewer', 'hindPaw', ['Hb', 'Hl'], cfg.angles.hindPaw, 0.6],
      ['fold-front-paw', 'fold front foot forward toward the viewer', 'frontPaw', ['F', 'Fb'], cfg.angles.frontPaw, 0.6],
    ],
    landmarks: {
      headTop: 'Q',
      snout: 'C',
      backTop: 'P',
      headPanelCorner: 'TR',
      tailCorner: 'TL',
      frontBase: 'Fb',
      rearBase: 'Hb',
    },
  };
}

export const dog = buildAsset(animalSpec({
  id: 'dog',
  label: 'Cream sitting dog',
  paperSizeM: 0.26,
  hbU: 0.30, hlV: 0.62, aV: 0.50, pU: 0.48, qU: 0.66, cV: 0.26, fV: 0.46, fbU: 0.72,
  headPanel: 'ear',
  headCut: [0.88, 0.10],
  tailCut: [0.20, 0.22],
  // Ear panel rises behind the head slope (outer/brown side still facing
  // the viewer; folding past 90deg toward the viewer would show the note
  // side), tip flops forward. Paws fold 58deg so toe ink stays visible.
  angles: { headPanel: 14, head: -64, headTip: 80, tail: -62, tailTip: -28, frontPaw: 74, hindPaw: 74 },
  roles: {
    body: 'sitting body profile (root)',
    headPanel: 'head panel tilted toward viewer on the neck diagonal',
    head: 'floppy ear panel raised behind the head slope',
    headTip: 'ear tip, hanging down',
    tail: 'tail panel raised behind the back',
    tailTip: 'pale tail tip',
  },
  opLabels: {
    head: 'raise ear panel behind the head slope',
    headTip: 'flop the ear tip forward',
    tail: 'raise tail panel behind the back',
    tailTip: 'curl the pale tail tip',
  },
  home: { position: [0.28, 0, -0.05], yawDeg: -18 },
  outerColor: '#f0dfc2',
  outerArt: {
    faceShades: {
      body: '#ecd9b4', head: '#f5e6c8', ear: '#9a683c', earTip: '#7d5128',
      tail: '#e2c491', tailTip: '#fff3da',
      frontPaw: '#e6cfa5', hindPaw: '#e6cfa5',
    },
    shapes: [
      // pale chest/belly and muzzle regions on the root profile
      { type: 'poly', pts: [[0.60, 0.98], [0.71, 0.98], [0.94, 0.50], [0.93, 0.46], [0.82, 0.52], [0.68, 0.78]], fill: '#f7ecd2' },
      { type: 'poly', pts: [[0.87, 0.26], [0.99, 0.26], [0.99, 0.40], [0.93, 0.35]], fill: '#f7ecd2' },
      // red collar + tag below the head
      { type: 'poly', pts: [[0.78, 0.34], [0.92, 0.43], [0.90, 0.47], [0.76, 0.38]], fill: '#b23a2e' },
      { type: 'ellipse', c: [0.86, 0.46], r: [0.022, 0.028], fill: '#e3b23c', stroke: '#9a7414', width: 0.004 },
      // haunch mass + front leg regions, then their outline curves
      { type: 'poly', pts: [[0.14, 0.58], [0.30, 0.48], [0.44, 0.56], [0.48, 0.76], [0.42, 0.94], [0.30, 0.98], [0.20, 0.80]], fill: '#e0c491', alpha: 0.65 },
      { type: 'poly', pts: [[0.74, 0.54], [0.83, 0.56], [0.80, 0.82], [0.73, 0.88]], fill: '#e8d3a8', alpha: 0.9 },
      // eye (left of where the ear flap lands), nose, mouth
      { type: 'ellipse', c: [0.76, 0.14], r: [0.027, 0.036], fill: '#2e2620' },
      { type: 'ellipse', c: [0.767, 0.128], r: [0.006, 0.008], fill: '#ffffff' },
      { type: 'ellipse', c: [0.958, 0.30], r: [0.040, 0.033], fill: '#2e2620' },
      { type: 'ellipse', c: [0.952, 0.288], r: [0.010, 0.008], fill: '#6b5a4a' },
      { type: 'line', pts: [[0.95, 0.36], [0.90, 0.41], [0.84, 0.42]], stroke: '#6b4a2f', width: 0.007 },
      // tail shading curve on the tail panel
      { type: 'poly', pts: [[0.02, 0.44], [0.06, 0.28], [0.14, 0.14], [0.24, 0.05], [0.30, 0.08], [0.20, 0.20], [0.12, 0.34], [0.08, 0.46]], fill: '#9a683c' },
      // toe lines on the paw panels
      { type: 'line', pts: [[0.03, 0.92], [0.12, 0.89]], stroke: '#9a7a4a', width: 0.007 },
      { type: 'line', pts: [[0.03, 0.97], [0.14, 0.95]], stroke: '#9a7a4a', width: 0.007 },
      { type: 'line', pts: [[0.97, 0.90], [0.89, 0.88]], stroke: '#9a7a4a', width: 0.007 },
      { type: 'line', pts: [[0.98, 0.97], [0.90, 0.96]], stroke: '#9a7a4a', width: 0.007 },
    ],
  },
  content: {
    title: 'i love you',
    paragraphs: [
      'i love you —\nfor every ordinary day that felt warmer because you were in it.',
      'for the laughs we did not plan, the quiet we did not need to fill, and the way home stopped being a place and started being a person.',
      'merry christmas. stay close, stay warm, and let me keep choosing you in every small way there is.',
    ],
    signature: '— your dog, faithfully',
  },
  designNote: 'Hero. Sitting octagon profile; dark ear flap raised behind the head slope with flopped tip, pale-tipped tail raised behind the back slope, paw panels folded forward as feet, printed eye/nose/collar/leg ink.',
}));

export const fox = buildAsset(animalSpec({
  id: 'fox',
  label: 'Orange fox',
  paperSizeM: 0.25,
  hbU: 0.28, hlV: 0.60, aV: 0.46, pU: 0.44, qU: 0.68, cV: 0.36, fV: 0.56, fbU: 0.74,
  headPanel: 'ear',
  headCut: [0.86, 0.12],
  tailCut: [0.22, 0.26],
  // Ear held up at a shallow fold so it points past the muzzle slope;
  // big tail panel raised behind the back, pale tip curling.
  angles: { headPanel: 12, head: -46, headTip: 36, tail: -52, tailTip: -24, frontPaw: 74, hindPaw: 74 },
  roles: {
    body: 'sitting body profile (root)',
    headPanel: 'long-muzzle head panel tilted toward viewer',
    head: 'pointed ear panel, held upright',
    headTip: 'dark ear tip, flicked toward viewer',
    tail: 'bushy tail panel raised behind the back',
    tailTip: 'white bushy tail tip',
  },
  opLabels: {
    head: 'fold ear panel forward, keep it pointed',
    headTip: 'flick the dark ear tip up',
    tail: 'raise bushy tail behind the back',
    tailTip: 'curl the white tail tip',
  },
  home: { position: [-0.25, 0, -0.06], yawDeg: -12 },
  outerColor: '#cf652f',
  outerArt: {
    faceShades: {
      body: '#c45a28', head: '#d96f36', ear: '#a84a20', earTip: '#5b3220',
      tail: '#c45a28', tailTip: '#fff1dc',
      frontPaw: '#8a3f1c', hindPaw: '#8a3f1c',
    },
    shapes: [
      // white muzzle + chest
      { type: 'poly', pts: [[0.82, 0.34], [0.99, 0.37], [0.99, 0.50], [0.90, 0.42]], fill: '#fff1dc' },
      { type: 'poly', pts: [[0.78, 0.97], [0.92, 0.62], [0.95, 0.52], [0.84, 0.60], [0.72, 0.82]], fill: '#fff1dc' },
      // pale inner ear on the ear panel
      { type: 'poly', pts: [[0.78, 0.05], [0.88, 0.04], [0.84, 0.16]], fill: '#f2c49b' },
      // haunch mass region, dark front-leg sock, haunch curve
      { type: 'poly', pts: [[0.13, 0.56], [0.29, 0.46], [0.43, 0.54], [0.47, 0.74], [0.41, 0.93], [0.29, 0.97], [0.19, 0.78]], fill: '#b3501f', alpha: 0.85 },
      { type: 'poly', pts: [[0.82, 0.62], [0.90, 0.62], [0.85, 0.78], [0.80, 0.86]], fill: '#7a3a1a' },
      // eye, nose, mouth
      { type: 'ellipse', c: [0.76, 0.18], r: [0.025, 0.034], fill: '#2a1a12' },
      { type: 'ellipse', c: [0.767, 0.168], r: [0.005, 0.007], fill: '#ffffff' },
      { type: 'ellipse', c: [0.960, 0.42], r: [0.036, 0.029], fill: '#2a1a12' },
      { type: 'line', pts: [[0.95, 0.455], [0.90, 0.49], [0.85, 0.50]], stroke: '#5b3220', width: 0.006 },
      // tail shading curve
      { type: 'poly', pts: [[0.02, 0.40], [0.05, 0.24], [0.13, 0.11], [0.24, 0.04], [0.32, 0.07], [0.22, 0.18], [0.13, 0.32], [0.08, 0.42]], fill: '#8f421e' },
      // toe lines
      { type: 'line', pts: [[0.03, 0.92], [0.11, 0.89]], stroke: '#4a2410', width: 0.007 },
      { type: 'line', pts: [[0.97, 0.90], [0.90, 0.88]], stroke: '#4a2410', width: 0.007 },
    ],
  },
  content: {
    title: 'the fox keeps watch',
    paragraphs: [
      'someone clever is looking out for you tonight —\nthrough the cold, past the dark, all the way home.',
      'may your christmas be bright-eyed and warm-hearted, with good company, full plates, and at least one small adventure worth retelling.',
      'and if the year ahead tries to outsmart you, remember: you have a fox in your corner.',
    ],
    signature: '— the fox',
  },
  designNote: 'Long muzzle slope to a dark nose, pointed dark-tipped ear held up past the slope, big white-tipped bushy tail behind the back, white muzzle/chest and dark leg ink.',
}));

const duckGeometry = animalSpec({
  id: 'duck-yellow',
  label: 'Yellow duck',
  paperSizeM: 0.16,
  hbU: 0.34, hlV: 0.58, aV: 0.42, pU: 0.38, qU: 0.58, cV: 0.30, fV: 0.44, fbU: 0.68,
  headPanel: 'beak',
  headCut: [0.80, 0.14],
  tailCut: [0.18, 0.18],
  // Orange beak panel tipped toward the viewer past the head slope;
  // tail panel tipped up behind the back.
  angles: { headPanel: 16, head: 10, headTip: 35, tail: -42, tailTip: -20, frontPaw: 74, hindPaw: 74 },
  roles: {
    body: 'round sitting body profile (root)',
    headPanel: 'head panel tilted toward viewer on the neck diagonal',
    head: 'orange beak panel tipped toward viewer',
    headTip: 'beak tip, dipped down',
    tail: 'tail panel tipped up behind the back',
    tailTip: 'pale tail tip',
  },
  opLabels: {
    head: 'tip the beak panel toward the viewer',
    headTip: 'dip the beak tip down',
    tail: 'tip tail panel up behind the back',
    tailTip: 'curl the tail tip',
  },
  home: { position: [-0.10, 0, 0.20], yawDeg: 10 },
  outerColor: '#f2c94c',
  outerArt: {
    faceShades: {
      body: '#eec33f', head: '#f6d35e', beak: '#e8862a', beakTip: '#d96f1e',
      tail: '#eec33f', tailTip: '#f7d774',
      frontPaw: '#e8862a', hindPaw: '#e8862a',
    },
    shapes: [
      // wing region + feather arcs on the round body
      { type: 'poly', pts: [[0.26, 0.54], [0.44, 0.46], [0.58, 0.58], [0.54, 0.78], [0.36, 0.86], [0.22, 0.70]], fill: '#c99327', alpha: 0.45 },
      // lower beak printed on the root, meeting the orange beak panel
      { type: 'poly', pts: [[0.80, 0.30], [0.99, 0.31], [0.97, 0.43], [0.84, 0.40]], fill: '#e8862a' },
      { type: 'line', pts: [[0.84, 0.37], [0.96, 0.36]], stroke: '#a85a14', width: 0.006 },
      { type: 'ellipse', c: [0.89, 0.34], r: [0.009, 0.009], fill: '#a85a14' },
      // eye + cheek
      { type: 'ellipse', c: [0.70, 0.15], r: [0.034, 0.045], fill: '#2e2620' },
      { type: 'ellipse', c: [0.708, 0.137], r: [0.007, 0.009], fill: '#ffffff' },
      { type: 'ellipse', c: [0.76, 0.22], r: [0.036, 0.026], fill: '#e88a5a', alpha: 0.35 },
      // tail feather lines
      { type: 'poly', pts: [[0.02, 0.38], [0.06, 0.24], [0.14, 0.12], [0.23, 0.05], [0.28, 0.09], [0.18, 0.20], [0.10, 0.32], [0.07, 0.40]], fill: '#c99327' },
      // webbed toe lines on the foot panels
      { type: 'line', pts: [[0.02, 0.92], [0.09, 0.90]], stroke: '#a85a14', width: 0.007 },
      { type: 'line', pts: [[0.02, 0.97], [0.10, 0.96]], stroke: '#a85a14', width: 0.007 },
      { type: 'line', pts: [[0.98, 0.91], [0.91, 0.89]], stroke: '#a85a14', width: 0.007 },
      { type: 'line', pts: [[0.98, 0.96], [0.90, 0.95]], stroke: '#a85a14', width: 0.007 },
    ],
  },
  content: {
    title: 'small joys',
    paragraphs: [
      'a little duck with a big wish:\nmay your christmas be full of small joys that add up to a very good day.',
      'warm drinks, soft lights, someone saving you the last bite of something delicious.',
      'quack. that is duck for merry christmas.',
    ],
    signature: '— the yellow duck',
  },
  designNote: 'Round low body, orange beak panel tipped toward viewer over a printed lower beak, upturned pale-tipped tail, wing ink, orange webbed feet folded forward.',
});

export const duckYellow = buildAsset(duckGeometry);

// White duck reuses the validated duck geometry exactly, but is a fully
// independent asset object (own vertices/faces/operations/content/state),
// with its own outer art (white body, orange beak/feet, grey wing).
export const duckWhite = buildAsset({
  ...duckGeometry,
  id: 'duck-white',
  label: 'White duck',
  home: { position: [0.16, 0, 0.22], yawDeg: -28 },
  outerColor: '#f7f2e7',
  outerArt: {
    faceShades: {
      body: '#f1e9d8', head: '#faf5ea', beak: '#e8862a', beakTip: '#d96f1e',
      tail: '#f1e9d8', tailTip: '#ffffff',
      frontPaw: '#e8862a', hindPaw: '#e8862a',
    },
    shapes: [
      { type: 'poly', pts: [[0.26, 0.54], [0.44, 0.46], [0.58, 0.58], [0.54, 0.78], [0.36, 0.86], [0.22, 0.70]], fill: '#d8c9a4', alpha: 0.6 },
      { type: 'poly', pts: [[0.80, 0.30], [0.99, 0.31], [0.97, 0.43], [0.84, 0.40]], fill: '#e8862a' },
      { type: 'line', pts: [[0.84, 0.37], [0.96, 0.36]], stroke: '#a85a14', width: 0.006 },
      { type: 'ellipse', c: [0.89, 0.34], r: [0.009, 0.009], fill: '#a85a14' },
      { type: 'ellipse', c: [0.70, 0.15], r: [0.034, 0.045], fill: '#2e2620' },
      { type: 'ellipse', c: [0.708, 0.137], r: [0.007, 0.009], fill: '#ffffff' },
      { type: 'ellipse', c: [0.76, 0.22], r: [0.036, 0.026], fill: '#e89a8a', alpha: 0.3 },
      { type: 'poly', pts: [[0.02, 0.38], [0.06, 0.24], [0.14, 0.12], [0.23, 0.05], [0.28, 0.09], [0.18, 0.20], [0.10, 0.32], [0.07, 0.40]], fill: '#cbbd9c' },
      { type: 'line', pts: [[0.02, 0.92], [0.09, 0.90]], stroke: '#a85a14', width: 0.007 },
      { type: 'line', pts: [[0.02, 0.97], [0.10, 0.96]], stroke: '#a85a14', width: 0.007 },
      { type: 'line', pts: [[0.98, 0.91], [0.91, 0.89]], stroke: '#a85a14', width: 0.007 },
      { type: 'line', pts: [[0.98, 0.96], [0.90, 0.95]], stroke: '#a85a14', width: 0.007 },
    ],
  },
  content: {
    title: 'quiet snow',
    paragraphs: [
      'for the quiet kind of christmas —\nsnow at the window, a blanket that is exactly warm enough, and nowhere you have to be.',
      'may the new year arrive gently, and may you be rested enough to enjoy it.',
      'with love, and a small contented quack.',
    ],
    signature: '— the white duck',
  },
});

export const assets = [dog, fox, duckYellow, duckWhite];
export default assets;
