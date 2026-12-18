// patterns.js — original single-square crease patterns for the Christmas paper room.
//
// Design (documented simplification, see PATTERNS.md): each animal is ONE square
// sheet partitioned into polygon faces that tile [0,1]^2 exactly. The face
// adjacency graph is a tree: a root "body" panel (the sitting profile wedge),
// three peripheral panels hinged on root edges (ear/beak, tail, base strip),
// and small corner-cut panels hinged on those (ear/beak tip, tail tip, feet).
// No disconnected anatomical panels, no cuts, no morph/fade: the folded animal
// and the flat note sheet are the same faces under rigid hinge rotations.
//
// Conventions (blueprint §§3-4):
//   sheet point  p(u,v) = (L*(u-0.5), 0, L*(0.5-v))   inner/message side = +Y
//   faces are CCW in (u,v); u increases toward the head, v increases downward
//   in the folded profile.
//   operation angleDeg is a right-hand rotation about the directed axis
//   axis[0] -> axis[1] (rest sheet positions), applied to the moving subtree.
//   Face transform = composition along the hinge tree from root to face of
//   H_edge(angle) with the innermost (own) hinge applied first:
//     T_face(q) = H_parentEdge( ... H_ownEdge(q) ... ),  T_root = identity.
//   support.foldedEuler is in DEGREES, order 'XYZ' (single X rotation here):
//   Rx(-90deg) stands the root profile plane vertical, outer colour facing +Z
//   (viewer), inner note side facing -Z; liftM then puts the base edge and
//   the folded base-foot panel exactly on local y=0. flatEuler [0,0,0] with
//   lift 0 leaves the sheet flat in the XZ plane, inner side up.
//   home.position is tabletop-local metres (y=0 = table surface), yawDeg is
//   rotation about +Y applied by the placement node, not part of folding.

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
    landmarks: Object.fromEntries(
      Object.entries(spec.landmarks).map(([k, n]) => [k, idOf[n]]),
    ),
    content: spec.content,
    designNote: spec.designNote,
  };
}

const round3 = (x) => Math.round(x * 1000) / 1000;
const round6 = (x) => Math.round(x * 1e6) / 1e6;

// Shared topology (8 faces). Vertex names:
//   A back/haunch top (left edge)   B head top (top edge)
//   C snout/beak point (right edge) D front base corner   E rear base corner
//   TL/TR/BL/BR sheet corners; *T1/*T2 corner-cut points for tip panels;
//   ff*/hf* corner-cut points for front/hind foot panels on the base strip.
function animalSpec(cfg) {
  const earId = cfg.headPanel; // 'ear' | 'beak'
  const tipId = cfg.headPanel + 'Tip';
  return {
    ...cfg,
    vertices: {
      A: [0, cfg.aV],
      B: [cfg.bU, 0],
      C: [1, cfg.cV],
      D: [1, cfg.baseV],
      E: [0, cfg.baseV],
      TL: [0, 0],
      TR: [1, 0],
      BR: [1, 1],
      BL: [0, 1],
      earT1: [cfg.headCut[0], 0],
      earT2: [1, cfg.headCut[1]],
      tailT1: [0, cfg.tailCut[0]],
      tailT2: [cfg.tailCut[1], 0],
      ff1: [cfg.frontFootCut[0], 1],
      ff2: [1, cfg.frontFootCut[1]],
      hf1: [cfg.hindFootCut[0], 1],
      hf2: [0, cfg.hindFootCut[1]],
    },
    faces: [
      ['body', cfg.roles.body, ['A', 'B', 'C', 'D', 'E']],
      [earId, cfg.roles.head, ['B', 'earT1', 'earT2', 'C']],
      [tipId, cfg.roles.headTip, ['earT1', 'TR', 'earT2']],
      ['tail', cfg.roles.tail, ['A', 'tailT1', 'tailT2', 'B']],
      ['tailTip', cfg.roles.tailTip, ['tailT1', 'TL', 'tailT2']],
      ['base', 'base strip, folds to horizontal foot', ['E', 'D', 'ff2', 'ff1', 'hf1', 'hf2']],
      ['frontFoot', 'front foot/toes panel', ['ff1', 'BR', 'ff2']],
      ['hindFoot', 'hind foot panel', ['hf2', 'BL', 'hf1']],
    ],
    operations: [
      ['fold-tail-tip', cfg.opLabels.tailTip, 'tailTip', ['tailT1', 'tailT2'], cfg.angles.tailTip, 0.55],
      ['fold-head-tip', cfg.opLabels.headTip, tipId, ['earT1', 'earT2'], cfg.angles.headTip, 0.55],
      ['fold-hind-foot', 'curl hind foot up', 'hindFoot', ['hf1', 'hf2'], cfg.angles.hindFoot, 0.5],
      ['fold-front-foot', 'curl front foot up', 'frontFoot', ['ff1', 'ff2'], cfg.angles.frontFoot, 0.5],
      ['fold-tail', cfg.opLabels.tail, 'tail', ['A', 'B'], cfg.angles.tail, 0.95],
      ['fold-head-panel', cfg.opLabels.head, earId, ['B', 'C'], cfg.angles.head, 0.95],
      ['fold-base', 'fold base strip under to a flat foot', 'base', ['E', 'D'], -90, 0.95],
    ],
    landmarks: {
      headTop: 'B',
      snout: 'C',
      backTop: 'A',
      headPanelCorner: 'TR',
      tailCorner: 'TL',
      frontBase: 'D',
      rearBase: 'E',
    },
  };
}

export const dog = buildAsset(animalSpec({
  id: 'dog',
  label: 'Cream sitting dog',
  paperSizeM: 0.34,
  aV: 0.48, bU: 0.68, cV: 0.30, baseV: 0.72,
  headPanel: 'ear',
  headCut: [0.85, 0.14],
  tailCut: [0.20, 0.30],
  frontFootCut: [0.70, 0.83],
  hindFootCut: [0.20, 0.89],
  angles: { head: 62, headTip: 65, tail: -82, tailTip: 55, frontFoot: -72, hindFoot: 62 },
  roles: {
    body: 'sitting body + head wedge (root)',
    head: 'floppy ear panel over cheek',
    headTip: 'ear tip, flops down',
    tail: 'tail panel raised behind back',
    tailTip: 'tail tip',
  },
  opLabels: {
    head: 'fold ear panel forward over cheek',
    headTip: 'flop ear tip down',
    tail: 'raise tail panel behind back',
    tailTip: 'curl tail tip',
  },
  home: { position: [0.28, 0, -0.05], yawDeg: -18 },
  outerColor: '#f0dfc2',
  content: {
    title: 'i love you',
    paragraphs: [
      'i love you —\nfor every ordinary day that felt warmer because you were in it.',
      'for the laughs we did not plan, the quiet we did not need to fill, and the way home stopped being a place and started being a person.',
      'merry christmas. stay close, stay warm, and let me keep choosing you in every small way there is.',
    ],
    signature: '— your dog, faithfully',
  },
  designNote: 'Hero. Sitting profile wedge; ear panel flops toward viewer, tail raised behind the back slope, base strip becomes the sitting foot.',
}));

export const fox = buildAsset(animalSpec({
  id: 'fox',
  label: 'Orange fox',
  paperSizeM: 0.32,
  aV: 0.52, bU: 0.60, cV: 0.40, baseV: 0.74,
  headPanel: 'ear',
  headCut: [0.83, 0.18],
  tailCut: [0.22, 0.36],
  frontFootCut: [0.72, 0.85],
  hindFootCut: [0.20, 0.90],
  angles: { head: 34, headTip: -22, tail: -66, tailTip: 42, frontFoot: -66, hindFoot: 58 },
  roles: {
    body: 'sitting body + long-muzzle head wedge (root)',
    head: 'pointed ear panel, held upright',
    headTip: 'ear tip, flicked up',
    tail: 'bushy tail panel raised behind back',
    tailTip: 'bushy tail tip',
  },
  opLabels: {
    head: 'fold ear panel forward, keep it pointed',
    headTip: 'flick ear tip up',
    tail: 'raise bushy tail behind back',
    tailTip: 'curl tail tip',
  },
  home: { position: [-0.25, 0, -0.06], yawDeg: -12 },
  outerColor: '#cf652f',
  content: {
    title: 'the fox keeps watch',
    paragraphs: [
      'someone clever is looking out for you tonight —\nthrough the cold, past the dark, all the way home.',
      'may your christmas be bright-eyed and warm-hearted, with good company, full plates, and at least one small adventure worth retelling.',
      'and if the year ahead tries to outsmart you, remember: you have a fox in your corner.',
    ],
    signature: '— the fox',
  },
  designNote: 'Longer muzzle slope and lower back than the dog; ear panel stays upright/pointed, tail panel larger and bushier behind the back.',
}));

const duckGeometry = animalSpec({
  id: 'duck-yellow',
  label: 'Yellow duck',
  paperSizeM: 0.20,
  aV: 0.50, bU: 0.66, cV: 0.32, baseV: 0.70,
  headPanel: 'beak',
  headCut: [0.86, 0.15],
  tailCut: [0.24, 0.34],
  frontFootCut: [0.68, 0.84],
  hindFootCut: [0.22, 0.89],
  angles: { head: 52, headTip: 42, tail: -58, tailTip: 38, frontFoot: -58, hindFoot: 52 },
  roles: {
    body: 'sitting body + head wedge (root)',
    head: 'beak/forehead panel folded toward viewer',
    headTip: 'beak tip, dipped down',
    tail: 'tail panel tipped up behind back',
    tailTip: 'tail tip',
  },
  opLabels: {
    head: 'fold beak panel forward',
    headTip: 'dip beak tip down',
    tail: 'tip tail panel up behind back',
    tailTip: 'curl tail tip',
  },
  home: { position: [-0.10, 0, 0.20], yawDeg: 10 },
  outerColor: '#f2c94c',
  content: {
    title: 'small joys',
    paragraphs: [
      'a little duck with a big wish:\nmay your christmas be full of small joys that add up to a very good day.',
      'warm drinks, soft lights, someone saving you the last bite of something delicious.',
      'quack. that is duck for merry christmas.',
    ],
    signature: '— the yellow duck',
  },
  designNote: 'Low sitting body, beak panel dipped toward viewer, tail tipped up behind the back slope, feet curled at the base corners.',
});

export const duckYellow = buildAsset(duckGeometry);

// White duck reuses the validated duck geometry exactly, but is a fully
// independent asset object (own vertices/faces/operations/content/state).
export const duckWhite = buildAsset({
  ...duckGeometry,
  id: 'duck-white',
  label: 'White duck',
  home: { position: [0.16, 0, 0.22], yawDeg: -28 },
  outerColor: '#f7f2e7',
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
