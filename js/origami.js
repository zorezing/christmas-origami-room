// origami.js — Christmas Paper Room, workstream 3 (ORIGAMI)
//
// Contract (blueprint §6.3): one canonical scalar t per animal.
//   t = 1  fully folded animal
//   t = 0  flat sheet with the handwritten note readable
// setFold(t) only *samples* the pose: it is deterministic and reversible,
// so the caller (main) owns the t animation and may pause / reverse from
// the current t at any moment. No tweens live in here.
//
// Imports assume an import map providing "three" and "three/addons/".
// The dog GLB is fetched from "models/origami-dog.glb" relative to the page.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---------------------------------------------------------------- content --

export const ANIMALS = [
  {
    id: 'dog',
    label: 'Paper Dog',
    color: '#f3e5cf',
    content: {
      title: 'for you, always',
      paragraphs: [
        'i love you',
        'more than firelight, more than first snow, more than every quiet evening we have ever shared. thank you for being my favourite place to come home to.',
      ],
      signature: '— yours, always',
    },
    tablePose: { position: [0.28, 0.775, -0.05], rotationY: -0.45, scale: 0.30 },
  },
  {
    id: 'fox',
    label: 'Paper Fox',
    color: '#e07b39',
    content: {
      title: 'a little wild luck',
      paragraphs: [
        'they say a fox folded on christmas eve carries luck for the whole year. so here is yours — may it follow you into every room.',
        'you make ordinary days feel like magic.',
      ],
      signature: '— with a wink',
    },
    tablePose: { position: [-0.25, 0.775, -0.18], rotationY: -0.35, scale: 0.30 },
  },
  {
    id: 'crane',
    label: 'Paper Crane',
    color: '#f7f3ea',
    content: {
      title: 'a wish, folded small',
      paragraphs: [
        'one crane is not a thousand, but it was folded slowly, and every crease was a thought of you.',
        'may every wish you whisper find its way home.',
      ],
      signature: '— on quiet wings',
    },
    tablePose: { position: [-0.55, 0.775, 0.28], rotationY: -0.20, scale: 0.32 },
  },
  {
    id: 'duck',
    label: 'Paper Duck',
    color: '#f2c94c',
    content: {
      title: 'for rainy days',
      paragraphs: [
        'for the grey days and the puddle days and the days the sky forgets how to be kind — keep this little duck somewhere you can see it.',
        "i'd splash through every puddle just to walk beside you.",
      ],
      signature: '— your fellow puddle-jumper',
    },
    tablePose: { position: [-0.05, 0.775, 0.38], rotationY: -0.50, scale: 0.34 },
  },
];

// ---------------------------------------------------------------- helpers --

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };

// Progress of one hinge window. Window is [hi, lo] in t-space (hi > lo):
// p = 0 while t >= hi (still folded), p = 1 once t <= lo (fully opened).
function windowProgress(t, hi, lo) {
  if (hi === lo) return t <= lo ? 1 : 0;
  return smooth((hi - t) / (hi - lo));
}

// Crossfade schedule shared by every animal: panels are fully opaque down
// to t = 0.20 and gone by t = 0.02; the note sheet is fully opaque at
// t = 0 and gone by t = 0.16. At t = 0 there is no ghost panel over text.
const panelOpacityAt = (t) => smooth((t - 0.02) / 0.18);
const sheetOpacityAt = (t) => 1 - smooth(t / 0.16);

function paperMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.85,
    metalness: 0,
    envMapIntensity: 0.55, // slight sheen feel without gloss
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ------------------------------------------------------------- note sheet --

const SHEET_SIZE = 0.52; // local units; main scales the group for inspect

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawHeart(ctx, cx, cy, size, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 32, size / 32);
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.bezierCurveTo(-18, -4, -10, -18, 0, -8);
  ctx.bezierCurveTo(10, -18, 18, -4, 0, 10);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function makeSheetTexture(def) {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(def.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));

  // Cream paper with a soft warm vignette and quiet fibre speckle.
  ctx.fillStyle = '#fbf3df';
  ctx.fillRect(0, 0, S, S);
  const grad = ctx.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75);
  grad.addColorStop(0, 'rgba(255,252,240,0.55)');
  grad.addColorStop(1, 'rgba(214,182,130,0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(190,160,110,0.10)' : 'rgba(255,255,250,0.12)';
    ctx.fillRect(rand() * S, rand() * S, 1.6, 1.6);
  }

  // Crease pattern: border, thirds, both diagonals, centre cross.
  ctx.strokeStyle = 'rgba(150,118,78,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, S - 72, S - 72);
  ctx.strokeStyle = 'rgba(150,118,78,0.28)';
  ctx.setLineDash([10, 8]);
  const crease = (x1, y1, x2, y2) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };
  crease(S / 3, 36, S / 3, S - 36);
  crease((2 * S) / 3, 36, (2 * S) / 3, S - 36);
  crease(36, S / 3, S - 36, S / 3);
  crease(36, (2 * S) / 3, S - 36, (2 * S) / 3);
  crease(36, 36, S - 36, S - 36);
  crease(S - 36, 36, 36, S - 36);
  ctx.setLineDash([]);

  // Handwritten-style note. A short paragraph is the hidden line and is
  // set large (this is how the dog's "i love you" gets its prominence).
  const ink = '#4a3421';
  const hand = '"Segoe Script","Bradley Hand","Comic Sans MS","Chalkboard SE",cursive';
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = `600 62px ${hand}`;
  ctx.fillText(def.content.title, S / 2, 128);
  drawHeart(ctx, S / 2, 196, 34, '#c2503e');

  let y = 272;
  for (const para of def.content.paragraphs) {
    const isHiddenLine = para.length <= 64;
    ctx.font = isHiddenLine ? `700 76px ${hand}` : `44px ${hand}`;
    const lines = wrapText(ctx, para, 800);
    const lh = isHiddenLine ? 92 : 60;
    for (const line of lines) {
      ctx.fillText(line, S / 2, y);
      y += lh;
    }
    y += isHiddenLine ? 26 : 34;
  }

  ctx.font = `italic 48px ${hand}`;
  ctx.fillText(def.content.signature, S / 2, Math.min(y + 30, S - 110));
  drawHeart(ctx, S - 120, S - 116, 30, 'rgba(194,80,62,0.8)');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Square sheet facing +Z, centred horizontally on the animal origin with
// its bottom edge resting at the origin plane (y = 0). A plain cream back
// plane sits just behind it so the note is never seen mirrored.
function buildSheet(def) {
  const group = new THREE.Group();
  group.name = `${def.id}_sheet`;

  const frontMat = new THREE.MeshStandardMaterial({
    map: makeSheetTexture(def),
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.35,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_SIZE, SHEET_SIZE), frontMat);
  front.position.set(0, SHEET_SIZE / 2, 0.012);
  front.renderOrder = 10;

  const backMat = paperMaterial(0xf6ead2);
  backMat.side = THREE.FrontSide;
  backMat.opacity = 0;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_SIZE, SHEET_SIZE), backMat);
  back.position.set(0, SHEET_SIZE / 2, 0.010);
  back.rotation.y = Math.PI;
  back.renderOrder = 9;

  group.add(front, back);
  group.visible = false;
  return { group, materials: [frontMat, backMat], meshes: [front, back] };
}

// ------------------------------------------------- hinge-panel construction --
// Panels are thin prisms extruded from absolute side profiles (XY plane,
// animal facing +X, base at y = 0, local height ~0.55). Each panel gets
// its own pivot Group on its crease; panels may parent to another panel
// (ears/cheek/beak ride on the head, head rides on the neck, ...).

const PANEL_THICKNESS = 0.014;

function prismGeometry(points, pivot, thickness) {
  // Normalise winding to CCW so front/back normals are predictable.
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area += x1 * y2 - x2 * y1;
  }
  const pts = (area < 0 ? [...points].reverse() : points)
    .map(([x, y]) => new THREE.Vector2(x - pivot[0], y - pivot[1]));

  // Proper concave triangulation (earcut) — never a fan.
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const hz = thickness / 2;
  const pos = [];
  const push = (p, z) => pos.push(p.x, p.y, z);

  for (const tri of tris) {
    // front (+Z)
    push(pts[tri[0]], hz); push(pts[tri[1]], hz); push(pts[tri[2]], hz);
    // back (-Z), reversed
    push(pts[tri[0]], -hz); push(pts[tri[2]], -hz); push(pts[tri[1]], -hz);
  }
  // Side walls around the outline.
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    push(a, hz); push(b, hz); push(b, -hz);
    push(a, hz); push(b, -hz); push(a, -hz);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals(); // non-indexed => flat facet normals
  return geo;
}

function outlineGeometry(points, pivot, z) {
  const pos = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    pos.push(a[0] - pivot[0], a[1] - pivot[1], z, b[0] - pivot[0], b[1] - pivot[1], z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return geo;
}

// Panel def fields: name, pts (absolute), pivot [x,y], z (layer offset),
// shade (multiplier on animal colour) or color (explicit), window [hi,lo],
// angle (radians of Z rotation at full open), parent (panel name),
// details: [{x,y,r,color}] small discs (eyes) riding on this panel.
function buildPanels(def, panelDefs) {
  const inner = new THREE.Group();
  inner.name = `${def.id}_panels`;
  const base = new THREE.Color(def.color);
  const pivots = new Map();
  const hinges = [];
  const fadeMats = []; // {mat, baseOpacity}
  const shadowMeshes = [];

  for (const pd of panelDefs) {
    const pivot = new THREE.Group();
    pivot.name = `${def.id}_${pd.name}`;
    const parentDef = pd.parent ? panelDefs.find((p) => p.name === pd.parent) : null;
    if (parentDef) {
      pivot.position.set(
        pd.pivot[0] - parentDef.pivot[0],
        pd.pivot[1] - parentDef.pivot[1],
        (pd.z || 0) - (parentDef.z || 0),
      );
      pivots.get(pd.parent).add(pivot);
    } else {
      pivot.position.set(pd.pivot[0], pd.pivot[1], pd.z || 0);
      inner.add(pivot);
    }
    pivots.set(pd.name, pivot);

    const color = pd.color
      ? new THREE.Color(pd.color)
      : base.clone().multiplyScalar(pd.shade ?? 1);
    const mat = paperMaterial(color);
    fadeMats.push({ mat, baseOpacity: 1 });

    const mesh = new THREE.Mesh(prismGeometry(pd.pts, pd.pivot, PANEL_THICKNESS), mat);
    mesh.castShadow = true;
    mesh.renderOrder = 2;
    pivot.add(mesh);
    shadowMeshes.push(mesh);

    // Subtle crease / cut-edge line on the front face.
    const lineMat = new THREE.LineBasicMaterial({
      color: color.clone().multiplyScalar(0.55),
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    fadeMats.push({ mat: lineMat, baseOpacity: 0.35 });
    const line = new THREE.LineSegments(
      outlineGeometry(pd.pts, pd.pivot, PANEL_THICKNESS / 2 + 0.0012), lineMat);
    line.renderOrder = 3;
    pivot.add(line);

    for (const d of pd.details || []) {
      const dMat = paperMaterial(d.color);
      fadeMats.push({ mat: dMat, baseOpacity: 1 });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(d.r, 20), dMat);
      disc.position.set(d.x - pd.pivot[0], d.y - pd.pivot[1], PANEL_THICKNESS / 2 + 0.0025);
      disc.renderOrder = 4;
      pivot.add(disc);
      shadowMeshes.push(disc);
    }

    hinges.push({ pivot, window: pd.window, angle: pd.angle, baseZ: pivot.position.z });
  }

  return { inner, hinges, fadeMats, shadowMeshes };
}

// ------------------------------------------------------- animal silhouettes --

const FOX_PANELS = [
  { name: 'tail', z: -0.035, shade: 0.78, window: [0.58, 0.34], angle: 0.85,
    pivot: [-0.10, 0.06],
    pts: [[-0.10, 0.02], [-0.30, 0.06], [-0.34, 0.28], [-0.24, 0.44], [-0.12, 0.30], [-0.08, 0.14]] },
  { name: 'tailTip', parent: 'tail', z: -0.028, color: '#f6ead2', window: [0.66, 0.44], angle: 0.45,
    pivot: [-0.20, 0.32],
    pts: [[-0.24, 0.44], [-0.34, 0.28], [-0.26, 0.23], [-0.15, 0.33]] },
  { name: 'body', z: 0, shade: 1.0, window: [0.32, 0.10], angle: -0.18,
    pivot: [0, 0.02],
    pts: [[-0.16, 0], [0.10, 0], [0.14, 0.10], [0.10, 0.30], [0.02, 0.38], [-0.10, 0.36], [-0.18, 0.20]] },
  { name: 'chest', z: 0.028, color: '#f6ead2', window: [0.45, 0.22], angle: -0.70,
    pivot: [0.05, 0.34],
    pts: [[0.02, 0.36], [0.13, 0.30], [0.15, 0.12], [0.08, 0.02], [0.0, 0.10]] },
  { name: 'frontLeg', z: 0.042, shade: 0.82, window: [0.38, 0.16], angle: 1.25,
    pivot: [0.085, 0.16],
    pts: [[0.06, 0.16], [0.11, 0.16], [0.12, 0], [0.05, 0]] },
  { name: 'head', z: 0.015, shade: 1.05, window: [0.86, 0.60], angle: -0.75,
    pivot: [0.04, 0.38],
    pts: [[-0.06, 0.36], [0.02, 0.50], [0.10, 0.52], [0.16, 0.46], [0.26, 0.42], [0.17, 0.38], [0.10, 0.34], [0.0, 0.33]],
    details: [{ x: 0.11, y: 0.455, r: 0.013, color: '#2b1c10' },
              { x: 0.245, y: 0.422, r: 0.012, color: '#2b1c10' }] },
  { name: 'earFar', parent: 'head', z: -0.02, shade: 0.75, window: [1.0, 0.88], angle: 2.2,
    pivot: [0.01, 0.49],
    pts: [[-0.04, 0.48], [0.0, 0.64], [0.06, 0.50]] },
  { name: 'earNear', parent: 'head', z: 0.035, shade: 1.0, window: [1.0, 0.86], angle: -2.0,
    pivot: [0.08, 0.50],
    pts: [[0.03, 0.50], [0.09, 0.66], [0.13, 0.50]] },
  { name: 'cheek', parent: 'head', z: 0.045, color: '#f6ead2', window: [0.70, 0.48], angle: -0.50,
    pivot: [0.06, 0.40],
    pts: [[0.08, 0.44], [0.20, 0.415], [0.12, 0.35], [0.04, 0.38]] },
];

const CRANE_PANELS = [
  { name: 'tail', z: -0.02, shade: 0.88, window: [0.58, 0.34], angle: 0.85,
    pivot: [-0.17, 0.24],
    pts: [[-0.16, 0.20], [-0.38, 0.34], [-0.40, 0.39], [-0.18, 0.28]] },
  { name: 'legFar', z: -0.025, shade: 0.8, window: [0.40, 0.18], angle: -0.9,
    pivot: [-0.03, 0.12],
    pts: [[-0.045, 0.12], [-0.015, 0.12], [-0.01, 0], [-0.04, 0]] },
  { name: 'legNear', z: 0.025, shade: 0.92, window: [0.40, 0.18], angle: 0.9,
    pivot: [0.03, 0.12],
    pts: [[0.015, 0.12], [0.045, 0.12], [0.05, 0], [0.02, 0]] },
  { name: 'body', z: 0, shade: 1.0, window: [0.32, 0.10], angle: 0.15,
    pivot: [0, 0.14],
    pts: [[-0.20, 0.16], [-0.05, 0.26], [0.14, 0.26], [0.20, 0.18], [0.10, 0.10], [-0.10, 0.09]] },
  { name: 'wingFar', z: -0.04, shade: 0.82, window: [0.72, 0.46], angle: 1.10,
    pivot: [0.0, 0.22],
    pts: [[-0.12, 0.24], [0.02, 0.52], [0.16, 0.26], [0.02, 0.20]] },
  { name: 'wingNear', z: 0.04, shade: 1.04, window: [0.80, 0.52], angle: -1.15,
    pivot: [0.04, 0.21],
    pts: [[-0.08, 0.22], [0.08, 0.56], [0.20, 0.24], [0.04, 0.18]] },
  { name: 'neck', z: 0.015, shade: 0.97, window: [0.86, 0.60], angle: -0.65,
    pivot: [0.18, 0.20],
    pts: [[0.14, 0.20], [0.20, 0.34], [0.24, 0.46], [0.30, 0.46], [0.26, 0.32], [0.22, 0.18]] },
  { name: 'head', parent: 'neck', z: 0.02, shade: 1.02, window: [1.0, 0.84], angle: -0.80,
    pivot: [0.27, 0.45],
    pts: [[0.24, 0.44], [0.32, 0.50], [0.38, 0.47], [0.50, 0.44], [0.37, 0.425], [0.30, 0.42]],
    details: [{ x: 0.335, y: 0.465, r: 0.010, color: '#2b1c10' }] },
  { name: 'beak', parent: 'head', z: 0.032, color: '#d98a3d', window: [1.0, 0.88], angle: -0.40,
    pivot: [0.37, 0.445],
    pts: [[0.36, 0.475], [0.51, 0.44], [0.36, 0.42]] },
];

const DUCK_PANELS = [
  { name: 'tail', z: -0.02, shade: 0.9, window: [0.58, 0.34], angle: 0.90,
    pivot: [-0.18, 0.17],
    pts: [[-0.20, 0.14], [-0.32, 0.26], [-0.28, 0.30], [-0.14, 0.22]] },
  { name: 'body', z: 0, shade: 1.0, window: [0.32, 0.10], angle: -0.12,
    pivot: [0, 0.06],
    pts: [[-0.22, 0.08], [-0.18, 0.20], [-0.02, 0.26], [0.16, 0.24], [0.22, 0.14], [0.14, 0.04], [-0.08, 0.02]] },
  { name: 'wingFar', z: -0.04, shade: 0.8, window: [0.66, 0.40], angle: 0.90,
    pivot: [-0.10, 0.19],
    pts: [[-0.16, 0.21], [0.0, 0.25], [0.10, 0.15], [-0.02, 0.09], [-0.14, 0.11]] },
  { name: 'breast', z: 0.03, color: '#fbf0d2', window: [0.48, 0.26], angle: -0.60,
    pivot: [0.10, 0.22],
    pts: [[0.10, 0.24], [0.20, 0.18], [0.16, 0.06], [0.06, 0.08]] },
  { name: 'wingNear', z: 0.042, shade: 0.86, window: [0.72, 0.44], angle: 1.25,
    pivot: [-0.12, 0.18],
    pts: [[-0.14, 0.20], [0.02, 0.24], [0.12, 0.14], [0.0, 0.08], [-0.12, 0.10]] },
  { name: 'head', z: 0.015, shade: 1.05, window: [0.86, 0.60], angle: -0.70,
    pivot: [0.16, 0.24],
    pts: [[0.12, 0.22], [0.13, 0.34], [0.17, 0.43], [0.25, 0.455], [0.305, 0.40],
          [0.30, 0.32], [0.24, 0.26], [0.20, 0.20]],
    details: [{ x: 0.245, y: 0.39, r: 0.013, color: '#2b1c10' }] },
  { name: 'beak', parent: 'head', z: 0.03, color: '#e8862e', window: [1.0, 0.86], angle: -0.55,
    pivot: [0.28, 0.355],
    pts: [[0.27, 0.39], [0.40, 0.355], [0.39, 0.32], [0.27, 0.325]] },
];

// Fallback only if the dog GLB cannot be fetched, so the room never breaks.
const DOG_FALLBACK_PANELS = [
  { name: 'tail', z: -0.03, shade: 0.88, window: [0.58, 0.34], angle: 0.9,
    pivot: [-0.15, 0.08],
    pts: [[-0.14, 0.04], [-0.28, 0.14], [-0.30, 0.26], [-0.16, 0.18]] },
  { name: 'body', z: 0, shade: 1.0, window: [0.32, 0.10], angle: -0.15,
    pivot: [0, 0.02],
    pts: [[-0.17, 0], [0.11, 0], [0.15, 0.12], [0.10, 0.32], [0.0, 0.40], [-0.12, 0.36], [-0.19, 0.18]] },
  { name: 'frontLeg', z: 0.04, shade: 0.9, window: [0.32, 0.10], angle: 1.45,
    pivot: [0.09, 0.18],
    pts: [[0.06, 0.18], [0.115, 0.18], [0.12, 0], [0.05, 0]] },
  { name: 'head', z: 0.015, shade: 1.03, window: [0.86, 0.60], angle: -0.85,
    pivot: [0.04, 0.40],
    pts: [[-0.05, 0.38], [0.0, 0.52], [0.10, 0.55], [0.17, 0.49], [0.27, 0.45], [0.18, 0.40], [0.09, 0.36], [0.0, 0.35]],
    details: [{ x: 0.12, y: 0.485, r: 0.013, color: '#2b1c10' },
              { x: 0.255, y: 0.452, r: 0.012, color: '#2b1c10' }] },
  { name: 'earNear', parent: 'head', z: 0.035, shade: 0.82, window: [1.0, 0.88], angle: -2.0,
    pivot: [0.03, 0.53],
    pts: [[-0.01, 0.54], [0.07, 0.55], [0.06, 0.38], [0.0, 0.36]] },
];

const PANEL_DEFS = { fox: FOX_PANELS, crane: CRANE_PANELS, duck: DUCK_PANELS };

// -------------------------------------------------------------------- dog --

let dogTemplate = null; // loaded GLB scene, cloned per instance

async function loadDogTemplate(onProgress) {
  if (dogTemplate) return dogTemplate;
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync('models/origami-dog.glb', (ev) => {
    if (onProgress && ev.total > 0) onProgress(0.7 * (ev.loaded / ev.total));
  });
  dogTemplate = gltf.scene;
  return dogTemplate;
}

// Hinge windows per spec, matched by node-name pattern (the GLB ships
// Paper_Ear_L / Paper_Ear_R / Paper_Head / Paper_Tail / Paper_FrontLeg).
const DOG_HINGES = [
  { match: /Ear_L/i, window: [1.0, 0.88], angle: 2.4 },
  { match: /Ear_R/i, window: [1.0, 0.88], angle: 2.0 },
  { match: /Head/i, window: [0.86, 0.60], angle: -0.85 },
  { match: /Tail/i, window: [0.58, 0.34], angle: 1.9 },
  { match: /FrontLeg|Leg/i, window: [0.32, 0.10], angle: 1.45 },
];

function buildDogInstance(def) {
  if (!dogTemplate) {
    const built = buildPanels(def, DOG_FALLBACK_PANELS);
    return { ...built, isFallback: true };
  }
  const inner = dogTemplate.clone(true);
  inner.name = 'dog_glb';

  // Plain paper only: the GLB's Paper_Inner_Note texture tiles and must
  // never show on the folded animal — the note lives on the flat sheet.
  const outerMat = paperMaterial(0xf3e5cf);
  const innerMat = paperMaterial(0xf8efdb); // cream, no map
  const eyeMat = paperMaterial(0x2b1c10);
  const fadeMats = [outerMat, innerMat, eyeMat].map((mat) => ({ mat, baseOpacity: 1 }));
  const shadowMeshes = [];

  inner.traverse((obj) => {
    if (!obj.isMesh) return;
    const pick = (m) => {
      const name = (m && m.name) || '';
      if (/Eye/i.test(name)) return eyeMat;
      if (/Inner/i.test(name)) return innerMat;
      return outerMat;
    };
    obj.material = Array.isArray(obj.material) ? obj.material.map(pick) : pick(obj.material);
    obj.castShadow = true;
    obj.renderOrder = 2;
    shadowMeshes.push(obj);
  });

  const hinges = [];
  inner.traverse((obj) => {
    const spec = DOG_HINGES.find((h) => h.match.test(obj.name));
    if (spec && !hinges.some((h) => h.pivot === obj)) {
      hinges.push({
        pivot: obj,
        window: spec.window,
        angle: spec.angle,
        baseRotZ: obj.rotation.z, // preserve authored base rotation
        baseZ: obj.position.z,
      });
    }
  });

  return { inner, hinges, fadeMats, shadowMeshes, isFallback: false };
}

// ------------------------------------------------------------- assembling --

function buildAnimalInstance(def) {
  const built = def.id === 'dog'
    ? buildDogInstance(def)
    : buildPanels(def, PANEL_DEFS[def.id]);
  const sheet = buildSheet(def);

  const group = new THREE.Group();
  group.name = `origami_${def.id}`;
  group.add(built.inner, sheet.group);

  // Invisible pick proxy. visible=false would drop it from raycasts in
  // some three versions, so it renders nothing via colorWrite/opacity
  // instead and stays raycastable.
  const pickProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.72, 0.4),
    new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
    }),
  );
  pickProxy.name = `${def.id}_pickProxy`;
  pickProxy.position.set(0, 0.32, 0);
  pickProxy.userData.animalId = def.id;
  group.add(pickProxy);

  const instance = { id: def.id, def, group, pickProxy, foldedT: 1, setFold: null };

  instance.setFold = (tRaw) => {
    const t = clamp01(tRaw);
    instance.foldedT = t;
    group.userData.foldedT = t;

    for (const h of built.hinges) {
      const p = windowProgress(t, h.window[0], h.window[1]);
      h.pivot.rotation.z = (h.baseRotZ || 0) + h.angle * p;
      // Layers settle toward one plane as the animal opens.
      if (h.baseZ !== undefined && def.id !== 'dog') {
        h.pivot.position.z = h.baseZ * (1 - 0.7 * p);
      }
    }

    const pOp = panelOpacityAt(t);
    for (const { mat, baseOpacity } of built.fadeMats) mat.opacity = baseOpacity * pOp;
    built.inner.visible = pOp > 0.001;
    const cast = pOp > 0.5;
    for (const m of built.shadowMeshes) m.castShadow = cast;

    const sOp = sheetOpacityAt(t);
    sheet.group.visible = sOp > 0.001;
    for (const mat of sheet.materials) mat.opacity = sOp;
    for (const m of sheet.meshes) m.castShadow = sOp > 0.5;
    // Sheet settles upright as it arrives; slight tilt while emerging.
    sheet.group.rotation.x = -0.22 * (1 - sOp);
    sheet.group.position.z = 0.03 * sOp; // in front of fading panels
  };

  group.setFold = instance.setFold;
  instance.setFold(1);
  return instance;
}

// ------------------------------------------------------------------- API --

/**
 * Load/build all four animals, place them on the table, add to `scene`.
 * onProgress(fraction 0..1) is called as work completes.
 * Returns a Map id -> { id, def, group, pickProxy, setFold(t), foldedT }.
 */
export async function loadAnimals(scene, onProgress) {
  try {
    await loadDogTemplate(onProgress);
  } catch (err) {
    // Room must not break if the GLB path is wrong: fall back to a
    // hinge-panel dog and make the failure loud in the console.
    console.error('[origami] dog GLB failed to load, using panel fallback:', err);
    dogTemplate = null;
  }
  if (onProgress) onProgress(0.75);

  const animals = new Map();
  ANIMALS.forEach((def, i) => {
    const instance = buildAnimalInstance(def);
    const { position, rotationY, scale } = def.tablePose;
    instance.group.position.set(position[0], position[1], position[2]);
    instance.group.rotation.y = rotationY;
    instance.group.scale.setScalar(scale);
    scene.add(instance.group);
    animals.set(def.id, instance);
    if (onProgress) onProgress(0.75 + 0.25 * ((i + 1) / ANIMALS.length));
  });
  return animals;
}

/**
 * Fresh, independently-fading copy for the inspect scene.
 * Dog clones the loaded GLB template; others rebuild their panels.
 * Returns the group, with group.setFold(t) and group.foldedT attached.
 * Caller positions/scales it (sheet is SHEET_SIZE local units).
 */
export function makeInspectClone(animal) {
  const def = animal.def || ANIMALS.find((a) => a.id === animal.id);
  const instance = buildAnimalInstance(def);
  instance.group.userData.animalId = def.id;
  instance.group.userData.inspectInstance = instance;
  return instance.group;
}
