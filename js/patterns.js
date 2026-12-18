// patterns.js — profile-first single-square crease patterns (v11).
// v11: dog and fox come from js/dog-profile.mjs / js/fox-profile.mjs
// (corner-pocket chain profile unions, iteration 2); their v10 SPECS
// below are retained unused. Ducks still build from SPECS[2..3].
import { buildDogAsset } from './dog-profile.mjs?v=12';
import { fox as foxAsset } from './fox-profile.mjs?v=12';
//
// Design (blueprint profile-first figurine, documented simplification):
// each animal is ONE square sheet tiled exactly. The root face is an
// inscribed profile polygon: every root vertex lies on the square boundary
// in circular order (u right = head, v down, v=0 top, v=1 sitting base),
// tracing ears/snout-or-beak/tail/leg/haunch outline points. Each chord
// between consecutive root vertices cuts off one corner pocket face
// (chord + square-boundary chain). Pockets fold BEHIND the profile
// (toward the inner/+Y sheet side; support Rx(-90) maps that to -Z, away
// from the viewer) so they vanish from the silhouette, except feature
// flaps (ear/tail/beak-area) folded shallow or tip sub-flaps brought back
// out, whose pointed tips protrude beyond the root outline. Adjacency is
// a star tree around the root (tips as leaves): no cuts, no morph/fade —
// folded animal and flat note sheet are the same faces under exact rigid
// hinge rotations, sequential ops, unfold = exact reverse.
// Silhouette proofs (black folded projection, no ink) were rendered and
// iterated per animal before integration; see ARCHITECTURE.md.
//
// Conventions: sheet p(u,v) = (L(u-0.5), 0, L(0.5-v)), inner side +Y.
// Faces CCW in (u,v). Operation angleDeg is right-hand rotation about
// axis a->b (rest sheet positions) applied to the moving subtree.
// support Rx(-90) stands the profile vertical, outer colour facing +Z;
// liftM = L/2 puts the sitting base (v=1) on local y=0.

function boundaryChain(a, b) {
  // Square corners strictly between boundary points a and b, walking
  // top -> right -> bottom -> left (increasing perimeter parameter).
  const sOf = ([u, v]) => (v === 0 ? u : u === 1 ? 1 + v : v === 1 ? 2 + (1 - u) : 3 + (1 - v));
  const sa = sOf(a);
  let sb = sOf(b);
  if (sb <= sa) sb += 4;
  const out = [];
  [[1, 0], [1, 1], [0, 1], [0, 0]].forEach((c, i) => {
    let ss = i + 1;
    while (ss <= sa) ss += 4;
    if (sa < ss && ss < sb) out.push(c);
  });
  return out;
}
const dedupe = (poly) => poly.filter((p, i) =>
  i === 0 || p[0] !== poly[i - 1][0] || p[1] !== poly[i - 1][1]);
const round3 = (x) => Math.round(x * 1000) / 1000;

function buildProfileAsset(spec) {
  const root = spec.rootVertices;
  const verts = [];
  const vid = (p) => {
    const i = verts.findIndex((q) => Math.abs(q[0] - p[0]) < 1e-12 && Math.abs(q[1] - p[1]) < 1e-12);
    if (i >= 0) return i;
    verts.push([...p]);
    return verts.length - 1;
  };
  root.forEach(vid);
  const faces = [{ id: 'body', role: `body: ${spec.label} profile (root)`, verts: root.map(vid) }];
  const opDefs = [];
  for (const pk of spec.pockets) {
    const A = root[pk.chord[0]], B = root[pk.chord[1]];
    if (pk.tipCut) {
      const [c1, c2] = pk.tipCut.pts;
      const main = dedupe([A, ...boundaryChain(A, c1), c1, c2, ...boundaryChain(c2, B), B]);
      const tip = dedupe([c1, ...boundaryChain(c1, c2), c2]);
      faces.push({ id: pk.id, role: `${pk.id}: ${pk.role}`, verts: main.map(vid) });
      faces.push({ id: pk.tipCut.id, role: `${pk.tipCut.id}: ${pk.tipCut.role}`, verts: tip.map(vid) });
      const pocketOp = [`fold-${pk.id}`, pk.role, pk.id, A, B, pk.angleDeg, 0.8];
      const tipOp = [`fold-${pk.tipCut.id}`, pk.tipCut.role, pk.tipCut.id, c1, c2, pk.tipCut.angleDeg, 0.55];
      if (pk.tipCut.order === 'tipFirst') opDefs.push(tipOp, pocketOp);
      else opDefs.push(pocketOp, tipOp);
    } else {
      const poly = dedupe([A, ...boundaryChain(A, B), B]);
      faces.push({ id: pk.id, role: `${pk.id}: ${pk.role}`, verts: poly.map(vid) });
      opDefs.push([`fold-${pk.id}`, pk.role, pk.id, A, B, pk.angleDeg, 0.8]);
    }
  }
  const area2 = (vs) => vs.reduce((s, v, i) => {
    const a = verts[v], b = verts[vs[(i + 1) % vs.length]];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
  for (const f of faces) if (area2(f.verts) < 0) f.verts.reverse(); // CCW in (u,v)

  const edgeMap = new Map();
  for (const f of faces) {
    f.verts.forEach((a, i) => {
      const b = f.verts[(i + 1) % f.verts.length];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeMap.has(key)) edgeMap.set(key, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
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

  return {
    id: spec.id, label: spec.label, paperSizeM: spec.paperSizeM,
    durationSec: round3(t), vertices: verts, faces, edges,
    rootFace: 'body', operations,
    support: { foldedEuler: [-90, 0, 0], flatEuler: [0, 0, 0],
      eulerOrder: 'XYZ', eulerUnits: 'deg', liftM: spec.paperSizeM / 2 },
    home: spec.home, outerColor: spec.outerColor, innerColor: '#fff8ec',
    outerArt: spec.outerArt,
    content: { ...spec.content, outerArt: spec.outerArt },
    designNote: 'v10 profile-first inscribed root + corner pockets behind; feature flaps protrude in outline.',
  };
}

const SPECS = [
 {
  "id": "dog",
  "rootVertices": [
   [
    0.0,
    0.44
   ],
   [
    0.5,
    0.0
   ],
   [
    0.66,
    0.0
   ],
   [
    0.72,
    0
   ],
   [
    1,
    0.28
   ],
   [
    1,
    0.4
   ],
   [
    0.7,
    1
   ],
   [
    0.62,
    1.0
   ],
   [
    0.44,
    1.0
   ],
   [
    0.27,
    1.0
   ],
   [
    0.0,
    0.84
   ],
   [
    0.0,
    0.64
   ]
  ],
  "pockets": [
   {
    "id": "back",
    "chord": [
     0,
     1
    ],
    "angleDeg": -38,
    "role": "tail/back flap: shallow fold behind root plane; projected outline rises above the back-slope chord as the raised tail ridge, darkest at the tail end",
    "tipCut": {
     "id": "backTip",
     "pts": [
      [
       0.0,
       0.15
      ],
      [
       0.16,
       0.0
      ]
     ],
     "angleDeg": -68,
     "order": "pocketFirst",
     "role": "tail tip corner bent further behind so the square corner does not fill the silhouette; op runs after the pocket op, signed about pts[0]->pts[1] in the pocket's current pose"
    }
   },
   {
    "id": "ear",
    "chord": [
     3,
     4
    ],
    "angleDeg": -26,
    "role": "ear flap: shallow fold behind root plane; projected outline protrudes above the forehead chord as the pointed ear, with a dip between foreheadTop corner and ear peak giving two ear points on the top outline",
    "tipCut": {
     "id": "earTip",
     "pts": [
      [
       0.9,
       0.0
      ],
      [
       1.0,
       0.11
      ]
     ],
     "angleDeg": -62,
     "order": "pocketFirst",
     "role": "dark ear tip corner bent further behind so the ear reads pointed, not square; op runs after the pocket op, signed about pts[0]->pts[1] in the pocket's current pose"
    }
   },
   {
    "id": "chest",
    "chord": [
     5,
     6
    ],
    "angleDeg": -118,
    "role": "hidden chest pocket: folds behind root (depth z<0 after support), projection inside root outline; the chin->frontPawFront chord is the throat/chest/front-leg front edge, so the snout protrudes past it",
    "tipCut": {
     "id": "chestTip",
     "pts": [
      [
       1.0,
       0.86
      ],
      [
       0.86,
       1.0
      ]
     ],
     "angleDeg": -238.1,
     "order": "tipFirst",
     "role": "front foot toe tip: flips first (patterns.js tip-first order), then the chest pocket fold carries it behind; final toe point protrudes 0.031 sheet units right of the chest/front-leg chord near the base (angle chosen numerically to maximise that protrusion). Signed about pts[0]->pts[1] in rest sheet coords; op runs before the pocket op"
    }
   },
   {
    "id": "haunch",
    "chord": [
     9,
     10
    ],
    "angleDeg": 52,
    "role": "hind foot panel: folds forward toward viewer; projected corner bumps out at the lower-left base as the hind foot, outline-safe (stays above base plane)"
   }
  ],
  "outerArt": {
   "faceShades": {
    "back": "#c99a5e",
    "backTip": "#9a683c",
    "chest": "#e6cfa5",
    "chestTip": "#d9b878",
    "ear": "#9a683c",
    "earTip": "#7d5128",
    "haunch": "#e6cfa5",
    "body": "#ecd9b4"
   },
   "shapes": [
    {
     "type": "poly",
     "pts": [
      [
       0.5,
       0.02
      ],
      [
       0.72,
       0.02
      ],
      [
       0.98,
       0.27
      ],
      [
       0.98,
       0.4
      ],
      [
       0.82,
       0.5
      ],
      [
       0.62,
       0.42
      ],
      [
       0.52,
       0.22
      ]
     ],
     "fill": "#f5e6c8"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.6,
       0.03
      ],
      [
       0.72,
       0.03
      ],
      [
       0.8,
       0.16
      ],
      [
       0.74,
       0.3
      ],
      [
       0.64,
       0.24
      ],
      [
       0.6,
       0.12
      ]
     ],
     "fill": "#9a683c"
    },
    {
     "face": "root",
     "fill": "#f7ecd2",
     "pts": [
      [
       0.6,
       0.98
      ],
      [
       0.7,
       0.98
      ],
      [
       0.9,
       0.5
      ],
      [
       0.89,
       0.44
      ],
      [
       0.79,
       0.5
      ],
      [
       0.66,
       0.76
      ]
     ],
     "type": "poly"
    },
    {
     "face": "root",
     "fill": "#f7ecd2",
     "pts": [
      [
       0.89,
       0.21
      ],
      [
       0.99,
       0.22
      ],
      [
       0.99,
       0.32
      ],
      [
       0.93,
       0.3
      ]
     ],
     "type": "poly"
    },
    {
     "face": "root",
     "fill": "#e0c491",
     "pts": [
      [
       0.16,
       0.58
      ],
      [
       0.32,
       0.5
      ],
      [
       0.45,
       0.58
      ],
      [
       0.49,
       0.78
      ],
      [
       0.43,
       0.95
      ],
      [
       0.3,
       0.98
      ],
      [
       0.21,
       0.8
      ]
     ],
     "type": "poly"
    },
    {
     "face": "root",
     "fill": "#9a683c",
     "pts": [
      [
       0.005,
       0.46
      ],
      [
       0.07,
       0.52
      ],
      [
       0.08,
       0.68
      ],
      [
       0.005,
       0.68
      ]
     ],
     "type": "poly"
    },
    {
     "face": "root",
     "fill": "#b23a2e",
     "pts": [
      [
       0.69,
       0.28
      ],
      [
       0.92,
       0.39
      ],
      [
       0.9,
       0.44
      ],
      [
       0.67,
       0.34
      ]
     ],
     "type": "poly"
    },
    {
     "c": [
      0.845,
      0.43
     ],
     "face": "root",
     "fill": "#e3b23c",
     "r": [
      0.021,
      0.027
     ],
     "stroke": "#9a7414",
     "type": "ellipse",
     "width": 0.004
    },
    {
     "c": [
      0.85,
      0.14
     ],
     "face": "root",
     "fill": "#2e2620",
     "r": [
      0.024,
      0.032
     ],
     "type": "ellipse"
    },
    {
     "c": [
      0.857,
      0.128
     ],
     "face": "root",
     "fill": "#ffffff",
     "r": [
      0.006,
      0.008
     ],
     "type": "ellipse"
    },
    {
     "c": [
      0.955,
      0.25
     ],
     "face": "root",
     "fill": "#2e2620",
     "r": [
      0.036,
      0.028
     ],
     "type": "ellipse"
    },
    {
     "c": [
      0.949,
      0.24
     ],
     "face": "root",
     "fill": "#6b5a4a",
     "r": [
      0.009,
      0.007
     ],
     "type": "ellipse"
    },
    {
     "face": "root",
     "pts": [
      [
       0.94,
       0.31
      ],
      [
       0.89,
       0.37
      ],
      [
       0.84,
       0.38
      ]
     ],
     "stroke": "#6b4a2f",
     "type": "line",
     "width": 0.007
    },
    {
     "face": "root",
     "pts": [
      [
       0.64,
       0.54
      ],
      [
       0.62,
       0.98
      ]
     ],
     "stroke": "#9a7a4a",
     "type": "line",
     "width": 0.008
    },
    {
     "face": "root",
     "pts": [
      [
       0.2,
       0.6
      ],
      [
       0.36,
       0.64
      ],
      [
       0.44,
       0.8
      ],
      [
       0.4,
       0.96
      ]
     ],
     "stroke": "#9a7a4a",
     "type": "line",
     "width": 0.008
    },
    {
     "face": "chestTip",
     "pts": [
      [
       0.97,
       0.93
      ],
      [
       0.93,
       0.97
      ]
     ],
     "stroke": "#9a7a4a",
     "type": "line",
     "width": 0.007
    },
    {
     "face": "haunch",
     "pts": [
      [
       0.03,
       0.92
      ],
      [
       0.11,
       0.9
      ]
     ],
     "stroke": "#9a7a4a",
     "type": "line",
     "width": 0.007
    },
    {
     "face": "haunch",
     "pts": [
      [
       0.03,
       0.97
      ],
      [
       0.13,
       0.96
      ]
     ],
     "stroke": "#9a7a4a",
     "type": "line",
     "width": 0.007
    },
    {
     "type": "line",
     "pts": [
      [
       0.52,
       0.22
      ],
      [
       0.62,
       0.42
      ],
      [
       0.82,
       0.5
      ]
     ],
     "stroke": "#b08d57",
     "width": 0.01
    },
    {
     "type": "line",
     "pts": [
      [
       0.66,
       0.55
      ],
      [
       0.66,
       0.97
      ]
     ],
     "stroke": "#9a7a4a",
     "width": 0.01
    }
   ]
  },
  "outerColor": "#f0dfc2",
  "paperSizeM": 0.26,
  "label": "Cream sitting dog",
  "home": {
   "position": [
    0.28,
    0,
    -0.05
   ],
   "yawDeg": -18
  },
  "content": {
   "title": "i love you",
   "paragraphs": [
    "i love you \u2014\nfor every ordinary day that felt warmer because you were in it.",
    "for the laughs we did not plan, the quiet we did not need to fill, and the way home stopped being a place and started being a person.",
    "merry christmas. stay close, stay warm, and let me keep choosing you in every small way there is."
   ],
   "signature": "\u2014 your dog, faithfully"
  }
 },
 {
  "id": "fox",
  "rootVertices": [
   [
    0,
    0.4
   ],
   [
    0.5,
    0
   ],
   [
    0.62,
    0
   ],
   [
    1,
    0.5
   ],
   [
    0.72,
    1
   ],
   [
    0.6,
    1
   ],
   [
    0.5,
    1
   ],
   [
    0.36,
    1
   ],
   [
    0.28,
    1
   ],
   [
    0,
    0.84
   ],
   [
    0,
    0.64
   ],
   [
    0,
    0.52
   ]
  ],
  "pockets": [
   {
    "id": "tailFlap",
    "chord": [
     0,
     1
    ],
    "angleDeg": -90,
    "role": "back-slope pocket folded behind profile; white tail tip sub-flap brought back out",
    "tipCut": {
     "id": "tailTip",
     "pts": [
      [
       0,
       0.2
      ],
      [
       0.3,
       0
      ]
     ],
     "angleDeg": 60,
     "order": "pocketFirst",
     "role": "white tail tip protruding above back slope at top-left"
    }
   },
   {
    "id": "earFlap",
    "chord": [
     2,
     3
    ],
    "angleDeg": -90,
    "role": "pointed ear flap, tip protrudes above forehead chord",
    "tipCut": {
     "id": "earTip",
     "pts": [
      [
       0.88,
       0
      ],
      [
       1,
       0.2
      ]
     ],
     "angleDeg": 60,
     "order": "pocketFirst",
     "role": "dark ear tip"
    }
   },
   {
    "id": "frontPocket",
    "chord": [
     3,
     4
    ],
    "angleDeg": -125,
    "role": "chest/front-leg corner pocket folded behind profile"
   },
   {
    "id": "haunchPocket",
    "chord": [
     8,
     9
    ],
    "angleDeg": -120,
    "role": "haunch corner pocket folded behind profile"
   }
  ],
  "outerArt": {
   "faceShades": {
    "body": "#c95e2a",
    "tailFlap": "#a84a20",
    "tailTip": "#fff1dc",
    "earFlap": "#b3501f",
    "earTip": "#4a2a18",
    "frontPocket": "#8a3f1c",
    "haunchPocket": "#8a3f1c"
   },
   "shapes": [
    {
     "type": "poly",
     "pts": [
      [
       0.01,
       0.56
      ],
      [
       0.14,
       0.47
      ],
      [
       0.26,
       0.6
      ],
      [
       0.27,
       0.86
      ],
      [
       0.16,
       0.95
      ],
      [
       0.01,
       0.77
      ]
     ],
     "fill": "#a84a20",
     "alpha": 0.95
    },
    {
     "type": "poly",
     "pts": [
      [
       0.28,
       0.62
      ],
      [
       0.42,
       0.56
      ],
      [
       0.5,
       0.7
      ],
      [
       0.47,
       0.9
      ],
      [
       0.36,
       0.97
      ],
      [
       0.28,
       0.84
      ]
     ],
     "fill": "#b3501f",
     "alpha": 0.6
    },
    {
     "type": "poly",
     "pts": [
      [
       0.5,
       0.01
      ],
      [
       0.56,
       0.01
      ],
      [
       0.53,
       0.14
      ]
     ],
     "fill": "#5b3220"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.58,
       0.01
      ],
      [
       0.64,
       0.01
      ],
      [
       0.61,
       0.13
      ]
     ],
     "fill": "#7a3a1a"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.82,
       0.44
      ],
      [
       0.99,
       0.5
      ],
      [
       0.92,
       0.6
      ],
      [
       0.83,
       0.54
      ]
     ],
     "fill": "#fff1dc"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.66,
       0.98
      ],
      [
       0.8,
       0.68
      ],
      [
       0.88,
       0.54
      ],
      [
       0.77,
       0.62
      ],
      [
       0.6,
       0.84
      ]
     ],
     "fill": "#fff1dc"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.6,
       0.72
      ],
      [
       0.68,
       0.72
      ],
      [
       0.66,
       0.98
      ],
      [
       0.58,
       0.98
      ]
     ],
     "fill": "#5b3220"
    },
    {
     "type": "ellipse",
     "c": [
      0.72,
      0.22
     ],
     "r": [
      0.023,
      0.032
     ],
     "fill": "#2a1a12"
    },
    {
     "type": "ellipse",
     "c": [
      0.727,
      0.208
     ],
     "r": [
      0.005,
      0.007
     ],
     "fill": "#ffffff"
    },
    {
     "type": "ellipse",
     "c": [
      0.968,
      0.505
     ],
     "r": [
      0.032,
      0.026
     ],
     "fill": "#2a1a12"
    },
    {
     "type": "line",
     "pts": [
      [
       0.94,
       0.54
      ],
      [
       0.89,
       0.58
      ],
      [
       0.84,
       0.58
      ]
     ],
     "stroke": "#5b3220",
     "width": 0.006
    },
    {
     "type": "line",
     "pts": [
      [
       0.62,
       0.97
      ],
      [
       0.7,
       0.97
      ]
     ],
     "stroke": "#2a1a12",
     "width": 0.006
    }
   ]
  },
  "outerColor": "#cf652f",
  "paperSizeM": 0.25,
  "label": "Orange fox",
  "home": {
   "position": [
    -0.25,
    0,
    -0.06
   ],
   "yawDeg": -12
  },
  "content": {
   "title": "the fox keeps watch",
   "paragraphs": [
    "someone clever is looking out for you tonight \u2014\nthrough the cold, past the dark, all the way home.",
    "may your christmas be bright-eyed and warm-hearted, with good company, full plates, and at least one small adventure worth retelling.",
    "and if the year ahead tries to outsmart you, remember: you have a fox in your corner."
   ],
   "signature": "\u2014 the fox"
  }
 },
 {
  "id": "duck-yellow",
  "rootVertices": [
   [
    0,
    0.42
   ],
   [
    0.58,
    0
   ],
   [
    0.66,
    0
   ],
   [
    0.74,
    0
   ],
   [
    1,
    0.25
   ],
   [
    1,
    0.345
   ],
   [
    1,
    0.44
   ],
   [
    0.9,
    1
   ],
   [
    0.7,
    1
   ],
   [
    0.48,
    1
   ],
   [
    0.3,
    1
   ],
   [
    0.14,
    1
   ],
   [
    0,
    0.64
   ]
  ],
  "pockets": [
   {
    "id": "backPocket",
    "chord": [
     0,
     1
    ],
    "angleDeg": -95,
    "role": "back corner pocket folded behind profile; carries tail-tip sub-flap",
    "tipCut": {
     "id": "tailTip",
     "pts": [
      [
       0,
       0.32
      ],
      [
       0.14,
       0
      ]
     ],
     "angleDeg": 90,
     "order": "tipFirst",
     "role": "pale upturned tail-tip feather protruding above back slope"
    }
   },
   {
    "id": "forehead",
    "chord": [
     3,
     4
    ],
    "angleDeg": -40,
    "role": "beak-area/forehead feature flap, shallow behind, rounds head outline above beak"
   },
   {
    "id": "breastPocket",
    "chord": [
     6,
     7
    ],
    "angleDeg": -120,
    "role": "breast corner pocket folded behind profile (feet are orange ink at base; pocket too large for outline-safe foot flap)"
   },
   {
    "id": "rearPocket",
    "chord": [
     11,
     12
    ],
    "angleDeg": -120,
    "role": "rear corner pocket folded behind profile"
   }
  ],
  "outerArt": {
   "faceShades": {
    "body": "#f2c94c",
    "backPocket": "#e0b53a",
    "tailTip": "#f7d774",
    "forehead": "#e8b93e",
    "breastPocket": "#e0b53a",
    "rearPocket": "#e0b53a"
   },
   "shapes": [
    {
     "type": "poly",
     "pts": [
      [
       0.32,
       0.98
      ],
      [
       0.64,
       0.98
      ],
      [
       0.78,
       0.72
      ],
      [
       0.68,
       0.86
      ],
      [
       0.5,
       0.93
      ],
      [
       0.38,
       0.9
      ]
     ],
     "fill": "#f7d774",
     "alpha": 0.55
    },
    {
     "type": "poly",
     "pts": [
      [
       0.15,
       0.64
      ],
      [
       0.24,
       0.54
      ],
      [
       0.38,
       0.49
      ],
      [
       0.52,
       0.54
      ],
      [
       0.6,
       0.64
      ],
      [
       0.54,
       0.78
      ],
      [
       0.4,
       0.86
      ],
      [
       0.24,
       0.82
      ],
      [
       0.16,
       0.74
      ]
     ],
     "fill": "#d9a92e",
     "alpha": 0.85
    },
    {
     "type": "line",
     "pts": [
      [
       0.24,
       0.66
      ],
      [
       0.38,
       0.6
      ],
      [
       0.52,
       0.66
      ]
     ],
     "stroke": "#b8860b",
     "width": 0.006,
     "alpha": 0.8
    },
    {
     "type": "line",
     "pts": [
      [
       0.26,
       0.74
      ],
      [
       0.38,
       0.7
      ],
      [
       0.48,
       0.74
      ]
     ],
     "stroke": "#b8860b",
     "width": 0.006,
     "alpha": 0.8
    },
    {
     "type": "line",
     "pts": [
      [
       0.57,
       0.05
      ],
      [
       0.55,
       0.16
      ],
      [
       0.55,
       0.28
      ],
      [
       0.59,
       0.4
      ],
      [
       0.67,
       0.48
      ],
      [
       0.78,
       0.51
      ]
     ],
     "stroke": "#c99327",
     "width": 0.007,
     "alpha": 0.9
    },
    {
     "type": "poly",
     "pts": [
      [
       0.82,
       0.19
      ],
      [
       1,
       0.25
      ],
      [
       1,
       0.44
      ],
      [
       0.84,
       0.5
      ],
      [
       0.79,
       0.345
      ]
     ],
     "fill": "#e8862a"
    },
    {
     "type": "line",
     "pts": [
      [
       0.82,
       0.345
      ],
      [
       0.995,
       0.345
      ]
     ],
     "stroke": "#a85a14",
     "width": 0.006
    },
    {
     "type": "ellipse",
     "c": [
      0.9,
      0.315
     ],
     "r": [
      0.009,
      0.009
     ],
     "fill": "#a85a14"
    },
    {
     "type": "ellipse",
     "c": [
      0.68,
      0.15
     ],
     "r": [
      0.032,
      0.043
     ],
     "fill": "#2e2620"
    },
    {
     "type": "ellipse",
     "c": [
      0.688,
      0.137
     ],
     "r": [
      0.007,
      0.009
     ],
     "fill": "#ffffff"
    },
    {
     "type": "ellipse",
     "c": [
      0.74,
      0.23
     ],
     "r": [
      0.034,
      0.024
     ],
     "fill": "#e88a5a",
     "alpha": 0.35
    },
    {
     "type": "poly",
     "pts": [
      [
       0.58,
       1
      ],
      [
       0.7,
       1
      ],
      [
       0.68,
       0.945
      ],
      [
       0.6,
       0.945
      ]
     ],
     "fill": "#e8862a"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.74,
       1
      ],
      [
       0.86,
       1
      ],
      [
       0.84,
       0.945
      ],
      [
       0.76,
       0.945
      ]
     ],
     "fill": "#e8862a"
    },
    {
     "type": "line",
     "pts": [
      [
       0.012,
       0.28
      ],
      [
       0.022,
       0.1
      ],
      [
       0.06,
       0.02
      ]
     ],
     "stroke": "#c99327",
     "width": 0.006
    }
   ]
  },
  "outerColor": "#f2c94c",
  "paperSizeM": 0.18,
  "label": "Yellow duck",
  "home": {
   "position": [
    -0.1,
    0,
    0.2
   ],
   "yawDeg": 10
  },
  "content": {
   "title": "small joys",
   "paragraphs": [
    "a little duck with a big wish:\nmay your christmas be full of small joys that add up to a very good day.",
    "warm drinks, soft lights, someone saving you the last bite of something delicious.",
    "quack. that is duck for merry christmas."
   ],
   "signature": "\u2014 the yellow duck"
  }
 },
 {
  "id": "duck-white",
  "rootVertices": [
   [
    0,
    0.42
   ],
   [
    0.58,
    0
   ],
   [
    0.66,
    0
   ],
   [
    0.74,
    0
   ],
   [
    1,
    0.25
   ],
   [
    1,
    0.345
   ],
   [
    1,
    0.44
   ],
   [
    0.9,
    1
   ],
   [
    0.7,
    1
   ],
   [
    0.48,
    1
   ],
   [
    0.3,
    1
   ],
   [
    0.14,
    1
   ],
   [
    0,
    0.64
   ]
  ],
  "pockets": [
   {
    "id": "backPocket",
    "chord": [
     0,
     1
    ],
    "angleDeg": -95,
    "role": "back corner pocket folded behind profile; carries tail-tip sub-flap",
    "tipCut": {
     "id": "tailTip",
     "pts": [
      [
       0,
       0.32
      ],
      [
       0.14,
       0
      ]
     ],
     "angleDeg": 90,
     "order": "tipFirst",
     "role": "pale upturned tail-tip feather protruding above back slope"
    }
   },
   {
    "id": "forehead",
    "chord": [
     3,
     4
    ],
    "angleDeg": -40,
    "role": "beak-area/forehead feature flap, shallow behind, rounds head outline above beak"
   },
   {
    "id": "breastPocket",
    "chord": [
     6,
     7
    ],
    "angleDeg": -120,
    "role": "breast corner pocket folded behind profile (feet are orange ink at base; pocket too large for outline-safe foot flap)"
   },
   {
    "id": "rearPocket",
    "chord": [
     11,
     12
    ],
    "angleDeg": -120,
    "role": "rear corner pocket folded behind profile"
   }
  ],
  "outerArt": {
   "faceShades": {
    "body": "#f7f2e7",
    "backPocket": "#e9dfc9",
    "tailTip": "#ffffff",
    "forehead": "#efe6d2",
    "breastPocket": "#e9dfc9",
    "rearPocket": "#e9dfc9"
   },
   "shapes": [
    {
     "type": "poly",
     "pts": [
      [
       0.32,
       0.98
      ],
      [
       0.64,
       0.98
      ],
      [
       0.78,
       0.72
      ],
      [
       0.68,
       0.86
      ],
      [
       0.5,
       0.93
      ],
      [
       0.38,
       0.9
      ]
     ],
     "fill": "#ffffff",
     "alpha": 0.55
    },
    {
     "type": "poly",
     "pts": [
      [
       0.15,
       0.64
      ],
      [
       0.24,
       0.54
      ],
      [
       0.38,
       0.49
      ],
      [
       0.52,
       0.54
      ],
      [
       0.6,
       0.64
      ],
      [
       0.54,
       0.78
      ],
      [
       0.4,
       0.86
      ],
      [
       0.24,
       0.82
      ],
      [
       0.16,
       0.74
      ]
     ],
     "fill": "#d8c9a4",
     "alpha": 0.85
    },
    {
     "type": "line",
     "pts": [
      [
       0.24,
       0.66
      ],
      [
       0.38,
       0.6
      ],
      [
       0.52,
       0.66
      ]
     ],
     "stroke": "#b3a37e",
     "width": 0.006,
     "alpha": 0.8
    },
    {
     "type": "line",
     "pts": [
      [
       0.26,
       0.74
      ],
      [
       0.38,
       0.7
      ],
      [
       0.48,
       0.74
      ]
     ],
     "stroke": "#b3a37e",
     "width": 0.006,
     "alpha": 0.8
    },
    {
     "type": "line",
     "pts": [
      [
       0.57,
       0.05
      ],
      [
       0.55,
       0.16
      ],
      [
       0.55,
       0.28
      ],
      [
       0.59,
       0.4
      ],
      [
       0.67,
       0.48
      ],
      [
       0.78,
       0.51
      ]
     ],
     "stroke": "#c4b48f",
     "width": 0.007,
     "alpha": 0.9
    },
    {
     "type": "poly",
     "pts": [
      [
       0.82,
       0.19
      ],
      [
       1,
       0.25
      ],
      [
       1,
       0.44
      ],
      [
       0.84,
       0.5
      ],
      [
       0.79,
       0.345
      ]
     ],
     "fill": "#e8862a"
    },
    {
     "type": "line",
     "pts": [
      [
       0.82,
       0.345
      ],
      [
       0.995,
       0.345
      ]
     ],
     "stroke": "#a85a14",
     "width": 0.006
    },
    {
     "type": "ellipse",
     "c": [
      0.9,
      0.315
     ],
     "r": [
      0.009,
      0.009
     ],
     "fill": "#a85a14"
    },
    {
     "type": "ellipse",
     "c": [
      0.68,
      0.15
     ],
     "r": [
      0.032,
      0.043
     ],
     "fill": "#2e2620"
    },
    {
     "type": "ellipse",
     "c": [
      0.688,
      0.137
     ],
     "r": [
      0.007,
      0.009
     ],
     "fill": "#ffffff"
    },
    {
     "type": "ellipse",
     "c": [
      0.74,
      0.23
     ],
     "r": [
      0.034,
      0.024
     ],
     "fill": "#e89a8a",
     "alpha": 0.35
    },
    {
     "type": "poly",
     "pts": [
      [
       0.58,
       1
      ],
      [
       0.7,
       1
      ],
      [
       0.68,
       0.945
      ],
      [
       0.6,
       0.945
      ]
     ],
     "fill": "#e8862a"
    },
    {
     "type": "poly",
     "pts": [
      [
       0.74,
       1
      ],
      [
       0.86,
       1
      ],
      [
       0.84,
       0.945
      ],
      [
       0.76,
       0.945
      ]
     ],
     "fill": "#e8862a"
    },
    {
     "type": "line",
     "pts": [
      [
       0.012,
       0.28
      ],
      [
       0.022,
       0.1
      ],
      [
       0.06,
       0.02
      ]
     ],
     "stroke": "#c4b48f",
     "width": 0.006
    }
   ]
  },
  "outerColor": "#f7f2e7",
  "paperSizeM": 0.18,
  "label": "White duck",
  "home": {
   "position": [
    0.16,
    0,
    0.22
   ],
   "yawDeg": -28
  },
  "content": {
   "title": "quiet snow",
   "paragraphs": [
    "for the quiet kind of christmas \u2014\nsnow at the window, a blanket that is exactly warm enough, and nowhere you have to be.",
    "may the new year arrive gently, and may you be rested enough to enjoy it.",
    "with love, and a small contented quack."
   ],
   "signature": "\u2014 the white duck"
  }
 }
];

export const assets = [buildDogAsset(), foxAsset,
  ...SPECS.slice(2).map(buildProfileAsset)];
export const [dog, fox, duckYellow, duckWhite] = assets;
export default assets;
