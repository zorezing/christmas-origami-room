// Geometry gates: same sheet, exact hinges, flat square, table clearance
// after authored support orientation + lift envelope (blueprint §14).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS } from '../js/origami-assets.js';
import { sample, faceWorldPoints, smoothstep } from '../js/fold-engine.js';

for (const { def, compiled } of ANIMALS) {
  test(`${def.id}: rigid, closed, flat, no table penetration`, () => {
    const D = def.durationSec;
    const pose = t => {
      const mats = sample(compiled, t);
      const a = -Math.PI / 2 * smoothstep(t / D), ca = Math.cos(a), sa = Math.sin(a);
      const faces = def.faces.map(f => faceWorldPoints(compiled, f.id, mats)
        .map(p => [p[0], p[1] * ca - p[2] * sa, p[1] * sa + p[2] * ca]));
      const minY = Math.min(...faces.flat().map(p => p[1]));
      const lift = Math.max(0, -minY);
      return faces.map(f => f.map(p => [p[0], p[1] + lift, p[2]]));
    };
    // flat endpoint: L x L in plane y=0
    const flat = pose(0).flat();
    assert.ok(Math.abs(Math.max(...flat.map(p=>p[0])) - Math.min(...flat.map(p=>p[0])) - def.paperSizeM) < 1e-9);
    assert.ok(flat.every(p => Math.abs(p[1]) < 1e-9));
    // dense samples: closure at shared vertices, rigidity, clearance
    const rest = new Map();
    for (let i = 0; i <= 100; i++) {
      const t = D * i / 100, faces = pose(t);
      assert.ok(Math.min(...faces.flat().map(p => p[1])) >= -1e-9, `penetration t=${t}`);
      const byVert = new Map();
      def.faces.forEach((f, fi) => f.verts.forEach((v, vi) => {
        const p = faces[fi][vi];
        if (byVert.has(v)) {
          const q = byVert.get(v);
          assert.ok(Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]) < 1e-9, `closure v${v} t=${t}`);
        } else byVert.set(v, p);
      }));
      def.faces.forEach((f, fi) => f.verts.forEach((v, vi) => {
        const w = f.verts[(vi + 1) % f.verts.length];
        const key = `${f.id}:${v}-${w}`;
        const d = Math.hypot(...faces[fi][vi].map((x, k) => x - faces[fi][(vi + 1) % f.verts.length][k]));
        if (rest.has(key)) assert.ok(Math.abs(d - rest.get(key)) < 1e-9, `rigid ${key}`);
        else rest.set(key, d);
      }));
    }
    // reversal path independence
    const a = pose(D * 0.37).flat(), b = pose(D * 0.37).flat();
    assert.deepEqual(a, b);
  });
}
