// origami.js — single-sheet origami instances (blueprint: flat-first crease
// graph, exact hinge rotations, same sheet folded<->flat, no fade/morph).
// Hierarchy per §8.3: Placement (home/pad) > SupportRoot (authored
// orientation + lift envelope, no table clipping) > FoldRoot (paper mesh).
import * as THREE from 'three';
import { ANIMALS } from './origami-assets.js?v=8';
import { sample, faceWorldPoints, FoldPlayer, createSampler, smoothstep } from './fold-engine.js?v=8';
import { buildPaperMesh } from './paper.js?v=8';

export { ANIMALS };
export const TABLE = { topY: 0.75, center: new THREE.Vector3(0, 0.75, 0.2), pad: new THREE.Vector3(0, 0.75, 0.2) };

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
    const paper = buildPaperMesh(def, THREE, { textureSize: 1024 });
    const foldRoot = new THREE.Group(); foldRoot.add(paper.group);
    const support = new THREE.Group(); support.add(foldRoot);
    const placement = new THREE.Group(); placement.add(support);
    const home = new THREE.Vector3(
      TABLE.center.x + def.home.position[0], TABLE.topY,
      TABLE.center.z + def.home.position[2]);
    placement.position.copy(home);
    placement.rotation.y = THREE.MathUtils.degToRad(def.home.yawDeg || 0);
    scene.add(placement);

    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ visible: false }));
    proxy.userData.animalId = def.id;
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
        const box = new THREE.Box3().setFromObject(paper.group);
        placement.worldToLocal(box.min); placement.worldToLocal(box.max);
        const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
        proxy.scale.set(Math.max(size.x, .12), Math.max(size.y, .1), Math.max(size.z, .12));
        proxy.position.copy(ctr);
      },
    };
    inst.player = new FoldPlayer(createSampler(def), { onSample: (_m, t) => inst.setTime(t) });
    inst.setTime(def.durationSec);           // spawn folded, t=D
    animals.set(def.id, inst);
    onProgress(++done / ANIMALS.length);
  }
  return animals;
}
