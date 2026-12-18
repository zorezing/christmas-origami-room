// origami-assets.js — adapt authored crease patterns to the fold engine's
// analytic schema (blueprint §10). Pure JS, no Three: node-testable.
import { assets as patternAssets } from './patterns.js?v=10';
import { compileAsset, validateAsset, rad } from './fold-engine.js';

export function toEngineAsset(p) {
  const faceId = new Map(p.faces.map((f, i) => [f.id, i]));
  const faces = p.faces.map(f => ({ ...f, id: faceId.get(f.id), role: f.role }));
  const edgeByPair = new Map();
  const edges = p.edges.map(e => ({ ...e, faces: e.faces.map(f => faceId.get(f)) }));
  for (const e of edges) edgeByPair.set(`${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`, e);
  const operations = p.operations.map(op => {
    const key = `${Math.min(op.axis[0], op.axis[1])}-${Math.max(op.axis[0], op.axis[1])}`;
    const edge = edgeByPair.get(key);
    if (!edge) throw new Error(`${p.id}: operation ${op.id} axis is not a crease edge`);
    // Direct the crease edge along the authored axis so the signed angle
    // (right-hand about a->b) matches the pattern exactly.
    edge.a = op.axis[0]; edge.b = op.axis[1];
    const fixedFace = edge.faces.find(f => f !== faceId.get(op.movingFace));
    return {
      id: op.id, name: op.label, start: op.start, end: op.end,
      fixedFace, axisEdge: edge.id, angleDeltaRad: rad(op.angleDeg),
      easing: op.easing || 'smoothstep',
    };
  });
  return {
    schemaVersion: 1, id: p.id, label: p.label, backend: 'analytic',
    paperSizeM: p.paperSizeM, durationSec: p.durationSec,
    vertices: p.vertices, faces, edges, rootFace: faceId.get(p.rootFace),
    steps: operations.map(op => ({
      id: `step-${op.id}`, name: op.name, start: op.start, end: op.end,
      operations: [op],
    })),
    // carried metadata
    home: p.home, support: p.support, outerColor: p.outerColor,
    innerColor: p.innerColor, content: p.content, designNote: p.designNote,
    creaseEdges: edges.filter(e => e.kind === 'crease').map(e => [e.a, e.b]),
  };
}

export const ANIMALS = patternAssets.map(p => {
  const asset = toEngineAsset(p);
  const v = validateAsset(asset);
  if (!v.ok) throw new Error(`Invalid origami asset ${p.id}: ` +
    v.errors.map(e => `${e.code} ${e.message}`).join('; '));
  return { def: asset, pattern: p, compiled: compileAsset(asset) };
});
