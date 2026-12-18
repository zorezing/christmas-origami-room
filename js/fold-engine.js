// fold-engine.js — exact analytic hinge engine for the origami rebuild.
//
// Implements Origami_Folding_Unfolding_Technical_Blueprint.md §§3, 4, 5,
// 10, 11, 14 (analytic backend only). No Three.js (or any) dependency:
// plain ES module, importable in the browser and in Node.
//
// Conventions (blueprint §3):
//   - Meters, +Y up, +X right, +Z toward the default viewing side.
//   - Sheet coordinates (u, v) in [0,1]^2, origin lower-left as viewed
//     from the message/inner side. Rest point:
//         p(u, v) = (L*(u-0.5), 0, L*(0.5-v))
//     Faces wound CCW in (u, v) therefore have +Y normals at rest.
//   - A crease edge is directed a -> b; a fold angle is the right-hand
//     rotation about the *current* axis a->b applied to the moving side.
//   - Angles in radians, times in seconds. t = 0 is flat, t = D folded.
//   - Face matrices map rest-pose world points to current world points
//     and are column-major number[16] (same layout as THREE.Matrix4
//     .elements, so `new THREE.Matrix4().fromArray(m)` just works).
//
// Asset schema (blueprint §10, analytic subset):
//   {
//     schemaVersion: 1,
//     id: string, label?: string,
//     paperSizeM: number,            // L, side length of the square
//     durationSec: number,           // D
//     backend: 'analytic',
//     vertices: [[u, v], ...],       // index === vertex id
//     edges: [{ id, a, b, faces: [faceId...],
//               kind: 'boundary'|'crease'|'diagonal',
//               assignment?: 'M'|'V'|'F'|'U' }],
//     faces: [{ id, verts: [vertexId...],          // CCW in (u, v)
//               triangles?: [[v, v, v]...], label?: string }],
//     rootFace: faceId,              // anchored face; never moves
//     steps: [{ id, name, start, end, cue?,
//               operations: [{
//                 id, start, end,
//                 fixedFace,       // stationary face adjacent to axisEdge
//                 axisEdge,        // directed crease edge id (a -> b)
//                 movingFaces?,    // optional; compiler flood-fills and
//                                  // rejects a mismatching authored set
//                 angleDeltaRad,   // signed, about current a->b axis
//                 easing: 'linear'|'smoothstep',
//               }] }],
//     // Optional §10 metadata, carried through untouched:
//     contentId?, innerMaterial?, outerMaterial?, homePose?,
//     inspectionPose?, inspectCamera?, readingCamera?, licenseRef?, ...
//   }
//
// Sampling is a pure function of t (path-independent, §11): snapshots of
// completed-operation poses are precomputed at every step/operation
// boundary, and sample(t) applies only the partial angle of operations
// active at t on top of the latest snapshot. No per-frame accumulation.

const EPS = 1e-12;
const AREA_REL_TOL = 0.0001; // 0.01% of L^2 (blueprint §14)

export class FoldEngineError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'FoldEngineError';
    this.errors = errors;
    this.code = errors[0]?.code ?? 'FOLD_ENGINE_ERROR';
  }
}

const isFiniteNumber = (x) => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const rad = (deg) => (deg * Math.PI) / 180;

// ---------------------------------------------------------------- easing

export function smoothstep(x) {
  const u = clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
}
export const EASINGS = {
  linear: (x) => clamp(x, 0, 1),
  smoothstep,
};

/** Signed angle (rad) an operation has applied by time t. */
export function operationAngleAt(op, t) {
  if (!isFiniteNumber(t)) throw new FoldEngineError(`invalid time: ${t}`);
  const s = clamp((t - op.start) / (op.end - op.start), 0, 1);
  const ease = EASINGS[op.easing ?? 'smoothstep'];
  if (!ease) throw new FoldEngineError(`unknown easing: ${op.easing}`);
  return op.angleDeltaRad * ease(s);
}

// ------------------------------------------------------------- 3D math
// Vectors are [x, y, z]; matrices are column-major number[16].

export function restPoint(u, v, paperSizeM) {
  return [paperSizeM * (u - 0.5), 0, paperSizeM * (0.5 - v)];
}

export function identityMatrix() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Returns a * b (apply b first, then a), column-major. */
export function multiplyMatrices(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function applyMatrix(m, p) {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

/** Rigid hinge transform H = Translate(A) * Rotate(k, theta) * Translate(-A). */
export function hingeMatrix(pointA, axisUnit, theta) {
  const [x, y, z] = axisUnit;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const t = 1 - c;
  // Rodrigues rotation, column-major.
  const r = [
    c + x * x * t, y * x * t + z * s, z * x * t - y * s, 0,
    x * y * t - z * s, c + y * y * t, z * y * t + x * s, 0,
    x * z * t + y * s, y * z * t - x * s, c + z * z * t, 0,
    0, 0, 0, 1,
  ];
  const ra = applyMatrix(r, pointA);
  r[12] = pointA[0] - ra[0];
  r[13] = pointA[1] - ra[1];
  r[14] = pointA[2] - ra[2];
  return r;
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 0)) throw new FoldEngineError('zero-length hinge axis');
  return [v[0] / len, v[1] / len, v[2] / len];
}

// ------------------------------------------------------------ validation

function signedAreaUV(verts, vertices) {
  let sum = 0;
  for (let i = 0; i < verts.length; i++) {
    const [x1, y1] = vertices[verts[i]];
    const [x2, y2] = vertices[verts[(i + 1) % verts.length]];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

const cross2 = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function onSegment(a, b, p) {
  return (
    Math.min(a[0], b[0]) - EPS <= p[0] && p[0] <= Math.max(a[0], b[0]) + EPS &&
    Math.min(a[1], b[1]) - EPS <= p[1] && p[1] <= Math.max(a[1], b[1]) + EPS
  );
}

/** True if segments p1p2 and p3p4 meet anywhere except a shared endpoint. */
function segmentsCross(p1, p2, p3, p4, sharedEndpoint) {
  const d1 = cross2(p3, p4, p1);
  const d2 = cross2(p3, p4, p2);
  const d3 = cross2(p1, p2, p3);
  const d4 = cross2(p1, p2, p4);
  const proper =
    ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) &&
    ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
  if (proper) return true;
  // Touching / collinear overlap: collect endpoints lying on the other
  // segment; anything beyond the single shared endpoint is an unsplit
  // intersection (blueprint §3).
  const touches = [];
  if (Math.abs(d1) <= EPS && onSegment(p3, p4, p1)) touches.push(p1);
  if (Math.abs(d2) <= EPS && onSegment(p3, p4, p2)) touches.push(p2);
  if (Math.abs(d3) <= EPS && onSegment(p1, p2, p3)) touches.push(p3);
  if (Math.abs(d4) <= EPS && onSegment(p1, p2, p4)) touches.push(p4);
  return touches.some(
    (p) => !sharedEndpoint ||
      Math.hypot(p[0] - sharedEndpoint[0], p[1] - sharedEndpoint[1]) > EPS,
  );
}

function pointStrictlyInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (Math.abs(cross2(a, b, p)) <= EPS && onSegment(a, b, p)) return false;
    if ((a[1] > p[1]) !== (b[1] > p[1])) {
      const x = a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      if (p[0] < x) inside = !inside;
    }
  }
  return inside;
}

/**
 * Validate an asset against blueprint §§3/10/14.
 * Returns { ok, errors: [{ code, message, path }] } — never throws on
 * malformed input, so authoring tools can show every problem at once.
 */
export function validateAsset(asset) {
  const errors = [];
  const err = (code, message, path) => errors.push({ code, message, path });

  if (!asset || typeof asset !== 'object') {
    return { ok: false, errors: [{ code: 'INVALID_ASSET', message: 'asset must be an object', path: '' }] };
  }
  if (asset.schemaVersion !== 1) err('SCHEMA_VERSION', `schemaVersion must be 1, got ${asset.schemaVersion}`, 'schemaVersion');
  if (typeof asset.id !== 'string' || asset.id.length === 0) err('INVALID_ID', 'id must be a non-empty string', 'id');
  if (asset.backend !== undefined && asset.backend !== 'analytic') {
    err('UNSUPPORTED_BACKEND', `analytic engine cannot play backend '${asset.backend}'`, 'backend');
  }
  const L = asset.paperSizeM;
  if (!isFiniteNumber(L) || L <= 0) err('INVALID_PAPER_SIZE', 'paperSizeM must be a finite number > 0', 'paperSizeM');
  const D = asset.durationSec;
  if (!isFiniteNumber(D) || D < 0) err('INVALID_DURATION', 'durationSec must be a finite number >= 0', 'durationSec');

  // ---- vertices
  const vertices = asset.vertices;
  if (!Array.isArray(vertices) || vertices.length < 4) {
    err('INVALID_VERTICES', 'vertices must be an array of at least 4 [u, v] pairs', 'vertices');
    return { ok: false, errors };
  }
  vertices.forEach((v, i) => {
    if (!Array.isArray(v) || v.length !== 2 || !v.every(isFiniteNumber)) {
      err('INVALID_VERTEX', `vertex ${i} must be [u, v] finite numbers`, `vertices[${i}]`);
    } else if (v[0] < -EPS || v[0] > 1 + EPS || v[1] < -EPS || v[1] > 1 + EPS) {
      err('VERTEX_OUT_OF_SHEET', `vertex ${i} (${v}) lies outside [0,1]^2`, `vertices[${i}]`);
    }
  });
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const a = vertices[i];
      const b = vertices[j];
      if (Array.isArray(a) && Array.isArray(b) &&
          Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1e-9) {
        err('DUPLICATE_VERTEX', `vertices ${i} and ${j} coincide`, `vertices[${j}]`);
      }
    }
  }
  if (errors.length) return { ok: false, errors };

  // ---- faces
  const faces = asset.faces;
  if (!Array.isArray(faces) || faces.length === 0) {
    err('INVALID_FACES', 'faces must be a non-empty array', 'faces');
    return { ok: false, errors };
  }
  const faceById = new Map();
  faces.forEach((face, i) => {
    const path = `faces[${i}]`;
    if (!face || !Number.isInteger(face.id) || face.id < 0) {
      err('INVALID_FACE_ID', 'face id must be an integer >= 0', path);
      return;
    }
    if (faceById.has(face.id)) err('DUPLICATE_FACE_ID', `duplicate face id ${face.id}`, path);
    faceById.set(face.id, face);
    if (!Array.isArray(face.verts) || face.verts.length < 3) {
      err('INVALID_FACE', `face ${face.id} needs at least 3 verts`, path);
      return;
    }
    if (new Set(face.verts).size !== face.verts.length) {
      err('REPEATED_VERTEX', `face ${face.id} repeats a vertex`, path);
    }
    for (const vid of face.verts) {
      if (!Number.isInteger(vid) || vid < 0 || vid >= vertices.length) {
        err('INVALID_VERTEX_REF', `face ${face.id} references missing vertex ${vid}`, path);
      }
    }
    if (errors.length) return;
    const area = signedAreaUV(face.verts, vertices);
    if (Math.abs(area) <= EPS) {
      err('ZERO_AREA_FACE', `face ${face.id} has zero area`, path);
    } else if (area < 0) {
      err('FACE_NOT_CCW', `face ${face.id} is wound clockwise in (u, v); faces must be CCW`, path);
    }
    if (face.triangles !== undefined) {
      if (!Array.isArray(face.triangles) || face.triangles.length === 0) {
        err('INVALID_TRIANGLES', `face ${face.id} triangles must be a non-empty array`, path);
      } else {
        let triArea = 0;
        for (const tri of face.triangles) {
          if (!Array.isArray(tri) || tri.length !== 3 ||
              tri.some((vid) => !face.verts.includes(vid))) {
            err('INVALID_TRIANGLE', `face ${face.id} has a triangle outside its verts`, path);
            continue;
          }
          const a = signedAreaUV(tri, vertices);
          if (a <= EPS) err('TRIANGLE_NOT_CCW', `face ${face.id} has a non-CCW/zero-area triangle`, path);
          triArea += a;
        }
        if (Math.abs(triArea - area) > 1e-9) {
          err('TRIANGLE_AREA_MISMATCH', `face ${face.id} triangles cover ${triArea}, polygon area is ${area}`, path);
        }
      }
    }
  });
  if (errors.length) return { ok: false, errors };

  // Total area must be L^2 within 0.01% (§14). In uv units: sum == 1.
  const totalAreaUV = faces.reduce((s, f) => s + signedAreaUV(f.verts, vertices), 0);
  if (Math.abs(totalAreaUV - 1) > AREA_REL_TOL) {
    err('AREA_MISMATCH',
      `face areas sum to ${totalAreaUV * L * L} m^2, expected L^2 = ${L * L} m^2 within 0.01%`,
      'faces');
  }

  // Overlapping rest faces: a vertex strictly inside another face.
  for (const face of faces) {
    const poly = face.verts.map((vid) => vertices[vid]);
    for (let vid = 0; vid < vertices.length; vid++) {
      if (face.verts.includes(vid)) continue;
      if (pointStrictlyInPolygon(vertices[vid], poly)) {
        err('OVERLAPPING_FACES', `vertex ${vid} lies strictly inside face ${face.id}`, 'faces');
      }
    }
  }

  // ---- derived edge incidence from face windings
  const derived = new Map(); // "min,max" -> { a, b, faces: [] }
  for (const face of faces) {
    for (let i = 0; i < face.verts.length; i++) {
      const a = face.verts[i];
      const b = face.verts[(i + 1) % face.verts.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!derived.has(key)) derived.set(key, { a, b, faces: [] });
      derived.get(key).faces.push(face.id);
    }
  }
  for (const [key, e] of derived) {
    if (e.faces.length > 2) {
      err('NON_MANIFOLD_EDGE', `edge ${key} is shared by ${e.faces.length} faces (${e.faces})`, 'edges');
    }
  }

  // ---- authored edges must match the derived incidence exactly
  const edges = asset.edges;
  if (!Array.isArray(edges) || edges.length === 0) {
    err('INVALID_EDGES', 'edges must be a non-empty array', 'edges');
    return { ok: false, errors };
  }
  const edgeById = new Map();
  const seenPairs = new Set();
  edges.forEach((edge, i) => {
    const path = `edges[${i}]`;
    if (!edge || !Number.isInteger(edge.id) || edge.id < 0) {
      err('INVALID_EDGE_ID', 'edge id must be an integer >= 0', path);
      return;
    }
    if (edgeById.has(edge.id)) err('DUPLICATE_EDGE_ID', `duplicate edge id ${edge.id}`, path);
    edgeById.set(edge.id, edge);
    const { a, b } = edge;
    if (!Number.isInteger(a) || !Number.isInteger(b) ||
        a < 0 || b < 0 || a >= vertices.length || b >= vertices.length || a === b) {
      err('INVALID_EDGE_ENDPOINTS', `edge ${edge.id} has invalid endpoints ${a}->${b}`, path);
      return;
    }
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (seenPairs.has(key)) err('DUPLICATE_EDGE', `edge ${key} is listed twice`, path);
    seenPairs.add(key);
    const d = derived.get(key);
    if (!d) {
      err('EDGE_NOT_IN_FACES', `edge ${edge.id} (${key}) is not a side of any face`, path);
      return;
    }
    const authoredFaces = [...(edge.faces ?? [])].sort((x, y) => x - y);
    const derivedFaces = [...d.faces].sort((x, y) => x - y);
    if (JSON.stringify(authoredFaces) !== JSON.stringify(derivedFaces)) {
      err('EDGE_FACE_MISMATCH',
        `edge ${edge.id} lists faces [${authoredFaces}], faces imply [${derivedFaces}]`, path);
    }
    if (!['boundary', 'crease', 'diagonal'].includes(edge.kind)) {
      err('INVALID_EDGE_KIND', `edge ${edge.id} kind must be boundary|crease|diagonal`, path);
    } else if (d.faces.length === 1 && edge.kind !== 'boundary') {
      err('EDGE_KIND_MISMATCH', `edge ${edge.id} borders one face, kind must be 'boundary'`, path);
    } else if (d.faces.length === 2 && edge.kind === 'boundary') {
      err('EDGE_KIND_MISMATCH', `edge ${edge.id} borders two faces, kind cannot be 'boundary'`, path);
    }
    if (edge.assignment !== undefined && !['M', 'V', 'F', 'U'].includes(edge.assignment)) {
      err('INVALID_ASSIGNMENT', `edge ${edge.id} assignment must be M|V|F|U`, path);
    }
  });
  for (const key of derived.keys()) {
    if (!seenPairs.has(key)) err('MISSING_EDGE', `face side ${key} is missing from edges`, 'edges');
  }

  // Crossing / unsplit edges (§3).
  const validEndpoint = (v) => Number.isInteger(v) && v >= 0 && v < vertices.length;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const e1 = edges[i];
      const e2 = edges[j];
      if (![e1.a, e1.b, e2.a, e2.b].every(validEndpoint)) continue;
      const shared = [e1.a, e1.b].filter((v) => v === e2.a || v === e2.b);
      const sharedPoint = shared.length === 1 ? vertices[shared[0]] : null;
      if (segmentsCross(vertices[e1.a], vertices[e1.b], vertices[e2.a], vertices[e2.b], sharedPoint)) {
        err('CROSSING_EDGES', `edges ${e1.id} and ${e2.id} cross or overlap unsplit`, 'edges');
      }
    }
  }

  // ---- connected sheet (face adjacency through interior edges)
  const adjacency = buildAdjacency(faces, edges);
  const rootFace = asset.rootFace ?? faces[0].id;
  if (!faceById.has(rootFace)) {
    err('INVALID_ROOT_FACE', `rootFace ${rootFace} is not a face`, 'rootFace');
  } else {
    const reached = floodFaces(adjacency, rootFace, null);
    if (reached.size !== faces.length) {
      err('DISCONNECTED_SHEET',
        `only ${reached.size} of ${faces.length} faces are connected to root face ${rootFace}`, 'faces');
    }
  }

  // ---- boundary must be the unit square
  const boundaryEdges = edges.filter(
    (e) => e.kind === 'boundary' && validEndpoint(e.a) && validEndpoint(e.b));
  const boundaryVerts = new Set();
  let boundaryLength = 0;
  for (const e of boundaryEdges) {
    boundaryVerts.add(e.a);
    boundaryVerts.add(e.b);
    const [u1, v1] = vertices[e.a];
    const [u2, v2] = vertices[e.b];
    boundaryLength += Math.hypot(u2 - u1, v2 - v1);
    const onPerimeter =
      (Math.abs(u1) <= EPS && Math.abs(u2) <= EPS) ||
      (Math.abs(u1 - 1) <= EPS && Math.abs(u2 - 1) <= EPS) ||
      (Math.abs(v1) <= EPS && Math.abs(v2) <= EPS) ||
      (Math.abs(v1 - 1) <= EPS && Math.abs(v2 - 1) <= EPS);
    if (!onPerimeter) {
      err('BOUNDARY_NOT_SQUARE', `boundary edge ${e.id} does not lie on the square perimeter`, 'edges');
    }
  }
  for (const [cu, cv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const found = [...boundaryVerts].some(
      (vid) => Math.hypot(vertices[vid][0] - cu, vertices[vid][1] - cv) <= EPS);
    if (!found) err('BOUNDARY_NOT_SQUARE', `sheet corner (${cu}, ${cv}) is missing from the boundary`, 'edges');
  }
  if (Math.abs(boundaryLength - 4) > 1e-9) {
    err('BOUNDARY_NOT_SQUARE', `boundary perimeter is ${boundaryLength}, expected 4 (unit square)`, 'edges');
  }
  // Boundary vertices must each have boundary-degree 2 (single cycle).
  const boundaryDegree = new Map();
  for (const e of boundaryEdges) {
    boundaryDegree.set(e.a, (boundaryDegree.get(e.a) ?? 0) + 1);
    boundaryDegree.set(e.b, (boundaryDegree.get(e.b) ?? 0) + 1);
  }
  for (const [vid, deg] of boundaryDegree) {
    if (deg !== 2) err('BOUNDARY_NOT_SQUARE', `boundary vertex ${vid} has boundary degree ${deg}, expected 2`, 'edges');
  }

  // ---- steps / operations
  const steps = asset.steps;
  if (!Array.isArray(steps)) {
    err('INVALID_STEPS', 'steps must be an array', 'steps');
    return { ok: false, errors };
  }
  const stepIds = new Set();
  const opIds = new Set();
  const operations = [];
  steps.forEach((step, si) => {
    const path = `steps[${si}]`;
    if (!step || typeof step.id !== 'string' || step.id.length === 0) {
      err('INVALID_STEP_ID', 'step id must be a non-empty string', path);
      return;
    }
    if (stepIds.has(step.id)) err('DUPLICATE_STEP_ID', `duplicate step id '${step.id}'`, path);
    stepIds.add(step.id);
    if (!isFiniteNumber(step.start) || !isFiniteNumber(step.end) ||
        step.start < 0 || step.end > D || step.end <= step.start) {
      err('INVALID_STEP_TIME', `step '${step.id}' needs 0 <= start < end <= durationSec`, path);
    }
    if (!Array.isArray(step.operations) || step.operations.length === 0) {
      err('INVALID_STEP', `step '${step.id}' needs at least one operation`, path);
      return;
    }
    step.operations.forEach((op, oi) => {
      const opPath = `${path}.operations[${oi}]`;
      if (!op || typeof op.id !== 'string' || op.id.length === 0) {
        err('INVALID_OPERATION_ID', 'operation id must be a non-empty string', opPath);
        return;
      }
      if (opIds.has(op.id)) err('DUPLICATE_OPERATION_ID', `duplicate operation id '${op.id}'`, opPath);
      opIds.add(op.id);
      if (op.trackId !== undefined) {
        err('UNSUPPORTED_OPERATION',
          `operation '${op.id}' is a coupled/track operation; the analytic engine only plays rigid hinges`,
          opPath);
        return;
      }
      if (!isFiniteNumber(op.start) || !isFiniteNumber(op.end) ||
          op.start < 0 || op.end > D || op.end <= op.start) {
        err('INVALID_OPERATION_TIME', `operation '${op.id}' needs 0 <= start < end <= durationSec`, opPath);
      }
      if (isFiniteNumber(step.start) && isFiniteNumber(op.start) &&
          (op.start < step.start - EPS || op.end > step.end + EPS)) {
        err('OPERATION_OUTSIDE_STEP', `operation '${op.id}' lies outside step '${step.id}'`, opPath);
      }
      if (!isFiniteNumber(op.angleDeltaRad)) {
        err('INVALID_ANGLE', `operation '${op.id}' angleDeltaRad must be finite`, opPath);
      }
      if (op.easing !== undefined && !EASINGS[op.easing]) {
        err('INVALID_EASING', `operation '${op.id}' easing must be linear|smoothstep`, opPath);
      }
      const edge = edgeById.get(op.axisEdge);
      if (!edge) {
        err('INVALID_AXIS_EDGE', `operation '${op.id}' axisEdge ${op.axisEdge} does not exist`, opPath);
        return;
      }
      if (edge.kind !== 'crease' || edge.faces.length !== 2) {
        err('AXIS_NOT_CREASE', `operation '${op.id}' axisEdge ${op.axisEdge} is not an interior crease`, opPath);
        return;
      }
      if (!edge.faces.includes(op.fixedFace)) {
        err('FIXED_FACE_NOT_ADJACENT',
          `operation '${op.id}' fixedFace ${op.fixedFace} is not adjacent to axisEdge ${op.axisEdge}`,
          opPath);
        return;
      }
      // Flood-fill the moving packet (§4.2): remove the hinge edge and
      // walk from the seed face. Reaching the fixed face (or the anchored
      // root) means a closed loop — an isolated hinge rotation would
      // tear the alternate connection, so reject it.
      const seedFace = edge.faces.find((f) => f !== op.fixedFace);
      const moving = floodFaces(adjacency, seedFace, edge.id);
      if (moving.has(op.fixedFace)) {
        err('CLOSED_LOOP',
          `operation '${op.id}': removing hinge edge ${edge.id} still connects moving face ${seedFace} ` +
          `to fixed face ${op.fixedFace} (closed loop); an isolated hinge cannot fold it — ` +
          'use an offline coupled-motion track instead',
          opPath);
        return;
      }
      if (moving.has(rootFace)) {
        err('ROOT_IN_MOVING_SET',
          `operation '${op.id}' would move the anchored root face ${rootFace}; ` +
          'choose the stationary side as root/fixed or invert the operation',
          opPath);
        return;
      }
      const movingFaces = [...moving].sort((x, y) => x - y);
      if (op.movingFaces !== undefined) {
        const authored = [...op.movingFaces].sort((x, y) => x - y);
        if (JSON.stringify(authored) !== JSON.stringify(movingFaces)) {
          err('MOVING_SET_MISMATCH',
            `operation '${op.id}' movingFaces [${authored}] != flood-filled packet [${movingFaces}]`,
            opPath);
          return;
        }
      }
      operations.push({ ...op, seedFace, movingFaces, easing: op.easing ?? 'smoothstep' });
    });
  });

  // Overlapping operations must be independent (§10): disjoint moving
  // packets and neither anchor inside the other's packet. Anything else
  // is a coupled motion and needs an offline track.
  for (let i = 0; i < operations.length; i++) {
    for (let j = i + 1; j < operations.length; j++) {
      const a = operations[i];
      const b = operations[j];
      const overlap = a.start < b.end - EPS && b.start < a.end - EPS;
      if (!overlap) continue;
      const aMoving = new Set(a.movingFaces);
      const conflict =
        b.movingFaces.some((f) => aMoving.has(f)) ||
        aMoving.has(b.fixedFace) ||
        b.movingFaces.includes(a.fixedFace);
      if (conflict) {
        err('CONFLICTING_OPERATIONS',
          `operations '${a.id}' and '${b.id}' overlap in time but their moving packets/anchors interact; ` +
          'sequence them or author a coupled track',
          'steps');
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function assertValidAsset(asset) {
  const { ok, errors } = validateAsset(asset);
  if (!ok) {
    throw new FoldEngineError(
      `invalid origami asset '${asset?.id}': ` +
        errors.map((e) => `[${e.code}] ${e.message}`).join('; '),
      errors,
    );
  }
  return asset;
}

// -------------------------------------------------------------- compiler

function buildAdjacency(faces, edges) {
  const adjacency = new Map(faces.map((f) => [f.id, []]));
  for (const edge of edges) {
    if (edge.faces?.length !== 2) continue;
    const [f1, f2] = edge.faces;
    if (!adjacency.has(f1) || !adjacency.has(f2)) continue;
    adjacency.get(f1).push({ edgeId: edge.id, neighbor: f2 });
    adjacency.get(f2).push({ edgeId: edge.id, neighbor: f1 });
  }
  for (const list of adjacency.values()) list.sort((x, y) => x.edgeId - y.edgeId);
  return adjacency;
}

/** BFS over face adjacency, optionally with one edge removed (§4.2). */
function floodFaces(adjacency, seedFace, removedEdgeId) {
  const reached = new Set([seedFace]);
  const queue = [seedFace];
  while (queue.length) {
    const face = queue.shift();
    for (const { edgeId, neighbor } of adjacency.get(face) ?? []) {
      if (edgeId === removedEdgeId || reached.has(neighbor)) continue;
      reached.add(neighbor);
      queue.push(neighbor);
    }
  }
  return reached;
}

/** Ear-clipping triangulation of a CCW polygon (vertex ids, uv coords). */
function triangulate(face, vertices) {
  if (face.triangles) return face.triangles.map((t) => [...t]);
  const poly = [...face.verts];
  const triangles = [];
  let guard = poly.length * poly.length + 16;
  while (poly.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < poly.length; i++) {
      const prev = poly[(i + poly.length - 1) % poly.length];
      const curr = poly[i];
      const next = poly[(i + 1) % poly.length];
      const a = vertices[prev];
      const b = vertices[curr];
      const c = vertices[next];
      if (cross2(a, b, c) <= EPS) continue; // reflex or collinear
      const ear = [a, b, c];
      const contains = poly.some(
        (vid) => vid !== prev && vid !== curr && vid !== next &&
          pointStrictlyInPolygon(vertices[vid], ear));
      if (contains) continue;
      triangles.push([prev, curr, next]);
      poly.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (poly.length === 3) triangles.push([...poly]);
  return triangles;
}

function applyOperation(matrices, op, theta, compiled) {
  if (theta === 0) return;
  const edge = compiled.edgeById.get(op.axisEdge);
  const fixedMatrix = matrices.get(op.fixedFace);
  // Axis endpoints from the *current* pose of the stationary side (§4.1);
  // never the rest axis after upstream folds.
  const A = applyMatrix(fixedMatrix, compiled.restPoints[edge.a]);
  const B = applyMatrix(fixedMatrix, compiled.restPoints[edge.b]);
  const H = hingeMatrix(A, normalize3(sub3(B, A)), theta);
  for (const faceId of op.movingFaces) {
    matrices.set(faceId, multiplyMatrices(H, matrices.get(faceId)));
  }
}

const compiledCache = new WeakMap();
const COMPILED = Symbol('fold-engine.compiled');

/**
 * Validate + compile an asset: adjacency, BFS tree parent relations from
 * the root face, flood-filled moving packets per operation, and pose
 * snapshots at every step/operation boundary. Throws FoldEngineError
 * (with .errors) on any validation failure, including closed-loop
 * isolated hinges.
 */
export function compileAsset(asset) {
  if (asset?.[COMPILED]) return asset;
  if (compiledCache.has(asset)) return compiledCache.get(asset);
  assertValidAsset(asset);

  const L = asset.paperSizeM;
  const rootFace = asset.rootFace ?? asset.faces[0].id;
  const faceById = new Map(asset.faces.map((f) => [f.id, f]));
  const edgeById = new Map(asset.edges.map((e) => [e.id, e]));
  const adjacency = buildAdjacency(asset.faces, asset.edges);

  // Tree parent relations: BFS from root over interior edges.
  const parents = new Map([[rootFace, null]]);
  const children = new Map(asset.faces.map((f) => [f.id, []]));
  const treeEdges = new Set();
  const queue = [rootFace];
  while (queue.length) {
    const face = queue.shift();
    for (const { edgeId, neighbor } of adjacency.get(face)) {
      if (parents.has(neighbor)) continue;
      parents.set(neighbor, { parentFace: face, edgeId });
      children.get(face).push(neighbor);
      treeEdges.add(edgeId);
      queue.push(neighbor);
    }
  }
  const nonTreeEdges = asset.edges
    .filter((e) => e.faces.length === 2 && !treeEdges.has(e.id))
    .map((e) => e.id);

  const operations = [];
  asset.steps.forEach((step) => {
    step.operations.forEach((op) => {
      const edge = edgeById.get(op.axisEdge);
      const seedFace = edge.faces.find((f) => f !== op.fixedFace);
      operations.push({
        ...op,
        stepId: step.id,
        seedFace,
        movingFaces: [...floodFaces(adjacency, seedFace, edge.id)].sort((x, y) => x - y),
        easing: op.easing ?? 'smoothstep',
        index: operations.length,
      });
    });
  });

  const compiled = {
    [COMPILED]: true,
    asset,
    id: asset.id,
    paperSizeM: L,
    duration: asset.durationSec,
    rootFace,
    vertices: asset.vertices,
    restPoints: asset.vertices.map(([u, v]) => restPoint(u, v, L)),
    faces: asset.faces.map((f) => ({ ...f, triangles: triangulate(f, asset.vertices) })),
    faceById,
    edgeById,
    adjacency,
    parents,
    children,
    treeEdges,
    nonTreeEdges,
    operations,
    boundaries: [],
    snapshots: [],
  };

  // Snapshots at step starts (§10) and every operation boundary. A
  // snapshot holds the pose from operations *completed* by that time;
  // sample(t) adds the partial angle of still-active operations, so a
  // long operation spanning another boundary is never double-applied.
  const boundarySet = new Set([0, asset.durationSec]);
  for (const step of asset.steps) {
    boundarySet.add(step.start);
    boundarySet.add(step.end);
  }
  for (const op of operations) {
    boundarySet.add(op.start);
    boundarySet.add(op.end);
  }
  compiled.boundaries = [...boundarySet].sort((x, y) => x - y);

  const completionOrder = [...operations].sort(
    (a, b) => a.end - b.end || a.start - b.start || a.index - b.index);
  compiled.snapshots = compiled.boundaries.map((time) => {
    const matrices = new Map(asset.faces.map((f) => [f.id, identityMatrix()]));
    for (const op of completionOrder) {
      if (op.end <= time + EPS) applyOperation(matrices, op, op.angleDeltaRad, compiled);
    }
    return { time, matrices };
  });

  compiledCache.set(asset, compiled);
  return compiled;
}

/** Alias emphasising the hinge-compiler role. */
export const compileHinges = compileAsset;

// --------------------------------------------------------------- sampler

/**
 * Exact pose at time t: Map<faceId, column-major number[16]> mapping
 * rest points to current points. Pure function of t — identical after
 * any seek/reversal sequence (§11). Accepts a raw asset (compiled and
 * cached) or a compiled asset. t is clamped to [0, duration].
 */
export function sample(assetOrCompiled, tSeconds) {
  if (!isFiniteNumber(tSeconds)) {
    throw new FoldEngineError(`invalid sample time: ${tSeconds}`);
  }
  const compiled = compileAsset(assetOrCompiled);
  const t = clamp(tSeconds, 0, compiled.duration);

  let snapshot = compiled.snapshots[0];
  for (const s of compiled.snapshots) {
    if (s.time <= t + EPS) snapshot = s;
    else break;
  }
  const matrices = new Map(
    [...snapshot.matrices].map(([faceId, m]) => [faceId, [...m]]));

  // Active operations are mutually independent (validated), so applying
  // them in authored order is deterministic and order-insensitive.
  const active = compiled.operations
    .filter((op) => op.start <= t && t < op.end - EPS)
    .sort((a, b) => a.start - b.start || a.index - b.index);
  for (const op of active) {
    applyOperation(matrices, op, operationAngleAt(op, t), compiled);
  }
  return matrices;
}

/** World points of a face's verts under a sampled pose. */
export function faceWorldPoints(assetOrCompiled, faceId, matrices) {
  const compiled = compileAsset(assetOrCompiled);
  const face = compiled.faceById.get(faceId);
  if (!face) throw new FoldEngineError(`unknown face ${faceId}`);
  const m = matrices.get(faceId);
  return face.verts.map((vid) => applyMatrix(m, compiled.restPoints[vid]));
}

/**
 * FoldSampler adapter (§11) around sample(): { duration, boundaries,
 * sample(t) -> Map, dispose() }.
 */
export function createSampler(assetOrCompiled) {
  const compiled = compileAsset(assetOrCompiled);
  return {
    duration: compiled.duration,
    boundaries: compiled.boundaries,
    compiled,
    sample: (t) => sample(compiled, t),
    dispose() {},
  };
}

// ------------------------------------------------------------ FoldPlayer

/**
 * Deterministic playback controller (§11). t = 0 flat, t = D folded;
 * spawns folded. Accepts an asset, a compiled asset, or any sampler
 * { duration, sample(t) }. The latest pose is kept on .matrices and
 * pushed to options.onSample(matrices, time) when provided.
 */
export class FoldPlayer {
  constructor(samplerOrAsset, options = {}) {
    this.sampler =
      samplerOrAsset && typeof samplerOrAsset.sample === 'function' &&
      isFiniteNumber(samplerOrAsset.duration)
        ? samplerOrAsset
        : createSampler(samplerOrAsset);
    this.onSample = options.onSample ?? null;
    this.speed = options.speed ?? 1;
    this.#checkSpeed();
    this.time = this.sampler.duration;
    this.target = this.time;
    this.active = false;
    this.matrices = this.#emit();
  }

  #checkSpeed() {
    if (!isFiniteNumber(this.speed) || this.speed <= 0) {
      throw new FoldEngineError(`invalid speed: ${this.speed}`);
    }
  }

  #emit() {
    const matrices = this.sampler.sample(this.time);
    this.matrices = matrices;
    this.onSample?.(matrices, this.time);
    return matrices;
  }

  get duration() {
    return this.sampler.duration;
  }

  seek(t) {
    if (!isFiniteNumber(t)) throw new FoldEngineError(`invalid time: ${t}`);
    this.time = clamp(t, 0, this.sampler.duration);
    this.target = this.time;
    this.active = false;
    this.#emit();
  }

  playTo(t) {
    if (!isFiniteNumber(t)) throw new FoldEngineError(`invalid target: ${t}`);
    this.target = clamp(t, 0, this.sampler.duration);
    this.active = this.target !== this.time;
  }

  pause() {
    this.active = false;
  }

  resume() {
    this.active = this.target !== this.time;
  }

  setSpeed(speed) {
    if (!isFiniteNumber(speed) || speed <= 0) {
      throw new FoldEngineError(`invalid speed: ${speed}`);
    }
    this.speed = speed;
  }

  /**
   * Advance by dt seconds (clamped to [0, 0.05] so a hidden tab never
   * fast-forwards). Returns true on the tick that reaches the target.
   */
  tick(dt) {
    if (!isFiniteNumber(dt)) throw new FoldEngineError(`invalid dt: ${dt}`);
    this.#checkSpeed();
    if (!this.active) return false;
    const d = this.target - this.time;
    const step = Math.min(Math.abs(d), clamp(dt, 0, 0.05) * this.speed);
    this.time = step >= Math.abs(d) ? this.target : this.time + Math.sign(d) * step;
    this.#emit();
    if (this.time === this.target) {
      this.active = false;
      return true;
    }
    return false;
  }

  unfold() {
    this.playTo(0);
  }

  refold() {
    this.playTo(this.sampler.duration);
  }

  /** Segment-step to the nearest boundary in direction (+1 / -1). */
  stepToBoundary(direction) {
    const boundaries = this.sampler.boundaries;
    if (!boundaries?.length) return false;
    const eps = 1e-9;
    const next = direction > 0
      ? boundaries.find((b) => b > this.time + eps)
      : [...boundaries].reverse().find((b) => b < this.time - eps);
    if (next === undefined) return false;
    this.playTo(next);
    return true;
  }

  dispose() {
    this.active = false;
    this.sampler.dispose?.();
  }
}

// ------------------------------------------------------- §5 fixtures

/**
 * Blueprint §5 exact fixture: 0.30 m square, three panels, left flap
 * +80° over 0–0.8 s, right flap −65° over 0.8–1.6 s, center fixed.
 * Face ids: L=0, C=1 (root), R=2. Crease edges E_L=1 (1->5),
 * E_R=5 (2->6); both axes point −Z in world at rest.
 */
export const FIXTURE = {
  schemaVersion: 1,
  id: 'fixture-two-crease',
  label: '§5 two-crease three-panel fixture',
  paperSizeM: 0.30,
  durationSec: 1.6,
  backend: 'analytic',
  vertices: [
    [0, 0], [1 / 3, 0], [2 / 3, 0], [1, 0],
    [0, 1], [1 / 3, 1], [2 / 3, 1], [1, 1],
  ],
  faces: [
    { id: 0, label: 'L', verts: [0, 1, 5, 4] },
    { id: 1, label: 'C', verts: [1, 2, 6, 5] },
    { id: 2, label: 'R', verts: [2, 3, 7, 6] },
  ],
  edges: [
    { id: 0, a: 0, b: 1, faces: [0], kind: 'boundary' },
    { id: 1, a: 1, b: 5, faces: [0, 1], kind: 'crease' },
    { id: 2, a: 4, b: 5, faces: [0], kind: 'boundary' },
    { id: 3, a: 0, b: 4, faces: [0], kind: 'boundary' },
    { id: 4, a: 1, b: 2, faces: [1], kind: 'boundary' },
    { id: 5, a: 2, b: 6, faces: [1, 2], kind: 'crease' },
    { id: 6, a: 5, b: 6, faces: [1], kind: 'boundary' },
    { id: 7, a: 2, b: 3, faces: [2], kind: 'boundary' },
    { id: 8, a: 3, b: 7, faces: [2], kind: 'boundary' },
    { id: 9, a: 6, b: 7, faces: [2], kind: 'boundary' },
  ],
  rootFace: 1,
  steps: [
    {
      id: 'lift-left', name: 'Lift left', start: 0, end: 0.8,
      operations: [{
        id: 'lift-left', start: 0, end: 0.8,
        fixedFace: 1, axisEdge: 1, movingFaces: [0],
        angleDeltaRad: rad(80), easing: 'smoothstep',
      }],
    },
    {
      id: 'lift-right', name: 'Lift right', start: 0.8, end: 1.6,
      operations: [{
        id: 'lift-right', start: 0.8, end: 1.6,
        fixedFace: 1, axisEdge: 5, movingFaces: [2],
        angleDeltaRad: rad(-65), easing: 'smoothstep',
      }],
    },
  ],
  contentId: 'fixture-letter',
  innerMaterial: 'paper-inner',
  outerMaterial: 'paper-outer',
  licenseRef: 'blueprint-§5-fixture',
};

export const FIXTURE_FACE_IDS = { L: 0, C: 1, R: 2 };

/**
 * 180° stack fixture (§5/§14): 0.30 m square split in half, right half
 * folds −180° about the center crease to lie exactly on the left half.
 * Face ids: L=0 (root), R=1. Duration 1 s.
 */
export const STACK_FIXTURE = {
  schemaVersion: 1,
  id: 'fixture-180-stack',
  label: '180-degree stack fixture',
  paperSizeM: 0.30,
  durationSec: 1,
  backend: 'analytic',
  vertices: [
    [0, 0], [0.5, 0], [1, 0],
    [0, 1], [0.5, 1], [1, 1],
  ],
  faces: [
    { id: 0, label: 'L', verts: [0, 1, 4, 3] },
    { id: 1, label: 'R', verts: [1, 2, 5, 4] },
  ],
  edges: [
    { id: 0, a: 0, b: 1, faces: [0], kind: 'boundary' },
    { id: 1, a: 1, b: 4, faces: [0, 1], kind: 'crease' },
    { id: 2, a: 3, b: 4, faces: [0], kind: 'boundary' },
    { id: 3, a: 0, b: 3, faces: [0], kind: 'boundary' },
    { id: 4, a: 1, b: 2, faces: [1], kind: 'boundary' },
    { id: 5, a: 2, b: 5, faces: [1], kind: 'boundary' },
    { id: 6, a: 4, b: 5, faces: [1], kind: 'boundary' },
  ],
  rootFace: 0,
  steps: [{
    id: 'fold-in-half', name: 'Fold in half', start: 0, end: 1,
    operations: [{
      id: 'fold-in-half', start: 0, end: 1,
      fixedFace: 0, axisEdge: 1, movingFaces: [1],
      angleDeltaRad: rad(-180), easing: 'smoothstep',
    }],
  }],
  contentId: 'stack-fixture-letter',
  innerMaterial: 'paper-inner',
  outerMaterial: 'paper-outer',
  licenseRef: 'blueprint-§5-fixture',
};
