// origami.js — single-sheet origami instances (blueprint: flat-first crease
// graph, exact hinge rotations, same sheet folded<->flat, no fade/morph).
// Hierarchy per §8.3: Placement (home/pad) > SupportRoot (authored
// orientation + lift envelope, no table clipping) > FoldRoot (paper mesh).
import * as THREE from 'three';
import { ANIMALS } from './origami-assets.js?v=12';
import { sample, faceWorldPoints, FoldPlayer, createSampler, smoothstep } from './fold-engine.js?v=12';
import { buildPaperMesh } from './paper.js?v=12';

export { ANIMALS };

// Tabletop layout (isolation fix). Table top is 1.45 x 0.88 m centred at
// (0, 0.75, 0.2): x in [-0.725, 0.725], z in [-0.24, 0.64]. The pad is the
// table centre; the largest sheet is 0.34 m square, so a flat sheet on the
// pad spans x [-0.17, 0.17], z [0.03, 0.37] (plus swept-envelope margin).
// Homes are spread to the four quadrants so idle animals never overlap.
// Clear slots sit at the table corners: |dx| = 0.52 from the pad centre
// clears sheet half-width 0.17 + largest neighbour half-length 0.17 +
// 0.03 margin = 0.37 with room to spare, and 0.52 + 0.17 = 0.69 stays on
// the tabletop. Plain data (no THREE) so a node check can verify the math.
// LAYOUT-BEGIN
export const LAYOUT = {
  topY: 0.75,
  pad: [0, 0.2],
  tableHalf: [0.725, 0.44],
  tableCenter: [0, 0.2],
  homes: {
    'fox': [-0.38, 0.10],
    'dog': [0.40, 0.10],
    'duck-yellow': [-0.22, 0.44],
    'duck-white': [0.24, 0.44],
  },
  clearSlots: [[-0.52, -0.08], [0.52, -0.08], [-0.52, 0.48], [0.52, 0.48]],
};
// LAYOUT-END
export const TABLE = {
  topY: LAYOUT.topY,
  center: new THREE.Vector3(LAYOUT.tableCenter[0], LAYOUT.topY, LAYOUT.tableCenter[1]),
  pad: new THREE.Vector3(LAYOUT.pad[0], LAYOUT.topY, LAYOUT.pad[1]),
  clearSlots: LAYOUT.clearSlots.map(([x, z]) => new THREE.Vector3(x, LAYOUT.topY, z)),
};

function supportAngle(t, D) { return -Math.PI / 2 * smoothstep(Math.min(1, Math.max(0, t / D))); }

// Precompute a smooth lift envelope: at each t, lift so the lowest vertex
// rests exactly on the table plane (local y=0), smoothed to avoid bobbing.
function liftEnvelope(compiled, def) {
  const N = 240, raw = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const t = def.durationSec * i / N;
    const mats = sample(def, t);
    const a = supportAngle(t, def.durationSec), ca = Math.cos(a), sa = Math.sin(a);
    let minY = Infinity;
    for (const f of def.faces)
      for (const p of faceWorldPoints(def, f.id, mats)) {
        const y = p[1] * ca - p[2] * sa;
        if (y < minY) minY = y;
      }
    raw[i] = Math.max(0, -minY);
  }
  const env = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {           // moving-max then blur: never below raw
    let m = 0;
    for (let k = Math.max(0, i - 6); k <= Math.min(N, i + 6); k++) m = Math.max(m, raw[k]);
    env[i] = m;
  }
  for (let pass = 0; pass < 3; pass++) {
    const prev = Float64Array.from(env);
    for (let i = 0; i <= N; i++) {
      const a = prev[Math.max(0, i - 1)], b = prev[i], c = prev[Math.min(N, i + 1)];
      env[i] = Math.max(raw[i], (a + 2 * b + c) / 4);
    }
  }
  env[0] = 0;
  return t => {
    const x = Math.min(N, Math.max(0, t / def.durationSec * N));
    const i = Math.floor(x), f = x - i;
    return env[i] * (1 - f) + env[Math.min(N, i + 1)] * f;
  };
}

export async function loadAnimals(scene, onProgress = () => {}) {
  const animals = new Map();
  let done = 0;
  for (const { def, compiled } of ANIMALS) {
    const paper = buildPaperMesh(def, THREE, { textureSize: 2048 });
    const foldRoot = new THREE.Group(); foldRoot.add(paper.group);
    const support = new THREE.Group(); support.add(foldRoot);
    const placement = new THREE.Group(); placement.add(support);
    // Spread quadrant homes from LAYOUT (authored def.home clustered the
    // animals around the pad, overlapping each other and the sheet area).
    const homeXZ = LAYOUT.homes[def.id] ||
      [TABLE.center.x + def.home.position[0], TABLE.center.z + def.home.position[2]];
    const home = new THREE.Vector3(homeXZ[0], TABLE.topY, homeXZ[1]);
    placement.position.copy(home);
    placement.rotation.y = THREE.MathUtils.degToRad(def.home.yawDeg || 0);
    scene.add(placement);

    // Generous invisible pick proxy. material.visible=false still raycasts
    // in three (raycast ignores material/object visibility); frustumCulled
    // off so the scaled unit box is never culled from anything.
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ visible: false }));
    proxy.userData.animalId = def.id;
    proxy.frustumCulled = false;
    placement.add(proxy);

    const lift = liftEnvelope(compiled, def);
    const inst = {
      def, compiled, paper, placement, support, foldRoot, pickProxy: proxy,
      home, homeYaw: placement.rotation.y, lift, player: null,
      setTime(t) {
        const mats = sample(def, t);
        const threeMats = new Map();
        for (const [fid, m] of mats) threeMats.set(fid, new THREE.Matrix4().fromArray(m));
        paper.update(threeMats);
        support.rotation.x = supportAngle(t, def.durationSec);
        support.position.y = lift(t) + 0.0015;
        // Size/centre the pick proxy in placement-local space. The old code
        // read Box3.setFromObject + worldToLocal(min/max) at load time,
        // before any render had updated matrixWorld: the box came back in
        // unsupported sheet space (flat slab at table level, profile axes
        // swapped), so clicks on the standing animal's body missed the
        // proxy entirely. Force the matrix update, transform all 8 box
        // corners (min/max alone are wrong under placement yaw), then pad
        // generously with per-axis minimums so the whole silhouette — and
        // a margin around it — is clickable at every fold time.
        placement.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(paper.group);
        const local = new THREE.Box3();
        for (const cx of [box.min.x, box.max.x])
          for (const cy of [box.min.y, box.max.y])
            for (const cz of [box.min.z, box.max.z])
              local.expandByPoint(placement.worldToLocal(new THREE.Vector3(cx, cy, cz)));
        const size = local.getSize(new THREE.Vector3());
        const ctr = local.getCenter(new THREE.Vector3());
        const L = def.paperSizeM;
        proxy.scale.set(
          Math.max(size.x + 0.07, 0.24, L * 0.8),
          Math.max(size.y + 0.05, 0.20, L * 0.62),
          Math.max(size.z + 0.07, 0.24));
        proxy.position.set(ctr.x, Math.max(ctr.y, proxy.scale.y / 2 - 0.02), ctr.z);
      },
    };
    inst.player = new FoldPlayer(createSampler(def), { onSample: (_m, t) => inst.setTime(t) });
    inst.setTime(def.durationSec);           // spawn folded, t=D
    animals.set(def.id, inst);
    onProgress(++done / ANIMALS.length);
  }
  return animals;
}
