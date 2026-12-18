// paper.js — paper material/mesh for the origami rebuild (Workstream 3).
//
// One physical sheet, two culled render surfaces. The SAME geometry is used
// folded and flat: folding only changes per-face rigid matrices fed to
// update(); UVs are permanent paper-space coordinates and never change.
// No material swapping, no fading, no alpha — ever. See PAPER.md.
//
// Conventions (blueprint §3):
//   Sheet coords (u,v) in [0,1]^2, origin lower-left as viewed from the
//   inner/message side. Rest mapping p(u,v) = (L(u-0.5), 0, L(0.5-v)),
//   L = asset.paperSizeM. A triangle CCW in (u,v) has inner normal +Y:
//     (0,0),(1,0),(0,1) -> p = (-L/2,0,L/2),(L/2,0,L/2),(-L/2,0,-L/2)
//     e1=(L,0,0), e2=(0,0,-L), e1 x e2 = (0,L^2,0)  => +Y.  ✓
//   Inner surface keeps that winding (FrontSide, visible from above at
//   rest); outer surface uses reversed winding (FrontSide, visible from
//   below). Both opaque MeshStandardMaterial.
//
// Texture orientation (blueprint §9.2), verified:
//   CanvasTexture default flipY=true  =>  canvas pixel (x,y) maps to
//   UV (x/W, 1-y/H). Canvas top row (y=0) -> v=1 -> z=-L/2 (far edge when
//   viewed from above with +X right and -Z up-screen). Canvas right
//   (x=W) -> u=1 -> x=+L/2 (right). So text drawn normally on the canvas
//   reads upright and non-mirrored from above the inner side, with the
//   top of the text toward -Z. Crease endpoints (u,v) are drawn at
//   canvas (u*W, (1-v)*H) so marks land on the physical creases.
//
// Render-only offsets (blueprint §8.1 — never alter ideal geometry):
//   * Half-thickness: inner surface at +h/2 along the face's inner
//     normal, outer at -h/2 (h = 0.12 mm default), joined at boundary
//     edges by a thin cream edge strip.
//   * Layer offset: face of rank i (order in asset.faces) is shifted
//     along its OUTER normal by i*step, step = min(30 µm, 0.36 mm/(n-1)),
//     so total spread <= 0.36 mm < 0.4 mm. For the common 180° flap-over-
//     base stack (flap later in asset.faces), the flap's outer normal
//     points away from the base, lifting it clear instead of z-fighting.
//     See PAPER.md for the alternating-stack limitation.

export const PAPER_DEFAULTS = Object.freeze({
  textureSize: 1024,
  thicknessM: 0.00012, // 0.12 mm visual paper thickness
  layerSpreadMaxM: 0.00036, // total layer-offset spread cap (<= 0.4 mm)
  layerStepMaxM: 0.00003, // per-rank step cap for few-face sheets
  innerColor: '#fffaf0', // near-white cream: max contrast under the ink
  outerColor: '#e8e0cc',
  edgeColor: '#efe6d0',
  inkColor: '#120a05', // near-black brown (was pale indigo #33304e)
  roughnessInner: 1.0, // fully matte: no specular sheen over the ink (see innerMat)
  // Linear diffuse scale for the inner sheet. NOT a tint: it caps the
  // sheet's HDR luminance below the bloom high-pass threshold (0.88 in
  // lighting.js). Unscaled, the cream paper renders at HDR luminance
  // ~2.0-2.5 under the pendant+spot, so the whole sheet is a bloom
  // emitter and additive warm bloom floods the glyphs (measured ink
  // rgb(226,195,155), contrast 1.55:1, despite near-black texture ink).
  // At 0.30 the paper sits at ~0.6-0.75 HDR — under the threshold with
  // margin for the pendant hotspot and fire flicker — emits no bloom,
  // and still reads warm cream after ACES (measured paper
  // rgb(231,204,168), ink rgb(3,0,0), contrast 13.6:1). Do not raise
  // toward 0.35+: 0.35 is already near the cliff, 0.45 blooms again
  // (contrast 3.1:1). The scale is linear (THREE.Color.setScalar),
  // not an sRGB hex grey.
  innerDiffuseScale: 0.30,
  roughnessOuter: 0.86,
});

// Bold serif, not a handwriting stack: no webfont is loaded, so
// 'Segoe Print'/cursive fallbacks vary wildly by OS and render thin at
// reading distance. Georgia/Times bold is everywhere, thick-stroked and
// metrically predictable, so the auto-fit below can use the sheet fully.
const NOTE_FONT =
  "Georgia,'Iowan Old Style','Palatino Linotype','Book Antiqua','Times New Roman',serif";
const IDENTITY_ELEMENTS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ---------------------------------------------------------------- utilities

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Parse '#rgb' | '#rrggbb' | 0xrrggbb | {r,g,b} (sRGB 0..1) | THREE.Color-like.
function parseColor(c, fallback) {
  if (c == null) c = fallback;
  if (typeof c === 'number') {
    return { r: ((c >> 16) & 255) / 255, g: ((c >> 8) & 255) / 255, b: (c & 255) / 255 };
  }
  if (typeof c === 'string') {
    const m = c.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) {
      let hex = m[1];
      if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
      const n = parseInt(hex, 16);
      return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
    }
    return parseColor(fallback, '#ffffff');
  }
  if (typeof c.getHexString === 'function') return parseColor('#' + c.getHexString(), fallback);
  if (typeof c.r === 'number') return { r: c.r, g: c.g, b: c.b };
  return parseColor(fallback, '#ffffff');
}

function cssColor({ r, g, b }, alpha = 1) {
  const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${q(r)},${q(g)},${q(b)},${alpha})`;
}

function createCanvas(size) {
  let canvas = null;
  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
  } else if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(size, size);
  }
  if (!canvas) throw new Error('paper.js: no canvas available (need DOM or OffscreenCanvas)');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function toCanvasTexture(canvas, THREE, opts) {
  if (!THREE) return canvas; // caller asked for the raw canvas
  const tex = new THREE.CanvasTexture(canvas);
  if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = opts.anisotropy ?? 16; // driver/three clamps to hardware max
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------- texture art

function drawGrain(ctx, size, rng, strength = 1) {
  // Speckles.
  const speckles = Math.round(2600 * strength);
  for (let i = 0; i < speckles; i++) {
    const x = rng() * size, y = rng() * size;
    const dark = rng() < 0.55;
    ctx.fillStyle = dark
      ? `rgba(90,70,45,${0.025 + rng() * 0.045})`
      : `rgba(255,255,250,${0.03 + rng() * 0.05})`;
    ctx.fillRect(x, y, 1 + rng() * 1.6, 1 + rng() * 1.6);
  }
  // Short paper fibres.
  const fibres = Math.round(520 * strength);
  ctx.lineWidth = 1;
  for (let i = 0; i < fibres; i++) {
    const x = rng() * size, y = rng() * size;
    const ang = rng() * Math.PI;
    const len = 4 + rng() * 11;
    ctx.strokeStyle = rng() < 0.5
      ? `rgba(100,80,55,${0.03 + rng() * 0.04})`
      : `rgba(255,255,248,${0.04 + rng() * 0.05})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
}

// Crease marks in UV space: vertex (u,v) -> canvas (u*W, (1-v)*H).
// A soft dark line plus a 1.5px-offset light line reads as a pressed
// crease under raking light; drawn on BOTH sides at identical UVs so the
// mark coincides physically through the sheet.
function drawCreases(ctx, asset, size, alphaScale = 1) {
  const verts = asset.vertices || [];
  const edges = asset.creaseEdges || [];
  ctx.lineCap = 'round';
  for (const edge of edges) {
    const a = verts[edge[0]], b = verts[edge[1]];
    if (!a || !b) continue;
    const ax = a[0] * size, ay = (1 - a[1]) * size;
    const bx = b[0] * size, by = (1 - b[1]) * size;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 1.6, ny = (dx / len) * 1.6;
    ctx.strokeStyle = `rgba(70,52,34,${0.15 * alphaScale})`;
    ctx.lineWidth = Math.max(1.5, size / 512);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,252,${0.20 * alphaScale})`;
    ctx.lineWidth = Math.max(1, size / 1024);
    ctx.beginPath(); ctx.moveTo(ax + nx, ay + ny); ctx.lineTo(bx + nx, by + ny); ctx.stroke();
  }
}

function drawEdgeVignette(ctx, size) {
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.42, size / 2, size / 2, size * 0.74);
  g.addColorStop(0, 'rgba(80,60,35,0)');
  g.addColorStop(1, 'rgba(80,60,35,0.10)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

function normalizeContent(content) {
  if (!content) return { title: '', paragraphs: [], signature: '' };
  if (typeof content === 'string') {
    return { title: '', paragraphs: content.split(/\n\s*\n/).filter(Boolean), signature: '' };
  }
  let paragraphs = content.paragraphs ?? content.body ?? content.text ?? [];
  if (typeof paragraphs === 'string') paragraphs = paragraphs.split(/\n\s*\n/).filter(Boolean);
  return {
    title: content.title || '',
    paragraphs,
    signature: content.signature || '',
    inkColor: content.inkColor,
    doodle: content.doodle,
  };
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  for (const rawLine of String(text).split('\n')) {
    const words = rawLine.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let line = '';
    for (let word of words) {
      // Split words longer than a full line, character by character.
      while (ctx.measureText(word).width > maxWidth && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) cut--;
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const trial = line ? line + ' ' + word : word;
      if (ctx.measureText(trial).width <= maxWidth || !line) line = trial;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
  }
  return lines;
}

// Draw the note on the inner surface (same sheet, paper-space UVs —
// blueprint §9.2). Readability rules, learned from the pale/small fail:
// near-black ink at full alpha, bold serif strokes, the largest body
// size that fits the safe area, tight-but-airy leading, and the block
// vertically centred in the safe area so heading/signature stay clear
// of the sheet edges (and of the DOM controls below the sheet).
// Safe area: 7.5% side margins, 6.8% top, 6.2% bottom.
function drawNote(ctx, asset, size) {
  const content = normalizeContent(asset.content);
  // Deepen any author ink halfway to near-black brown: hue family is
  // kept, contrast on cream paper is guaranteed (~17:1 for the default).
  const rawInk = parseColor(content.inkColor, PAPER_DEFAULTS.inkColor);
  const deep = parseColor('#0d0603', '#0d0603');
  const ink = {
    r: rawInk.r * 0.45 + deep.r * 0.55,
    g: rawInk.g * 0.45 + deep.g * 0.55,
    b: rawInk.b * 0.45 + deep.b * 0.55,
  };
  const marginX = size * 0.075;
  const marginTop = size * 0.068;
  const marginBottom = size * 0.062;
  const maxWidth = size - marginX * 2;
  const available = size - marginTop - marginBottom;
  ctx.fillStyle = cssColor(ink, 1);
  ctx.textBaseline = 'alphabetic';

  const layout = (bodyPx) => {
    const titlePx = Math.round(bodyPx * 1.62);
    const sigPx = Math.round(bodyPx * 1.08);
    const blocks = [];
    let height = 0;
    if (content.title) {
      ctx.font = `700 ${titlePx}px ${NOTE_FONT}`;
      const lines = wrapText(ctx, content.title, maxWidth);
      const lineH = titlePx * 1.22;
      const ruleGap = bodyPx * 0.42; // space for the flourish rule
      blocks.push({ kind: 'title', lines, px: titlePx, lineH, ruleGap });
      height += lines.length * lineH + ruleGap + bodyPx * 0.55;
    }
    ctx.font = `700 ${bodyPx}px ${NOTE_FONT}`;
    for (const para of content.paragraphs) {
      const lines = wrapText(ctx, para, maxWidth);
      const lineH = bodyPx * 1.42;
      blocks.push({ kind: 'body', lines, px: bodyPx, lineH });
      height += lines.length * lineH + bodyPx * 0.42;
    }
    if (content.signature) {
      ctx.font = `italic 700 ${sigPx}px ${NOTE_FONT}`;
      const lines = wrapText(ctx, content.signature, maxWidth * 0.92);
      const lineH = sigPx * 1.35;
      blocks.push({ kind: 'signature', lines, px: sigPx, lineH });
      height += bodyPx * 0.35 + lines.length * lineH;
    }
    return { blocks, height, bodyPx };
  };

  // Largest body size that fits; step 1px for a tight fit. The floor is
  // only a preference — keep shrinking rather than truncating the note.
  let chosen = null;
  const startPx = Math.round(size * 0.054);
  const floorPx = Math.max(16, Math.round(size * 0.02));
  for (let px = startPx; px >= floorPx; px -= 1) {
    chosen = layout(px);
    if (chosen.height <= available) break;
  }

  const slack = Math.max(0, available - chosen.height);
  let y = marginTop + slack * 0.42; // block top; heading clear of edge
  const bottomLimit = size - marginBottom * 0.55;
  for (const block of chosen.blocks) {
    if (block.kind === 'signature') y += chosen.bodyPx * 0.35;
    ctx.font = block.kind === 'title'
      ? `700 ${block.px}px ${NOTE_FONT}`
      : block.kind === 'signature'
        ? `italic 700 ${block.px}px ${NOTE_FONT}`
        : `700 ${block.px}px ${NOTE_FONT}`;
    for (const line of block.lines) {
      const baseline = y + block.px * 0.82;
      if (baseline > bottomLimit) return; // last-resort guard, see fit loop
      const w = ctx.measureText(line).width;
      const x = block.kind === 'title'
        ? (size - w) / 2
        : block.kind === 'signature'
          ? size - marginX - w - block.px * 0.85 // room for the heart
          : marginX;
      // Stroke-thicken by ~3.5% of the font size: glyph cores stay
      // full-ink after mip minification + bloom bleed at reading size.
      ctx.strokeStyle = cssColor(ink, 1);
      ctx.lineWidth = Math.max(1, block.px * 0.035);
      ctx.lineJoin = 'round';
      ctx.strokeText(line, x, baseline);
      ctx.fillText(line, x, baseline);
      if (block.kind === 'signature' && content.doodle !== false &&
          line === block.lines[block.lines.length - 1]) {
        drawHeart(ctx, size - marginX - block.px * 0.34,
          baseline - block.px * 0.34, block.px * 0.34, ink);
      }
      y += block.lineH;
    }
    if (block.kind === 'title') {
      // Short ink rule under the heading so it reads as a heading even
      // at a glance / under warm light.
      const ruleW = Math.min(size * 0.34, maxWidth * 0.55);
      const ruleY = y + block.ruleGap * 0.45;
      ctx.save();
      ctx.strokeStyle = cssColor(ink, 0.6);
      ctx.lineWidth = Math.max(2, size / 340);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo((size - ruleW) / 2, ruleY);
      ctx.lineTo((size + ruleW) / 2, ruleY);
      ctx.stroke();
      ctx.restore();
      y += block.ruleGap + chosen.bodyPx * 0.55;
    } else if (block.kind === 'body') {
      y += chosen.bodyPx * 0.42;
    }
  }
}

function drawHeart(ctx, cx, cy, s, ink) {
  ctx.save();
  ctx.strokeStyle = cssColor(ink, 0.92);
  ctx.lineWidth = Math.max(2.2, s * 0.17);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.25, cy + s * 0.1, cx - s * 0.72, cy - s * 0.95, cx, cy - s * 0.28);
  ctx.bezierCurveTo(cx + s * 0.72, cy - s * 0.95, cx + s * 1.25, cy + s * 0.1, cx, cy + s * 0.85);
  ctx.stroke();
  ctx.restore();
}

/**
 * Inner/message-side texture: cream paper, grain, bold-serif note,
 * crease marks (drawn last, subtle, so they cross the ink like real
 * pressed creases). Returns a THREE.CanvasTexture when THREE is given,
 * otherwise the raw canvas.
 */
export function makeNoteTexture(asset, THREE, opts = {}) {
  const size = opts.textureSize ?? PAPER_DEFAULTS.textureSize;
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d');
  const base = parseColor(asset.innerColor, PAPER_DEFAULTS.innerColor);
  ctx.fillStyle = cssColor(base);
  ctx.fillRect(0, 0, size, size);
  drawGrain(ctx, size, mulberry32(0x51ab3), 0.5); // quieter behind ink
  drawNote(ctx, asset, size);
  // Creases over the ink like real pressed folds, stronger than before
  // (dark line ~0.20 alpha) but still well under the ink's contrast.
  drawCreases(ctx, asset, size, 1.3);
  drawEdgeVignette(ctx, size);
  return toCanvasTexture(canvas, THREE, opts);
}

// Printed outer art (patterns.js outerArt contract): per-face shades and
// eye/nose/beak/leg ink in paper-space (u,v), drawn at canvas
// (u*size, (1-v)*size) like the crease marks so ink lands on the intended
// panel and folds rigidly with it. Face shades are keyed by the face-id
// token prefixing each face role ("<faceId>: <description>"), which the
// origami-assets adapter preserves while renumbering face ids. The art
// object travels on asset.outerArt, or asset.content.outerArt when it
// arrives through that adapter. Absent art => plain coloured paper.
function drawOuterArt(ctx, asset, size) {
  const art = asset.outerArt || (asset.content && asset.content.outerArt);
  if (!art) return;
  const X = (u) => u * size;
  const Y = (v) => (1 - v) * size;
  const trace = (pts) => {
    ctx.beginPath();
    pts.forEach(([u, v], i) => (i === 0 ? ctx.moveTo(X(u), Y(v)) : ctx.lineTo(X(u), Y(v))));
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (art.faceShades && Array.isArray(asset.faces) && Array.isArray(asset.vertices)) {
    for (const face of asset.faces) {
      const key = String(face.role || '').split(':')[0].trim();
      const fill = art.faceShades[key];
      if (!fill || !Array.isArray(face.verts)) continue;
      const pts = face.verts.map((vi) => asset.vertices[vi]).filter(Boolean);
      if (pts.length < 3) continue;
      trace(pts);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }
  for (const shape of art.shapes || []) {
    ctx.globalAlpha = shape.alpha ?? 1;
    if (shape.type === 'ellipse' && Array.isArray(shape.c) && Array.isArray(shape.r)) {
      ctx.beginPath();
      ctx.ellipse(X(shape.c[0]), Y(shape.c[1]), shape.r[0] * size, shape.r[1] * size, 0, 0, Math.PI * 2);
    } else if ((shape.type === 'poly' || shape.type === 'line') && Array.isArray(shape.pts)) {
      trace(shape.pts);
      if (shape.type === 'poly') ctx.closePath();
    } else {
      continue;
    }
    if (shape.fill) {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    if (shape.stroke) {
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = Math.max(1, (shape.width ?? 0.006) * size);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Outer-side texture: coloured paper (asset.outerColor) with printed
 * per-face shades and feature ink (drawOuterArt), subtle grain over the
 * print, and the same crease marks at identical UVs as the inner side.
 * The inner/message side is untouched by the outer art, so the flat
 * sheet still ends note-side up with a readable message.
 */
export function makeOuterTexture(asset, THREE, opts = {}) {
  const size = opts.textureSize ?? PAPER_DEFAULTS.textureSize;
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d');
  const base = parseColor(asset.outerColor, PAPER_DEFAULTS.outerColor);
  ctx.fillStyle = cssColor(base);
  ctx.fillRect(0, 0, size, size);
  drawOuterArt(ctx, asset, size);
  drawGrain(ctx, size, mulberry32(0x77c1d), 0.55);
  drawCreases(ctx, asset, size, 1);
  drawEdgeVignette(ctx, size);
  return toCanvasTexture(canvas, THREE, opts);
}

// ---------------------------------------------------------------- geometry

function signedAreaUV(verts, idx) {
  let a = 0;
  for (let i = 0; i < idx.length; i++) {
    const [x1, y1] = verts[idx[i]];
    const [x2, y2] = verts[idx[(i + 1) % idx.length]];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function pointInTriUV(p, a, b, c) {
  const s = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
  const neg = d1 < -1e-12 || d2 < -1e-12 || d3 < -1e-12;
  const pos = d1 > 1e-12 || d2 > 1e-12 || d3 > 1e-12;
  return !(neg && pos);
}

// Ear-clip a simple polygon given CCW in (u,v). Returns index triples
// (into `idx` positions are vertex ids). Fan fallback if clipping stalls
// (degenerate input) so we never hang or emit nothing.
function triangulateFace(verts, idx) {
  if (idx.length === 3) return [idx.slice()];
  const work = idx.slice();
  const tris = [];
  let guard = work.length * work.length * 4;
  while (work.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < work.length; i++) {
      const prev = work[(i + work.length - 1) % work.length];
      const cur = work[i];
      const next = work[(i + 1) % work.length];
      const a = verts[prev], b = verts[cur], c = verts[next];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (cross <= 1e-14) continue; // reflex or collinear: not an ear tip
      let empty = true;
      for (const other of work) {
        if (other === prev || other === cur || other === next) continue;
        if (pointInTriUV(verts[other], a, b, c)) { empty = false; break; }
      }
      if (!empty) continue;
      tris.push([prev, cur, next]);
      work.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (work.length === 3) tris.push(work.slice());
  else if (tris.length === 0) {
    for (let i = 1; i + 1 < idx.length; i++) tris.push([idx[0], idx[i], idx[i + 1]]);
  } else {
    for (let i = 1; i + 1 < work.length; i++) tris.push([work[0], work[i], work[i + 1]]);
  }
  return tris;
}

function applyElements(e, x, y, z, out, o) {
  out[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
  out[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
  out[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
}

/**
 * Build the paper mesh for one origami asset.
 *
 * asset = {
 *   vertices: [[u,v], ...],            // paper space, [0,1]^2
 *   faces: [{ id, verts: [i,...] }],   // polygon faces (any winding;
 *                                      // normalised to CCW in (u,v))
 *   paperSizeM: number,                // sheet edge length L, metres
 *   outerColor, innerColor?,           // hex string / number / Color
 *   content,                           // string | {title, paragraphs[],
 *                                      //   signature?, inkColor?, doodle?}
 *   creaseEdges: [[a,b], ...],         // vertex-index pairs
 *   thicknessM?,                       // visual thickness override
 * }
 *
 * Returns { group, update(matricesByFaceId), dispose() }.
 * update() takes a Map or plain object mapping face id -> THREE.Matrix4
 * (rigid transform of that face from flat rest pose; missing id =
 * identity = flat). Positions/normals are recomputed on CPU into the
 * duplicated render vertices; UVs never change.
 */
export function buildPaperMesh(asset, THREE, opts = {}) {
  if (!asset || !Array.isArray(asset.vertices) || !Array.isArray(asset.faces)) {
    throw new Error('buildPaperMesh: asset.vertices and asset.faces are required');
  }
  if (!THREE) throw new Error('buildPaperMesh: THREE module is required');
  const L = asset.paperSizeM ?? 0.2;
  const thickness = opts.thicknessM ?? asset.thicknessM ?? PAPER_DEFAULTS.thicknessM;
  const halfT = thickness / 2;
  const verts = asset.vertices;
  const faces = asset.faces;
  const nFaces = faces.length;
  const layerStep = nFaces > 1
    ? Math.min(PAPER_DEFAULTS.layerStepMaxM, PAPER_DEFAULTS.layerSpreadMaxM / (nFaces - 1))
    : 0;

  // --- triangulate faces; collect render triangles + boundary edges ---
  const tris = []; // {faceIndex, corners:[{rest:[x,y,z], uv:[u,v]} x3]}
  const edgeUse = new Map(); // "a_b" (a<b) -> {count, faceIndex, a, b}
  faces.forEach((face, faceIndex) => {
    if (!face || !Array.isArray(face.verts) || face.verts.length < 3) {
      throw new Error(`buildPaperMesh: face ${face && face.id} needs >= 3 verts`);
    }
    for (const vi of face.verts) {
      if (!verts[vi]) throw new Error(`buildPaperMesh: face ${face.id} references missing vertex ${vi}`);
    }
    let idx = face.verts.slice();
    const area = signedAreaUV(verts, idx);
    if (Math.abs(area) < 1e-14) throw new Error(`buildPaperMesh: face ${face.id} has zero area`);
    if (area < 0) idx.reverse(); // inner side must face +Y at rest
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i], b = idx[(i + 1) % idx.length];
      const key = a < b ? a + '_' + b : b + '_' + a;
      const rec = edgeUse.get(key);
      if (rec) rec.count++;
      else edgeUse.set(key, { count: 1, faceIndex, a, b });
    }
    for (const tri of triangulateFace(verts, idx)) {
      tris.push({
        faceIndex,
        corners: tri.map((vi) => {
          const [u, v] = verts[vi];
          return { rest: [L * (u - 0.5), 0, L * (0.5 - v)], uv: [u, v] };
        }),
      });
    }
  });
  const boundaryEdges = [...edgeUse.values()].filter((e) => e.count === 1);

  // --- geometries (non-indexed, duplicated verts => flat normals) ---
  function makeSurfaceGeometry(flip) {
    const pos = new Float32Array(tris.length * 9);
    const nor = new Float32Array(tris.length * 9);
    const uv = new Float32Array(tris.length * 6);
    tris.forEach((tri, t) => {
      const order = flip ? [0, 2, 1] : [0, 1, 2];
      order.forEach((ci, k) => {
        uv[(t * 3 + k) * 2] = tri.corners[ci].uv[0];
        uv[(t * 3 + k) * 2 + 1] = tri.corners[ci].uv[1];
      });
    });
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3);
    const norAttr = new THREE.BufferAttribute(nor, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    norAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', norAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return geo;
  }

  const innerGeo = makeSurfaceGeometry(false);
  const outerGeo = makeSurfaceGeometry(true);

  let edgeGeo = null;
  if (thickness > 0 && boundaryEdges.length) {
    edgeGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(boundaryEdges.length * 18), 3);
    const norAttr = new THREE.BufferAttribute(new Float32Array(boundaryEdges.length * 18), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    norAttr.setUsage(THREE.DynamicDrawUsage);
    edgeGeo.setAttribute('position', posAttr);
    edgeGeo.setAttribute('normal', norAttr);
    edgeGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(boundaryEdges.length * 12), 2));
  }

  // --- materials: opaque, culled, never swapped/faded ---
  const noteTex = makeNoteTexture(asset, THREE, opts);
  const outerTex = makeOuterTexture(asset, THREE, opts);
  // Ink-contrast guarantee (v9/v10 QA: note read pale gold). Two
  // albedo-independent additive terms lift the ink while the paper is
  // already ACES-saturated:
  //  1. GGX/IBL specular (F0=0.04) under the overhead pendant+spot.
  //     Physical material with specularIntensity 0 + roughness 1
  //     removes it (r170: specularIntensity scales F0 and F90 to 0);
  //     envMapIntensity caps IBL diffuse. NO bumpMap here — bump from
  //     the note texture perturbs normals at every glyph edge, fringing
  //     strokes with warm specular. Creases are drawn into the map.
  //  2. Bloom — the dominant term, missed by the v10 fix. The lit cream
  //     paper is HDR luminance ~2.0-2.5, far above UnrealBloom's 0.88
  //     high-pass threshold (smoothWidth 0.01, a cliff), so the entire
  //     sheet emits additive warm bloom that floods the glyphs.
  //     Measured with the real lighting rig: ink contrast 1.55:1 with
  //     bloom, 18:1 without; MeshLambert (no specular at all) still
  //     1.67:1, and unlit MeshBasic still 3.3:1 because its paper
  //     luminance (~0.94) also clears the threshold. toneMapped=false
  //     is a no-op through the EffectComposer/OutputPass chain.
  //     The only material-side cure is keeping the sheet's HDR output
  //     under the threshold: color scales the diffuse (paper AND ink)
  //     by PAPER_DEFAULTS.innerDiffuseScale. The material stays lit —
  //     fold shading, shadows and same-sheet behaviour are unchanged —
  //     it is simply no longer a bloom emitter.
  const innerMat = new THREE.MeshPhysicalMaterial({
    map: noteTex,
    color: new THREE.Color().setScalar(PAPER_DEFAULTS.innerDiffuseScale),
    roughness: PAPER_DEFAULTS.roughnessInner,
    metalness: 0,
    specularIntensity: 0,
    envMapIntensity: 0.35,
    side: THREE.FrontSide,
  });
  const outerMat = new THREE.MeshStandardMaterial({
    map: outerTex,
    bumpMap: outerTex,
    bumpScale: 0.02,
    roughness: PAPER_DEFAULTS.roughnessOuter,
    metalness: 0,
    side: THREE.FrontSide,
  });
  const edgeMat = edgeGeo
    ? new THREE.MeshStandardMaterial({
        color: cssColor(parseColor(asset.edgeColor, PAPER_DEFAULTS.edgeColor)),
        roughness: 0.95,
        metalness: 0,
        side: THREE.DoubleSide, // 0.12 mm strip; winding flips as it folds
      })
    : null;

  const group = new THREE.Group();
  group.name = 'paper';
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.name = 'paper-inner';
  innerMesh.userData.paperSide = 'inner';
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.name = 'paper-outer';
  outerMesh.userData.paperSide = 'outer';
  const meshes = [innerMesh, outerMesh];
  let edgeMesh = null;
  if (edgeGeo) {
    edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
    edgeMesh.name = 'paper-edge';
    edgeMesh.userData.paperSide = 'edge';
    meshes.push(edgeMesh);
  }
  for (const m of meshes) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.isPaper = true;
    group.add(m);
  }

  // --- CPU update: per-face rigid matrix -> duplicated render verts ---
  const faceState = faces.map(() => ({ elements: IDENTITY_ELEMENTS, nx: 0, ny: 1, nz: 0 }));
  const mid = new Float64Array(9); // transformed mid-surface corners
  let disposed = false;

  function matrixFor(matrices, face) {
    if (!matrices) return IDENTITY_ELEMENTS;
    let m;
    if (typeof matrices.get === 'function') {
      m = matrices.get(face.id);
      if (m === undefined) m = matrices.get(String(face.id));
    } else {
      m = matrices[face.id];
    }
    if (!m) return IDENTITY_ELEMENTS;
    return m.elements || m; // THREE.Matrix4 or raw column-major array
  }

  function update(matricesByFaceId) {
    if (disposed) return;
    const innerPos = innerGeo.attributes.position.array;
    const innerNor = innerGeo.attributes.normal.array;
    const outerPos = outerGeo.attributes.position.array;
    const outerNor = outerGeo.attributes.normal.array;

    faces.forEach((face, i) => { faceState[i].elements = matrixFor(matricesByFaceId, face); });

    tris.forEach((tri, t) => {
      const e = faceState[tri.faceIndex].elements;
      for (let k = 0; k < 3; k++) {
        const r = tri.corners[k].rest;
        applyElements(e, r[0], r[1], r[2], mid, k * 3);
      }
      // Flat inner normal from transformed winding (rotation-only for
      // rigid matrices; cross product also stays correct if a caller
      // sneaks in uniform scale).
      const e1x = mid[3] - mid[0], e1y = mid[4] - mid[1], e1z = mid[5] - mid[2];
      const e2x = mid[6] - mid[0], e2y = mid[7] - mid[1], e2z = mid[8] - mid[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
      nx *= inv; ny *= inv; nz *= inv;
      const st = faceState[tri.faceIndex];
      st.nx = nx; st.ny = ny; st.nz = nz;

      // Layer offset along OUTER normal (-inner), by face rank.
      const layer = tri.faceIndex * layerStep;
      const ox = -nx * layer, oy = -ny * layer, oz = -nz * layer;
      const hx = nx * halfT, hy = ny * halfT, hz = nz * halfT;

      for (let k = 0; k < 3; k++) {
        const o = (t * 3 + k) * 3;
        innerPos[o] = mid[k * 3] + hx + ox;
        innerPos[o + 1] = mid[k * 3 + 1] + hy + oy;
        innerPos[o + 2] = mid[k * 3 + 2] + hz + oz;
        innerNor[o] = nx; innerNor[o + 1] = ny; innerNor[o + 2] = nz;
      }
      const outerOrder = [0, 2, 1];
      for (let k = 0; k < 3; k++) {
        const ci = outerOrder[k];
        const o = (t * 3 + k) * 3;
        outerPos[o] = mid[ci * 3] - hx + ox;
        outerPos[o + 1] = mid[ci * 3 + 1] - hy + oy;
        outerPos[o + 2] = mid[ci * 3 + 2] - hz + oz;
        outerNor[o] = -nx; outerNor[o + 1] = -ny; outerNor[o + 2] = -nz;
      }
    });

    if (edgeGeo) {
      const pos = edgeGeo.attributes.position.array;
      const nor = edgeGeo.attributes.normal.array;
      const aMid = new Float64Array(3), bMid = new Float64Array(3);
      boundaryEdges.forEach((edge, i) => {
        const st = faceState[edge.faceIndex];
        const [au, av] = verts[edge.a];
        const [bu, bv] = verts[edge.b];
        applyElements(st.elements, L * (au - 0.5), 0, L * (0.5 - av), aMid, 0);
        applyElements(st.elements, L * (bu - 0.5), 0, L * (0.5 - bv), bMid, 0);
        const layer = edge.faceIndex * layerStep;
        const ox = -st.nx * layer, oy = -st.ny * layer, oz = -st.nz * layer;
        const hx = st.nx * halfT, hy = st.ny * halfT, hz = st.nz * halfT;
        // Quad: A-inner, B-inner, B-outer / A-inner, B-outer, A-outer.
        const quad = [
          [aMid[0] + hx + ox, aMid[1] + hy + oy, aMid[2] + hz + oz],
          [bMid[0] + hx + ox, bMid[1] + hy + oy, bMid[2] + hz + oz],
          [bMid[0] - hx + ox, bMid[1] - hy + oy, bMid[2] - hz + oz],
          [aMid[0] + hx + ox, aMid[1] + hy + oy, aMid[2] + hz + oz],
          [bMid[0] - hx + ox, bMid[1] - hy + oy, bMid[2] - hz + oz],
          [aMid[0] - hx + ox, aMid[1] - hy + oy, aMid[2] - hz + oz],
        ];
        const e1 = [quad[1][0] - quad[0][0], quad[1][1] - quad[0][1], quad[1][2] - quad[0][2]];
        const e2 = [quad[2][0] - quad[0][0], quad[2][1] - quad[0][1], quad[2][2] - quad[0][2]];
        let nx = e1[1] * e2[2] - e1[2] * e2[1];
        let ny = e1[2] * e2[0] - e1[0] * e2[2];
        let nz = e1[0] * e2[1] - e1[1] * e2[0];
        const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
        nx *= inv; ny *= inv; nz *= inv;
        quad.forEach((p, k) => {
          const o = (i * 6 + k) * 3;
          pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
          nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        });
      });
      edgeGeo.attributes.position.needsUpdate = true;
      edgeGeo.attributes.normal.needsUpdate = true;
      edgeGeo.computeBoundingSphere();
    }

    innerGeo.attributes.position.needsUpdate = true;
    innerGeo.attributes.normal.needsUpdate = true;
    outerGeo.attributes.position.needsUpdate = true;
    outerGeo.attributes.normal.needsUpdate = true;
    innerGeo.computeBoundingSphere();
    outerGeo.computeBoundingSphere();
  }

  update(null); // flat rest pose

  function dispose() {
    if (disposed) return;
    disposed = true;
    const seen = new Set();
    for (const m of meshes) {
      if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
      const mat = m.material;
      if (mat && !seen.has(mat)) {
        seen.add(mat);
        for (const key of ['map', 'bumpMap']) {
          const tex = mat[key];
          if (tex && !seen.has(tex)) { seen.add(tex); tex.dispose(); }
        }
        mat.dispose();
      }
      group.remove(m);
    }
  }

  return { group, update, dispose };
}
