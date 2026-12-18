// fox-profile.mjs — v11 fox iteration 2, corner-pocket chain architecture.
//
// Core octagon (root, slim diagonal body) + 4 corner pockets, each a pure
// hinge chain: support strip folds behind the core chord -> shaped cap
// near-coplanar protruding beyond the chord -> cap2 angled feature piece
// -> tip behind/angled point. Dual graph is a tree (17 faces, 16 creases),
// every vertex on the square boundary, exact tiling. Cap hinge asymmetry
// rotates caps in-plane (double half-turn), shaping ear/head/tail/leg
// points; deep notches sit at the short core contacts between caps.
//
// Integration: exports `fox` in exactly the shape patterns.js
// buildProfileAsset() returns. Replace the fox entry in the assets array,
// keeping order [dog, fox, duckYellow, duckWhite]. Face roles start
// "<faceId>: " because paper.js keys faceShades by that prefix.

const rad = (d) => d * Math.PI / 180;
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const round3 = (x) => Math.round(x * 1000) / 1000;

// --- minimal fold sim for hinge sign derivation (sheet coords u,v;
// 3D rest (u, depth, -v), depth+ = behind profile plane) ---
function rotAxis(k, th) {
  const [x, y, z] = k, c = Math.cos(th), s = Math.sin(th), t = 1 - c;
  return [
    [c + x * x * t, x * y * t - z * s, x * z * t + y * s],
    [y * x * t + z * s, c + y * y * t, y * z * t - x * s],
    [z * x * t - y * s, z * y * t + x * s, c + z * z * t],
  ];
}
const mmul = (A, B) => A.map((row) => [0, 1, 2].map((j) =>
  row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
const mvec = (A, v) => A.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
function hingeChild(parent, A, B, thetaDeg) {
  const a3 = [A[0], 0, -A[1]], b3 = [B[0], 0, -B[1]];
  const d = [b3[0] - a3[0], 0, b3[2] - a3[2]];
  const len = Math.hypot(d[0], d[2]) || 1e-9;
  const Rh = rotAxis([d[0] / len, 0, d[2] / len], rad(thetaDeg));
  const Ra = mvec(Rh, a3);
  const th = [a3[0] - Ra[0], -Ra[1], a3[2] - Ra[2]];
  const t0 = mvec(parent.R, th);
  return { R: mmul(parent.R, Rh),
    t: [t0[0] + parent.t[0], t0[1] + parent.t[1], t0[2] + parent.t[2]] };
}
const applyT = (T, p) => {
  const r = mvec(T.R, [p[0], 0, -p[1]]);
  return [r[0] + T.t[0], r[1] + T.t[1], r[2] + T.t[2]];
};
const centroid = (pts) => [
  pts.reduce((s, p) => s + p[0], 0) / pts.length,
  pts.reduce((s, p) => s + p[1], 0) / pts.length];

// Params: core [a,b,c,d,e,f,g,h] for A(0,a) B(b,0) C(c,0) D(1,d) E(1,e)
// F(f,1) G(g,1) H(0,h); pockets TL,TR,BR,BL each
// [cx,cy,tx,ty,ux,uy,stripDeg,capDeg,cap2Deg,tipDeg] (magnitudes).
export const FOX_PARAMS = [
  0.7177, 0.4962, 0.5113, 0.55, 0.5655, 0.4202, 0.38, 0.7328,
  0.549, 0.2388, 0.6752, 0.3904, 0.9792, 0.6382, 155, 172.8436, 177.6668, 12.3742,
  0.2896, 0.2996, 0.8497, 0.6772, 0.9908, 0.8654, 178, 171.2411, 9.674, 27.828,
  0.15, 0.4635, 0.8447, 0.5954, 0.9535, 0.9658, 168.8279, 166.2233, 0.2111, 0.2472,
  0.02, 0.0205, 0.85, 0.2565, 0.9237, 0.5915, 171.2986, 162.0694, 3.649, 142.6204,
];

const POCKETS = [
  ['earL', 'left ear / back cap'],
  ['head', 'head cap with ears and snout'],
  ['leg', 'front leg cap with paw'],
  ['tail', 'bushy tail cap'],
];

export function foxFaces(v = FOX_PARAMS) {
  const [a, b, c, d, e, f, g, h] = v;
  const A = [0, a], B = [b, 0], C = [c, 0], D = [1, d],
        E = [1, e], F = [f, 1], G = [g, 1], H = [0, h];
  const pockets = [
    { P: A, Q: B, C: [0, 0] },
    { P: C, Q: D, C: [1, 0] },
    { P: E, Q: F, C: [1, 1] },
    { P: G, Q: H, C: [0, 1] },
  ];
  const faces = [];
  const add = (id, role, pts, parent, hinge, angleDeg) => {
    const fc = { id, role, pts, parent: parent?.id ?? null, hinge, angleDeg };
    fc.T = parent ? hingeChild(parent.T, hinge[0], hinge[1], angleDeg)
                  : { R: I3, t: [0, 0, 0] };
    faces.push(fc);
    return fc;
  };
  const signDepth = (parent, hinge, pts, wantIncrease) => {
    const cen = centroid(pts);
    const dP = applyT(hingeChild(parent.T, hinge[0], hinge[1], 90), cen)[1];
    const dM = applyT(hingeChild(parent.T, hinge[0], hinge[1], -90), cen)[1];
    return (dP > dM) === wantIncrease ? 1 : -1;
  };
  const signOutward = (parent, hinge, pts, deg, chordA, chordB, outwardPt) => {
    const cen = centroid(pts);
    const side = (p) => (chordB[0] - chordA[0]) * (p[1] - chordA[1]) -
                        (chordB[1] - chordA[1]) * (p[0] - chordA[0]);
    const sOut = Math.sign(side(outwardPt)) || 1;
    let best = 1, bestVal = -1e9;
    for (const sgn of [1, -1]) {
      const T = hingeChild(parent.T, hinge[0], hinge[1], sgn * deg);
      const pc = applyT(T, cen);
      const depths = pts.map((p) => applyT(T, p)[1]);
      const val = sOut * side([pc[0], -pc[2]]) -
                  0.6 * Math.max(0, -Math.min(...depths));
      if (val > bestVal) { bestVal = val; best = sgn; }
    }
    return best;
  };
  const core = add('body', 'body: slim diagonal body core (root)', [A, B, C, D, E, F, G, H], null, null, 0);
  pockets.forEach((pk, i) => {
    const [name, label] = POCKETS[i];
    const [cx, cy, tx, ty, ux, uy, stripDeg, capDeg, cap2Deg, tipDeg] =
      v.slice(8 + i * 10, 18 + i * 10);
    const X = lerp(pk.P, pk.C, cx), Y = lerp(pk.Q, pk.C, cy);
    const U = lerp(pk.P, pk.C, tx), V = lerp(pk.Q, pk.C, ty);
    const U2 = lerp(pk.P, pk.C, ux), V2 = lerp(pk.Q, pk.C, uy);
    const stripPts = [pk.P, pk.Q, Y, X];
    const s1 = signDepth(core, [pk.P, pk.Q], stripPts, true);
    const strip = add(`${name}Strip`,
      `${name}Strip: support strip folds behind core chord (${label})`,
      stripPts, core, [pk.P, pk.Q], s1 * stripDeg);
    const capPts = [X, U, V, Y];
    const s2 = signOutward(strip, [X, Y], capPts, capDeg, pk.P, pk.Q, pk.C);
    const cap = add(`${name}Cap`,
      `${name}Cap: shaped cap near-coplanar protruding (${label})`,
      capPts, strip, [X, Y], s2 * capDeg);
    const cap2Pts = [U, U2, V2, V];
    const s3 = signOutward(cap, [U, V], cap2Pts, cap2Deg, pk.P, pk.Q, pk.C);
    const cap2 = add(`${name}Cap2`,
      `${name}Cap2: angled feature piece (${label})`,
      cap2Pts, cap, [U, V], s3 * cap2Deg);
    const tipPts = [U2, pk.C, V2];
    const s4 = signDepth(cap2, [U2, V2], tipPts, true);
    add(`${name}Tip`, `${name}Tip: corner tip behind cap (${label})`,
      tipPts, cap2, [U2, V2], s4 * tipDeg);
  });
  return faces;
}

export function buildFoxProfileAsset(v = FOX_PARAMS) {
  const rawFaces = foxFaces(v);
  const verts = [];
  const vid = (p) => {
    const i = verts.findIndex((q) =>
      Math.abs(q[0] - p[0]) < 1e-12 && Math.abs(q[1] - p[1]) < 1e-12);
    if (i >= 0) return i;
    verts.push([...p]);
    return verts.length - 1;
  };
  const faces = rawFaces.map((fc) => ({
    id: fc.id, role: fc.role, verts: fc.pts.map(vid),
  }));
  const area2 = (vs) => vs.reduce((s, vert, i) => {
    const p = verts[vert], q = verts[vs[(i + 1) % vs.length]];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0);
  for (const fc of faces) if (area2(fc.verts) < 0) fc.verts.reverse();
  const edgeMap = new Map();
  for (const fc of faces) {
    fc.verts.forEach((p, i) => {
      const q = fc.verts[(i + 1) % fc.verts.length];
      const key = p < q ? `${p}-${q}` : `${q}-${p}`;
      if (!edgeMap.has(key))
        edgeMap.set(key, { a: Math.min(p, q), b: Math.max(p, q), faces: [] });
      edgeMap.get(key).faces.push(fc.id);
    });
  }
  const edges = [...edgeMap.values()].map((e, i) => ({
    id: i, a: e.a, b: e.b, faces: e.faces,
    kind: e.faces.length === 2 ? 'crease' : 'boundary',
  }));
  // operations: pocket by pocket, strip -> cap -> cap2 -> tip
  let t = 0;
  const operations = [];
  for (const fc of rawFaces) {
    if (!fc.parent) continue;
    const dur = fc.id.endsWith('Strip') ? 0.8 : 0.55;
    operations.push({
      id: `fold-${fc.id}`, label: fc.role,
      start: round3(t), end: round3(t + dur),
      axis: [vid(fc.hinge[0]), vid(fc.hinge[1])],
      movingFace: fc.id, angleDeg: fc.angleDeg, easing: 'smoothstep',
    });
    t += dur;
  }
  const cen = (id) => centroid(rawFaces.find((fc) => fc.id === id).pts);
  const headC = cen('headCap'), tailC = cen('tailCap'), legC = cen('legCap');
  const earC = cen('earLCap'), bodyC = cen('body');
  const outerArt = {
    faceShades: {
      body: '#c95e2a',
      earLStrip: '#a84a20', earLCap: '#b3501f', earLCap2: '#4a2a18', earLTip: '#4a2a18',
      headStrip: '#d97a3a', headCap: '#cf652f', headCap2: '#e8c39a', headTip: '#2a1a12',
      legStrip: '#a84a20', legCap: '#b3501f', legCap2: '#5b3220', legTip: '#5b3220',
      tailStrip: '#a84a20', tailCap: '#b3501f', tailCap2: '#fff1dc', tailTip: '#fff1dc',
    },
    shapes: [
      { type: 'ellipse', c: headC, r: [0.022, 0.030], fill: '#2a1a12' },
      { type: 'ellipse', c: [headC[0] + 0.007, headC[1] - 0.012], r: [0.005, 0.007], fill: '#ffffff' },
      { type: 'ellipse', c: earC, r: [0.030, 0.040], fill: '#4a2a18', alpha: 0.55 },
      { type: 'ellipse', c: tailC, r: [0.045, 0.045], fill: '#fff1dc', alpha: 0.35 },
      { type: 'ellipse', c: legC, r: [0.025, 0.045], fill: '#5b3220', alpha: 0.45 },
      { type: 'ellipse', c: bodyC, r: [0.060, 0.080], fill: '#b3501f', alpha: 0.35 },
    ],
  };
  return {
    id: 'fox', label: 'Orange fox', paperSizeM: 0.25,
    durationSec: round3(t), vertices: verts, faces, edges,
    rootFace: 'body', operations,
    support: { foldedEuler: [-90, 0, 0], flatEuler: [0, 0, 0],
      eulerOrder: 'XYZ', eulerUnits: 'deg', liftM: 0.125 },
    home: { position: [-0.25, 0, -0.06], yawDeg: -12 },
    outerColor: '#cf652f', innerColor: '#fff8ec',
    outerArt,
    content: {
      title: 'the fox keeps watch',
      paragraphs: [
        'someone clever is looking out for you tonight —\nthrough the cold, past the dark, all the way home.',
        'may your christmas be bright-eyed and warm-hearted, with good company, full plates, and at least one small adventure worth retelling.',
        'and if the year ahead tries to outsmart you, remember: you have a fox in your corner.',
      ],
      signature: '— the fox',
      outerArt,
    },
    designNote: 'v11 fox iteration 2: corner-pocket chains (strip behind -> shaped cap near-coplanar protruding -> cap2 angled -> tip behind), recessed core, deep notches at short core contacts.',
  };
}

export const fox = buildFoxProfileAsset();
export default fox;
