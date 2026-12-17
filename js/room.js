// room.js — Christmas Paper Room: static room shell, furniture, decor.
// Scratch rebuild. No lights here (lighting module owns them); only emissive
// materials / glow sprites. No animation loop; snow.update(dt) is driven
// externally, flames/bulbs are exposed for the lighting module to flicker.
//
// Coordinates (metres, Three Y-up): room centre = origin, floor y=0,
// back wall z=-2, right wall x=+2.75, left wall x=-2.75, ceiling y=2.7.
// Front (z=+2) is left open (dollhouse) so the camera can pull back.
// Furniture GLBs are CC0 from the 3DAssets.dev CDN; every model is
// bounding-box fitted to its blueprint footprint and grounded at y=0, so
// layout holds regardless of source origin/scale. Any model that fails or
// times out is replaced by a procedural equivalent of the same dimensions.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const ROOM = { w: 5.5, d: 4, h: 2.7 };

const CDN = (id) => `https://cdn.3dassets.dev/assets/${id}/v1/model.glb`;
const ASSET = {
  table: 38791, chairA: 38784, chairB: 38785, sofa: 38778, armchair: 38780,
  floorLamp: 38796, tableLamp: 38799, bookcase: 38810, sideTable: 38793,
  console: 38800,
};

// Deterministic RNG so the room looks identical on every load.
let _seed = 20261218;
function rand() {
  _seed |= 0; _seed = (_seed + 0x6D2B79F5) | 0;
  let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rand() * (b - a);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

/* ================================================================
   Procedural canvas textures
   ================================================================ */
function makeTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}
function speckle(g, w, h, n, alpha, dark = true) {
  for (let i = 0; i < n; i++) {
    const v = Math.floor(rr(0, 60));
    g.fillStyle = dark && rand() < 0.6
      ? `rgba(30,18,10,${alpha * rand()})`
      : `rgba(${215 + v},${195 + v},${165 + v},${alpha * rand()})`;
    g.fillRect(rand() * w, rand() * h, rr(1, 2.6), rr(1, 2.6));
  }
}

const floorTex = makeTex(1024, 1024, (g, w, h) => {
  const rows = 6, ph = h / rows;
  for (let r = 0; r < rows; r++) {
    const hue = rr(24, 33), li = rr(26, 37);
    g.fillStyle = `hsl(${hue},42%,${li}%)`;
    g.fillRect(0, r * ph, w, ph);
    // long grain streaks
    for (let i = 0; i < 46; i++) {
      const y = r * ph + rand() * ph;
      g.strokeStyle = rand() < 0.72
        ? `rgba(52,30,14,${rr(0.08, 0.3)})` : `rgba(214,164,106,${rr(0.08, 0.24)})`;
      g.lineWidth = rr(0.7, 2.4);
      g.beginPath();
      const amp = rr(0.6, 3), f = rr(0.004, 0.012), p = rand() * 9;
      for (let x = 0; x <= w; x += 32) {
        const yy = y + Math.sin(p + x * f) * amp;
        if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
    // knots
    for (let k = 0; k < 2; k++) {
      if (rand() < 0.35) continue;
      const kx = rand() * w, ky = r * ph + ph * rr(0.25, 0.75);
      for (let ring = 5; ring > 0; ring--) {
        g.strokeStyle = `rgba(46,26,12,${0.16 + (5 - ring) * 0.09})`;
        g.lineWidth = 1.6;
        g.beginPath();
        g.ellipse(kx, ky, ring * rr(3.4, 4.6), ring * rr(1.7, 2.3), 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = 'rgba(34,19,9,0.85)';
      g.beginPath(); g.ellipse(kx, ky, 3.4, 2, 0, 0, Math.PI * 2); g.fill();
    }
    // butt joint + plank gap + top highlight
    const jx = rand() * w;
    g.fillStyle = 'rgba(30,17,8,0.75)'; g.fillRect(jx, r * ph, 3, ph);
    g.fillStyle = 'rgba(24,13,6,0.9)'; g.fillRect(0, r * ph - 2, w, 4);
    g.fillStyle = 'rgba(232,186,128,0.20)'; g.fillRect(0, r * ph + 2, w, 2);
  }
  speckle(g, w, h, 2600, 0.10);
}, { repeat: [2, 2] });

const wallTex = makeTex(512, 512, (g, w, h) => {
  g.fillStyle = '#c9ae8d'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { // soft plaster blotches
    const x = rand() * w, y = rand() * h, rad = rr(30, 130);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const warm = rand() < 0.55;
    gr.addColorStop(0, warm ? 'rgba(226,198,160,0.16)' : 'rgba(168,140,108,0.15)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 26; i++) { // faint vertical trowel streaks
    g.fillStyle = `rgba(150,122,90,${rr(0.03, 0.08)})`;
    g.fillRect(rand() * w, 0, rr(2, 9), h);
  }
  speckle(g, w, h, 5200, 0.07);
}, { repeat: [3, 1.5] });

const stoneTex = makeTex(512, 512, (g, w, h) => {
  g.fillStyle = '#43352a'; g.fillRect(0, 0, w, h); // mortar
  speckle(g, w, h, 3000, 0.14);
  let y = 4;
  while (y < h - 30) {
    const rowH = rr(52, 78);
    let x = -rr(0, 50);
    while (x < w) {
      const sw = rr(72, 148);
      const tone = pick(['#8a7a66', '#7d6c58', '#96836a', '#6f5f4e', '#857262', '#7a6a5c']);
      const r = 13, sx = x + 4, sy = y + 4, sww = sw - 8, shh = rowH - 8;
      const grad = g.createLinearGradient(sx, sy, sx, sy + shh);
      grad.addColorStop(0, tone); grad.addColorStop(1, '#57493a');
      g.fillStyle = grad;
      g.beginPath(); g.roundRect(sx, sy, sww, shh, r); g.fill();
      g.strokeStyle = 'rgba(28,20,14,0.55)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = 'rgba(240,222,192,0.13)'; // top catch-light
      g.beginPath(); g.roundRect(sx + 4, sy + 3, sww - 8, shh * 0.34, r); g.fill();
      for (let i = 0; i < 130; i++) { // stone pitting
        g.fillStyle = rand() < 0.6 ? `rgba(40,30,20,${rr(0.08, 0.3)})` : `rgba(226,208,178,${rr(0.06, 0.2)})`;
        g.fillRect(sx + rand() * sww, sy + rand() * shh, rr(1, 3), rr(1, 3));
      }
      x += sw;
    }
    y += rowH;
  }
}, { repeat: [1.6, 1.6] });

const rugTex = makeTex(1024, 768, (g, w, h) => {
  g.fillStyle = '#6e1f1d'; g.fillRect(0, 0, w, h);
  const band = (inset, color, lw) => {
    g.strokeStyle = color; g.lineWidth = lw;
    g.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
  };
  band(14, '#2c2a44', 26); band(38, '#d9c39a', 5); band(56, '#8c2f26', 22);
  band(78, '#d9c39a', 4); band(92, '#3a3350', 10);
  // border diamonds
  g.fillStyle = '#e3cd9f';
  const diamond = (x, y, s, fill) => {
    g.fillStyle = fill; g.beginPath();
    g.moveTo(x, y - s); g.lineTo(x + s * 0.7, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.7, y);
    g.closePath(); g.fill();
  };
  for (let x = 70; x < w - 40; x += 64) { diamond(x, 56, 13, '#e3cd9f'); diamond(x, h - 56, 13, '#e3cd9f'); }
  for (let y = 70; y < h - 40; y += 64) { diamond(56, y, 13, '#e3cd9f'); diamond(w - 56, y, 13, '#e3cd9f'); }
  // field lattice of small motifs
  for (let ry = 0; ry < 6; ry++) for (let rx = 0; rx < 8; rx++) {
    const x = 150 + rx * 104 + (ry % 2) * 52, y = 140 + ry * 96;
    if (x > w - 120) continue;
    diamond(x, y, 20, 'rgba(217,179,120,0.8)');
    diamond(x, y, 10, '#7e2a24');
    g.fillStyle = 'rgba(227,205,159,0.85)';
    g.beginPath(); g.arc(x, y, 3.4, 0, Math.PI * 2); g.fill();
  }
  // centre medallion
  diamond(w / 2, h / 2, 150, 'rgba(44,42,68,0.9)');
  diamond(w / 2, h / 2, 118, '#8c2f26');
  diamond(w / 2, h / 2, 78, 'rgba(217,179,120,0.9)');
  diamond(w / 2, h / 2, 42, '#6e1f1d');
  speckle(g, w, h, 9000, 0.10); // wool wear
});

const plaidTex = makeTex(512, 512, (g, w, h) => {
  g.fillStyle = '#7c2020'; g.fillRect(0, 0, w, h);
  const stripes = (vertical) => {
    const seq = [[0, 64, 'rgba(38,52,38,0.62)'], [64, 10, 'rgba(232,214,178,0.85)'],
      [88, 34, 'rgba(24,16,16,0.55)'], [140, 6, 'rgba(232,214,178,0.7)'],
      [176, 52, 'rgba(112,26,26,0.0)']];
    for (let base = 0; base < w; base += 256) {
      for (const [off, sw, col] of seq) {
        g.fillStyle = col;
        if (vertical) g.fillRect(base + off, 0, sw, h);
        else g.fillRect(0, base + off, w, sw);
      }
    }
  };
  stripes(true); stripes(false);
  for (let i = 0; i < w; i += 3) { // weave
    g.fillStyle = `rgba(0,0,0,${0.04 + (i % 6 === 0 ? 0.05 : 0)})`;
    g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1);
  }
  speckle(g, w, h, 2400, 0.08);
}, { repeat: [1.6, 1.6] });

function woodTexture(base, dark, light, repeat = [1, 1]) {
  return makeTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      g.strokeStyle = rand() < 0.7 ? `rgba(${dark},${rr(0.08, 0.3)})` : `rgba(${light},${rr(0.08, 0.22)})`;
      g.lineWidth = rr(0.7, 3);
      g.beginPath();
      const amp = rr(1, 5), f = rr(0.004, 0.014), p = rand() * 9;
      for (let y = 0; y <= h; y += 24) {
        const xx = x + Math.sin(p + y * f) * amp;
        if (y === 0) g.moveTo(xx, y); else g.lineTo(xx, y);
      }
      g.stroke();
    }
    for (let k = 0; k < 3; k++) {
      const kx = rand() * w, ky = rand() * h;
      for (let ring = 4; ring > 0; ring--) {
        g.strokeStyle = `rgba(${dark},${0.14 + (4 - ring) * 0.1})`;
        g.beginPath(); g.ellipse(kx, ky, ring * 3, ring * 5.2, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    speckle(g, w, h, 1500, 0.07);
  }, { repeat });
}
const darkWoodTex = woodTexture('#5d3a20', '34,19,9', '196,138,84');
const midWoodTex = woodTexture('#7a4e28', '48,28,13', '222,168,104');

function fabricTexture(base, repeat = [3, 3]) {
  return makeTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 2) {
      g.fillStyle = `rgba(0,0,0,${i % 4 === 0 ? 0.10 : 0.045})`;
      g.fillRect(i, 0, 1, h);
      g.fillStyle = `rgba(255,244,224,${i % 4 === 2 ? 0.07 : 0.03})`;
      g.fillRect(0, i, w, 1);
    }
    speckle(g, w, h, 2600, 0.09);
  }, { repeat });
}

const curtainTex = makeTex(256, 512, (g, w, h) => {
  for (let x = 0; x < w; x++) {
    const fold = 0.72 + 0.28 * Math.sin((x / w) * Math.PI * 10);
    g.fillStyle = `rgb(${Math.floor(146 * fold)},${Math.floor(112 * fold)},${Math.floor(84 * fold)})`;
    g.fillRect(x, 0, 1, h);
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(60,40,24,${rr(0.03, 0.1)})`;
    g.fillRect(rand() * w, rand() * h, 1.4, rr(4, 18));
  }
}, { repeat: [1, 1] });

const foliageTex = makeTex(512, 512, (g, w, h) => {
  g.fillStyle = '#1d3520'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) { // needle strokes
    const x = rand() * w, y = rand() * h, a = rand() * Math.PI * 2, len = rr(7, 20);
    g.strokeStyle = pick(['rgba(46,92,48,0.8)', 'rgba(66,118,58,0.75)', 'rgba(30,64,34,0.85)',
      'rgba(92,140,72,0.6)', 'rgba(22,46,26,0.9)']);
    g.lineWidth = rr(1, 2.2);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
}, { repeat: [4, 2] });

const nightTex = makeTex(1024, 1024, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0a1229'); sky.addColorStop(0.55, '#16294d'); sky.addColorStop(1, '#274067');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) { // stars
    g.fillStyle = `rgba(235,242,255,${rr(0.25, 0.95)})`;
    const s = rr(0.7, 2.2); g.fillRect(rand() * w, rand() * h * 0.62, s, s);
  }
  // moon + halo (upper right of pane)
  const mx = w * 0.78, my = h * 0.17;
  const halo = g.createRadialGradient(mx, my, 8, mx, my, 150);
  halo.addColorStop(0, 'rgba(214,228,255,0.55)'); halo.addColorStop(1, 'rgba(214,228,255,0)');
  g.fillStyle = halo; g.fillRect(mx - 160, my - 160, 320, 320);
  g.fillStyle = '#e9eef7'; g.beginPath(); g.arc(mx, my, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(178,192,214,0.65)';
  [[-10, -6, 8], [12, 10, 6], [4, -16, 5], [-16, 12, 5]].forEach(([dx, dy, r]) => {
    g.beginPath(); g.arc(mx + dx, my + dy, r, 0, Math.PI * 2); g.fill();
  });
  // snowy ridge layers
  const ridge = (baseY, amp, color) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 32) {
      g.lineTo(x, baseY + Math.sin(x * 0.006 + baseY) * amp + Math.sin(x * 0.021) * amp * 0.35);
    }
    g.lineTo(w, h); g.closePath(); g.fill();
  };
  ridge(h * 0.62, 42, '#5d7599');
  ridge(h * 0.74, 34, '#8ba3c2');
  ridge(h * 0.87, 24, '#c3d2e6');
  // pine silhouettes with snow caps
  const pine = (x, y, s, color) => {
    g.fillStyle = color;
    for (let t = 0; t < 3; t++) {
      const tw = s * (0.62 - t * 0.16), ty = y - t * s * 0.34;
      g.beginPath();
      g.moveTo(x - tw / 2, ty); g.lineTo(x + tw / 2, ty); g.lineTo(x, ty - s * 0.52);
      g.closePath(); g.fill();
    }
    g.fillRect(x - s * 0.035, y, s * 0.07, s * 0.16);
    g.fillStyle = 'rgba(226,236,250,0.75)';
    g.beginPath(); g.moveTo(x - s * 0.09, y - s * 1.06); g.lineTo(x + s * 0.09, y - s * 1.06);
    g.lineTo(x, y - s * 1.2); g.closePath(); g.fill();
  };
  for (let i = 0; i < 26; i++) pine(rand() * w, h * rr(0.68, 0.8), rr(60, 120), '#22354f');
  for (let i = 0; i < 18; i++) pine(rand() * w, h * rr(0.84, 0.99), rr(110, 210), '#16263c');
  // distant cabin windows
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(255,186,92,${rr(0.55, 0.95)})`;
    g.fillRect(rand() * w, h * rr(0.66, 0.8), rr(4, 8), rr(5, 9));
  }
});

function artTexture(kind) {
  return makeTex(512, 640, (g, w, h) => {
    if (kind === 'mountain') {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#c8b294'); sky.addColorStop(0.6, '#e6d3ae'); sky.addColorStop(1, '#a98a68');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(244,230,198,0.9)';
      g.beginPath(); g.arc(w * 0.72, h * 0.2, 34, 0, Math.PI * 2); g.fill();
      const peak = (x, y, s, color) => {
        g.fillStyle = color; g.beginPath();
        g.moveTo(x - s, y); g.lineTo(x, y - s * 1.15); g.lineTo(x + s, y); g.closePath(); g.fill();
        g.fillStyle = 'rgba(248,244,234,0.95)'; g.beginPath();
        g.moveTo(x - s * 0.3, y - s * 0.8); g.lineTo(x, y - s * 1.15); g.lineTo(x + s * 0.3, y - s * 0.8);
        g.lineTo(x + s * 0.12, y - s * 0.68); g.lineTo(x, y - s * 0.8); g.lineTo(x - s * 0.14, y - s * 0.66);
        g.closePath(); g.fill();
      };
      peak(w * 0.3, h * 0.66, 190, '#6d5b4c');
      peak(w * 0.68, h * 0.7, 230, '#57463a');
      g.fillStyle = '#43332a'; g.fillRect(0, h * 0.68, w, h * 0.32);
      g.fillStyle = '#2e4030';
      for (let i = 0; i < 40; i++) {
        const x = rand() * w, y = h * rr(0.7, 0.97), s = rr(18, 44);
        g.beginPath(); g.moveTo(x - s / 2, y); g.lineTo(x + s / 2, y); g.lineTo(x, y - s * 1.7);
        g.closePath(); g.fill();
      }
    } else if (kind === 'pagoda') {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#8d7a66'); sky.addColorStop(0.55, '#c9a878'); sky.addColorStop(1, '#6d5540');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(250,226,180,0.85)';
      g.beginPath(); g.arc(w * 0.26, h * 0.24, 42, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(84,66,52,0.8)';
      g.beginPath(); g.moveTo(0, h * 0.72);
      for (let x = 0; x <= w; x += 40) g.lineTo(x, h * 0.72 - Math.abs(Math.sin(x * 0.01)) * 60);
      g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = '#33261e';
      const cx = w * 0.58;
      for (let t = 0; t < 4; t++) {
        const tw = 190 - t * 34, ty = h * 0.78 - t * 92;
        g.fillRect(cx - tw * 0.3, ty - 58, tw * 0.6, 58);
        g.beginPath();
        g.moveTo(cx - tw / 2, ty - 52); g.quadraticCurveTo(cx, ty - 96, cx + tw / 2, ty - 52);
        g.quadraticCurveTo(cx, ty - 66, cx - tw / 2, ty - 52); g.fill();
      }
      g.fillRect(cx - 3, h * 0.78 - 4 * 92 - 44, 6, 48);
      g.fillStyle = '#241a14'; g.fillRect(0, h * 0.8, w, h * 0.2);
    } else { // winter village
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#31456b'); sky.addColorStop(1, '#7d92b4');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        g.fillStyle = `rgba(240,246,255,${rr(0.3, 0.9)})`;
        g.fillRect(rand() * w, rand() * h * 0.55, 2, 2);
      }
      g.fillStyle = '#d7e1ef'; g.fillRect(0, h * 0.66, w, h * 0.34);
      for (let i = 0; i < 5; i++) {
        const x = 40 + i * 96 + rr(-12, 12), y = h * rr(0.68, 0.76), s = rr(56, 84);
        g.fillStyle = pick(['#5d4230', '#6e4a34', '#4c382a']);
        g.fillRect(x, y, s, s * 0.72);
        g.fillStyle = '#eef3fa'; g.beginPath();
        g.moveTo(x - 8, y); g.lineTo(x + s / 2, y - s * 0.5); g.lineTo(x + s + 8, y); g.closePath(); g.fill();
        g.fillStyle = '#ffbe5c'; g.fillRect(x + s * 0.36, y + s * 0.26, s * 0.26, s * 0.3);
      }
      g.fillStyle = '#22354f';
      for (let i = 0; i < 16; i++) {
        const x = rand() * w, y = h * rr(0.72, 0.98), s = rr(26, 60);
        g.beginPath(); g.moveTo(x - s / 2, y); g.lineTo(x + s / 2, y); g.lineTo(x, y - s * 1.8);
        g.closePath(); g.fill();
      }
    }
    speckle(g, w, h, 1800, 0.06);
  });
}

const cushionTex = makeTex(384, 384, (g, w, h) => {
  g.fillStyle = '#e4d5b8'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w; i += 3) {
    g.fillStyle = 'rgba(120,96,64,0.07)'; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1);
  }
  const cx = w / 2;
  g.fillStyle = '#37543a';
  [[150, 96], [196, 168], [244, 244]].forEach(([tw, ty]) => {
    g.beginPath(); g.moveTo(cx - tw / 2, ty); g.lineTo(cx + tw / 2, ty);
    g.lineTo(cx, ty - 118); g.closePath(); g.fill();
  });
  g.fillStyle = '#5d4230'; g.fillRect(cx - 11, 244, 22, 34);
  g.fillStyle = '#a4133c';
  [[cx, 108], [cx - 52, 196], [cx + 58, 210], [cx - 20, 160]].forEach(([x, y]) => {
    g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
  });
  g.strokeStyle = 'rgba(140,110,72,0.8)'; g.lineWidth = 5;
  g.strokeRect(14, 14, w - 28, h - 28);
});

const glowTex = makeTex(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.28, 'rgba(255,255,255,0.45)');
  gr.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { srgb: false });

const flameTex = makeTex(256, 384, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const layer = (scale, stops) => {
    g.save(); g.translate(w / 2, h * 0.98); g.scale(scale, scale);
    const gr = g.createRadialGradient(0, -h * 0.34, 6, 0, -h * 0.4, h * 0.52);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, -h * 0.96);
    g.bezierCurveTo(w * 0.30, -h * 0.62, w * 0.34, -h * 0.3, w * 0.2, -h * 0.08);
    g.quadraticCurveTo(w * 0.1, 0, 0, 0);
    g.quadraticCurveTo(-w * 0.1, 0, -w * 0.2, -h * 0.08);
    g.bezierCurveTo(-w * 0.34, -h * 0.3, -w * 0.28, -h * 0.64, 0, -h * 0.96);
    g.fill(); g.restore();
  };
  layer(1, [[0, 'rgba(255,122,26,0.85)'], [0.55, 'rgba(232,72,10,0.5)'], [1, 'rgba(160,30,0,0)']]);
  layer(0.68, [[0, 'rgba(255,196,64,0.95)'], [0.6, 'rgba(255,140,26,0.55)'], [1, 'rgba(220,80,0,0)']]);
  layer(0.4, [[0, 'rgba(255,246,214,1)'], [0.65, 'rgba(255,214,110,0.8)'], [1, 'rgba(255,170,40,0)']]);
}, { srgb: false });

const contactTex = makeTex(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(12,6,3,0.85)');
  gr.addColorStop(0.55, 'rgba(12,6,3,0.5)');
  gr.addColorStop(1, 'rgba(12,6,3,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { srgb: false });

/* ================================================================
   Materials & small builders
   ================================================================ */
const std = (opts) => new THREE.MeshStandardMaterial(opts);
const M = {
  floor: std({ map: floorTex, roughness: 0.52, metalness: 0.02 }),
  wall: std({ map: wallTex, roughness: 0.94 }),
  ceiling: std({ map: wallTex, color: 0xbfae97, roughness: 0.97 }),
  stone: std({ map: stoneTex, roughness: 0.95 }),
  hearth: std({ map: stoneTex, color: 0x9a8a78, roughness: 0.9 }),
  darkWood: std({ map: darkWoodTex, roughness: 0.62 }),
  midWood: std({ map: midWoodTex, roughness: 0.58 }),
  beamWood: std({ map: darkWoodTex, color: 0x8a6a4c, roughness: 0.8 }),
  trim: std({ map: darkWoodTex, color: 0xcbb59a, roughness: 0.7 }),
  blackMetal: std({ color: 0x2b2622, roughness: 0.45, metalness: 0.75 }),
  brass: std({ color: 0xa87c3c, roughness: 0.32, metalness: 0.9 }),
  bronze: std({ color: 0x4a3826, roughness: 0.42, metalness: 0.8 }),
  soot: std({ color: 0x17110d, roughness: 1 }),
  bark: std({ color: 0x3d2a1a, roughness: 1 }),
  logEnd: std({ color: 0xc9a06c, roughness: 0.9 }),
  foliage: std({ map: foliageTex, roughness: 0.95, flatShading: true }),
  leaf: std({ color: 0xffffff, roughness: 0.85, flatShading: true }),
  terracotta: std({ color: 0x9a5a3c, roughness: 0.85 }),
  ceramic: std({ color: 0xe2d4ba, roughness: 0.35 }),
  redFabric: std({ map: fabricTexture('#8c2320'), roughness: 0.96 }),
  creamFabric: std({ map: fabricTexture('#e0d0ae'), roughness: 0.96 }),
  sofaFabric: std({ map: fabricTexture('#a08b74'), roughness: 0.98 }),
  chairPad: std({ map: fabricTexture('#7e2a24'), roughness: 0.96 }),
  plaid: std({ map: plaidTex, roughness: 0.97, side: THREE.DoubleSide }),
  curtain: std({ map: curtainTex, roughness: 0.96, side: THREE.DoubleSide }),
  shade: std({
    color: 0xf3dfba, emissive: 0xffb45c, emissiveIntensity: 0.85,
    roughness: 0.9, side: THREE.DoubleSide,
  }),
  pendantShade: std({ color: 0x33302a, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide }),
  paperWhite: std({ color: 0xf2e8d2, roughness: 0.9 }),
};

function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (p, w, h, d, x, y, z, mat) => mesh(p, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const cyl = (p, rt, rb, h, x, y, z, mat, seg = 20) =>
  mesh(p, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
const sph = (p, r, x, y, z, mat, w = 18, h = 14) =>
  mesh(p, new THREE.SphereGeometry(r, w, h), mat, x, y, z);

// Cylinder spanning two points (stems, antlers, branches, rails).
function tube(parent, a, b, r, mat, seg = 8) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = mesh(parent, new THREE.CylinderGeometry(r, r * 0.82, len, seg), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function glowSprite(parent, x, y, z, scale, color, opacity) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.position.set(x, y, z); s.scale.setScalar(scale);
  parent.add(s);
  return s;
}

// One warm emissive bulb; each gets its own material so the lighting
// module can twinkle bulbs independently.
const bulbGeo = new THREE.SphereGeometry(1, 10, 8);
function bulb(parent, x, y, z, r, arr, hue = 0.095, intensity = 2.6) {
  const mat = std({
    color: 0xfff1d6, roughness: 0.35,
    emissive: new THREE.Color().setHSL(hue + rr(-0.012, 0.012), 0.88, 0.6),
    emissiveIntensity: intensity * rr(0.82, 1.15),
  });
  const b = mesh(parent, bulbGeo, mat, x, y, z);
  b.scale.setScalar(r);
  b.castShadow = false; b.receiveShadow = false;
  b.userData.baseEmissive = mat.emissiveIntensity;
  b.userData.phase = rand() * Math.PI * 2;
  if (arr) arr.push(b);
  return b;
}

// Quadratic-bezier sample points between two anchors with sag.
function sagPoints(a, b, sag, n) {
  const mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= sag * 2;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  return curve.getPoints(n);
}

function stringLights(parent, a, b, count, sag, arr) {
  const pts = sagPoints(a, b, sag, 40);
  const wire = mesh(parent,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0032, 5),
    M.soot);
  wire.castShadow = false;
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const p = pts[Math.round(t * (pts.length - 1))];
    cyl(parent, 0.005, 0.005, 0.022, p.x, p.y - 0.008, p.z, M.soot, 6).castShadow = false;
    bulb(parent, p.x, p.y - 0.032, p.z, 0.0145, arr);
  }
}

// Instanced foliage puffs along a sagging garland, plus bulbs + berries.
const puffGeo = new THREE.IcosahedronGeometry(1, 1);
function garland(parent, a, b, sag, arr, puffR = 0.045) {
  const pts = sagPoints(a, b, sag, 46);
  const inst = new THREE.InstancedMesh(puffGeo, M.leaf, pts.length * 2);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let idx = 0;
  pts.forEach((p) => {
    for (let k = 0; k < 2; k++) {
      dummy.position.set(p.x + rr(-0.02, 0.02), p.y + rr(-0.018, 0.018), p.z + rr(-0.02, 0.02));
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      const s = puffR * rr(0.75, 1.25);
      dummy.scale.set(s, s * 0.78, s);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx, col.setHSL(0.33 + rr(-0.03, 0.03), rr(0.4, 0.58), rr(0.13, 0.24)));
      idx++;
    }
  });
  inst.castShadow = true; inst.receiveShadow = true;
  parent.add(inst);
  const berries = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.009, 8, 6),
    std({ color: 0xa4133c, roughness: 0.35 }), 26);
  for (let i = 0; i < 26; i++) {
    const p = pts[Math.floor(rand() * pts.length)];
    dummy.position.set(p.x + rr(-0.03, 0.03), p.y + rr(-0.035, 0.01), p.z + rr(0.01, 0.045));
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(rr(0.8, 1.25));
    dummy.updateMatrix(); berries.setMatrixAt(i, dummy.matrix);
  }
  parent.add(berries);
  const nBulbs = Math.max(5, Math.round(a.distanceTo(b) / 0.14));
  for (let i = 0; i < nBulbs; i++) {
    const p = pts[Math.round((i / (nBulbs - 1)) * (pts.length - 1))];
    bulb(parent, p.x, p.y - 0.012, p.z + 0.038, 0.0135, arr);
  }
}

const BOOK_COLORS = [0x8c3b34, 0x256b44, 0x33526b, 0xc9a37e, 0x7a2e35, 0x4a6741,
  0x9a6a35, 0x54383e, 0x2e4a5a, 0xb08a56, 0x6b2f2a, 0x3d5a3a];
// Row of books along local +X from x0; parent transform orients the run.
function booksRow(parent, x0, yBase, z, length, depth = 0.15) {
  const items = [];
  let x = x0;
  while (x < x0 + length - 0.03) {
    if (rand() < 0.09) { x += rr(0.03, 0.07); continue; } // breathing gap
    const bw = rr(0.024, 0.052), bh = rr(0.19, 0.29);
    items.push({ x: x + bw / 2, bw, bh, lean: rand() < 0.08 ? rr(-0.13, 0.13) : 0 });
    x += bw + 0.002;
  }
  const inst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1), std({ color: 0xffffff, roughness: 0.88 }), items.length);
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  items.forEach((it, i) => {
    dummy.position.set(it.x, yBase + it.bh / 2, z + rr(-0.008, 0.008));
    dummy.rotation.set(0, 0, it.lean);
    dummy.scale.set(it.bw, it.bh, depth * rr(0.85, 1));
    dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, col.set(pick(BOOK_COLORS)).multiplyScalar(rr(0.75, 1.05)));
  });
  inst.castShadow = true; inst.receiveShadow = true;
  parent.add(inst);
  return inst;
}
function bookStack(parent, x, y, z, n = 3, ry = 0) {
  let cy = y;
  for (let i = 0; i < n; i++) {
    const bh = rr(0.032, 0.05);
    const b = box(parent, rr(0.2, 0.26), bh, rr(0.15, 0.19), x + rr(-0.012, 0.012), cy + bh / 2, z,
      std({ color: pick(BOOK_COLORS), roughness: 0.88 }));
    b.rotation.y = ry + rr(-0.16, 0.16);
    cy += bh;
  }
  return cy;
}

// Potted plant: tapered pot, stems, instanced ellipsoid leaves.
function plant(parent, x, y, z, s = 1, potMat = M.terracotta, leafCount = 42) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s);
  parent.add(g);
  cyl(g, 0.13, 0.095, 0.24, 0, 0.12, 0, potMat, 18);
  cyl(g, 0.14, 0.14, 0.035, 0, 0.245, 0, potMat, 18);
  cyl(g, 0.12, 0.12, 0.02, 0, 0.255, 0, M.soot, 18);
  const leafGeo = new THREE.SphereGeometry(1, 7, 5);
  const inst = new THREE.InstancedMesh(leafGeo, M.leaf, leafCount);
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  const stemPts = [];
  for (let i = 0; i < leafCount; i++) {
    const a = rand() * Math.PI * 2, tilt = rr(0.25, 1.05), hgt = rr(0.34, 0.78);
    const tip = new THREE.Vector3(Math.cos(a) * tilt * 0.34, hgt, Math.sin(a) * tilt * 0.34);
    if (i % 3 === 0) stemPts.push(new THREE.Vector3(0, 0.25, 0), tip.clone());
    dummy.position.copy(tip);
    dummy.rotation.set(rr(-0.9, -0.1), a, rr(-0.4, 0.4));
    const ls = rr(0.75, 1.3);
    dummy.scale.set(0.045 * ls, 0.014 * ls, 0.115 * ls);
    dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, col.setHSL(0.32 + rr(-0.04, 0.04), rr(0.38, 0.6), rr(0.16, 0.3)));
  }
  inst.castShadow = true; inst.receiveShadow = true;
  g.add(inst);
  const stems = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(stemPts),
    new THREE.LineBasicMaterial({ color: 0x3a5230 }));
  g.add(stems);
  return g;
}
// Trailing pothos spilling from a pot at (x,y,z), strands falling `drop`.
function trailingPlant(parent, x, y, z, drop = 0.7, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s);
  parent.add(g);
  cyl(g, 0.105, 0.08, 0.17, 0, 0.085, 0, M.ceramic, 16);
  const strands = 8, per = 9;
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), M.leaf, strands * per + 16);
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  const stemPts = [];
  let idx = 0;
  for (let sIdx = 0; sIdx < strands; sIdx++) {
    const a = (sIdx / strands) * Math.PI * 2 + rr(-0.3, 0.3);
    const out = rr(0.1, 0.2), len = drop * rr(0.55, 1.1);
    let prev = new THREE.Vector3(0, 0.17, 0);
    for (let i = 1; i <= per; i++) {
      const t = i / per;
      const p = new THREE.Vector3(
        Math.cos(a) * out * Math.min(1, t * 2.4) + Math.sin(t * 5 + sIdx) * 0.02,
        0.17 + Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * 0.07 - t * len,
        Math.sin(a) * out * Math.min(1, t * 2.4));
      stemPts.push(prev.clone(), p.clone());
      prev = p;
      dummy.position.copy(p);
      dummy.rotation.set(rr(-1, 0.2), rand() * 6.3, rr(-0.5, 0.5));
      const ls = rr(0.7, 1.15);
      dummy.scale.set(0.04 * ls, 0.012 * ls, 0.085 * ls);
      dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx, col.setHSL(0.33, rr(0.4, 0.6), rr(0.17, 0.3)));
      idx++;
    }
  }
  for (let i = 0; i < 16; i++) { // crown leaves
    const a = rand() * Math.PI * 2;
    dummy.position.set(Math.cos(a) * rr(0.02, 0.1), rr(0.2, 0.32), Math.sin(a) * rr(0.02, 0.1));
    dummy.rotation.set(rr(-0.9, -0.2), a, 0);
    dummy.scale.set(0.042, 0.013, 0.095);
    dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix);
    inst.setColorAt(idx, col.setHSL(0.33, 0.5, rr(0.18, 0.3)));
    idx++;
  }
  inst.castShadow = true; inst.receiveShadow = true;
  g.add(inst);
  g.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(stemPts),
    new THREE.LineBasicMaterial({ color: 0x3a5230 })));
  return g;
}

function picture(parent, x, y, z, w, h, ry, art) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  parent.add(g);
  const ft = 0.045, fd = 0.035;
  box(g, w + ft * 2, ft, fd, 0, h / 2 + ft / 2, 0, M.darkWood);
  box(g, w + ft * 2, ft, fd, 0, -h / 2 - ft / 2, 0, M.darkWood);
  box(g, ft, h, fd, -w / 2 - ft / 2, 0, 0, M.darkWood);
  box(g, ft, h, fd, w / 2 + ft / 2, 0, 0, M.darkWood);
  const mat = mesh(g, new THREE.PlaneGeometry(w, h), M.paperWhite, 0, 0, fd / 2 - 0.004);
  mat.castShadow = false;
  const artMesh = mesh(g, new THREE.PlaneGeometry(w * 0.84, h * 0.84),
    std({ map: artTexture(art), roughness: 0.85 }), 0, 0, fd / 2 - 0.001);
  artMesh.castShadow = false;
  return g;
}

function gift(parent, x, y, z, s, ry, wrap, ribbon) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  parent.add(g);
  const w = 0.3 * s, h = 0.2 * s, d = 0.24 * s;
  box(g, w, h, d, 0, h / 2, 0, std({ map: fabricTexture(wrap, [2, 2]), roughness: 0.7 }));
  const rib = std({ color: ribbon, roughness: 0.4, metalness: 0.25 });
  box(g, w + 0.004, h + 0.004, 0.045 * s, 0, h / 2, 0, rib);
  box(g, 0.045 * s, h + 0.004, d + 0.004, 0, h / 2, 0, rib);
  const bow1 = mesh(g, new THREE.TorusGeometry(0.035 * s, 0.011 * s, 8, 18), rib, -0.032 * s, h + 0.02 * s, 0);
  bow1.rotation.set(0.4, 0.5, 0.7);
  const bow2 = mesh(g, new THREE.TorusGeometry(0.035 * s, 0.011 * s, 8, 18), rib, 0.032 * s, h + 0.02 * s, 0);
  bow2.rotation.set(0.4, -0.5, -0.7);
  return g;
}

// Black lantern with a lit candle inside.
function lantern(parent, x, y, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s);
  parent.add(g);
  const w = 0.13, h = 0.24;
  box(g, w, 0.016, w, 0, 0.008, 0, M.blackMetal);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
    box(g, 0.012, h, 0.012, sx * (w / 2 - 0.006), h / 2, sz * (w / 2 - 0.006), M.blackMetal));
  const roof = mesh(g, new THREE.ConeGeometry(w * 0.78, 0.085, 4), M.blackMetal, 0, h + 0.042, 0);
  roof.rotation.y = Math.PI / 4;
  const ring = mesh(g, new THREE.TorusGeometry(0.028, 0.005, 6, 16), M.blackMetal, 0, h + 0.105, 0);
  ring.castShadow = false;
  cyl(g, 0.026, 0.03, 0.11, 0, 0.075, 0, M.paperWhite, 14); // candle
  const flame = sph(g, 0.013, 0, 0.148, 0, std({
    color: 0xffe9bb, emissive: 0xffa63e, emissiveIntensity: 3.2, roughness: 0.4,
  }), 10, 8);
  flame.scale.set(0.75, 1.5, 0.75); flame.castShadow = false;
  glowSprite(g, 0, 0.15, 0, 0.34, 0xffb45c, 0.4);
  const glass = box(g, w - 0.014, h - 0.03, w - 0.014, 0, h / 2, 0, std({
    color: 0xffd9a0, transparent: true, opacity: 0.13, roughness: 0.08, metalness: 0.1,
    depthWrite: false,
  }));
  glass.castShadow = false; glass.receiveShadow = false;
  return g;
}

function candle(parent, x, y, z, h = 0.14, r = 0.024) {
  cyl(parent, r, r * 1.06, h, x, y + h / 2, z, M.paperWhite, 14);
  const f = sph(parent, 0.011, x, y + h + 0.02, z, std({
    color: 0xffe9bb, emissive: 0xffa63e, emissiveIntensity: 3.4, roughness: 0.4,
  }), 10, 8);
  f.scale.set(0.72, 1.55, 0.72); f.castShadow = false;
  glowSprite(parent, x, y + h + 0.03, z, 0.26, 0xffb45c, 0.36);
  return f;
}

// Small bronze deer figurine (sideboard), facing +X.
function deer(parent, x, y, z, ry = 0, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s);
  parent.add(g);
  const body = sph(g, 0.085, 0, 0.17, 0, M.bronze); body.scale.set(1.45, 0.92, 0.72);
  tube(g, new THREE.Vector3(0.09, 0.2, 0), new THREE.Vector3(0.15, 0.32, 0), 0.026, M.bronze);
  const head = sph(g, 0.042, 0.185, 0.345, 0, M.bronze); head.scale.set(1.5, 0.85, 0.7);
  const snout = mesh(g, new THREE.ConeGeometry(0.024, 0.07, 10), M.bronze, 0.25, 0.335, 0);
  snout.rotation.z = -Math.PI / 2 + 0.25;
  [-1, 1].forEach((side) => {
    const ear = mesh(g, new THREE.ConeGeometry(0.016, 0.055, 8), M.bronze, 0.145, 0.385, side * 0.04);
    ear.rotation.x = side * 0.9;
    // antler: main beam + two tines
    const base = new THREE.Vector3(0.16, 0.385, side * 0.022);
    const mid = new THREE.Vector3(0.11, 0.48, side * 0.055);
    const tip = new THREE.Vector3(0.05, 0.56, side * 0.075);
    tube(g, base, mid, 0.007, M.bronze, 6);
    tube(g, mid, tip, 0.005, M.bronze, 6);
    tube(g, mid, new THREE.Vector3(0.16, 0.53, side * 0.06), 0.004, M.bronze, 5);
    tube(g, base.clone().lerp(mid, 0.45), new THREE.Vector3(0.17, 0.47, side * 0.045), 0.004, M.bronze, 5);
    [[0.085, 0.038], [0.085, -0.038], [-0.09, 0.038], [-0.09, -0.038]].forEach(([lx, lz]) => {
      if ((side > 0) !== (lz > 0)) return;
      tube(g, new THREE.Vector3(lx, 0.13, lz), new THREE.Vector3(lx * 1.04, 0.0, lz), 0.011, M.bronze, 7);
    });
  });
  const tail = mesh(g, new THREE.ConeGeometry(0.02, 0.07, 8), M.bronze, -0.135, 0.2, 0);
  tail.rotation.z = 0.8;
  return g;
}

/* ================================================================
   Room shell: floor, walls, ceiling, beams, doorway, rug
   ================================================================ */
function buildShell(g) {
  const { w, d, h } = ROOM;
  const floor = mesh(g, new THREE.PlaneGeometry(w, d), M.floor, 0, 0, 0);
  floor.rotation.x = -Math.PI / 2; floor.castShadow = false;

  const back = mesh(g, new THREE.PlaneGeometry(w, h), M.wall, 0, h / 2, -d / 2);
  back.castShadow = false;
  const left = mesh(g, new THREE.PlaneGeometry(d, h), M.wall, -w / 2, h / 2, 0);
  left.rotation.y = Math.PI / 2; left.castShadow = false;
  const right = mesh(g, new THREE.PlaneGeometry(d, h), M.wall, w / 2, h / 2, 0);
  right.rotation.y = -Math.PI / 2; right.castShadow = false;
  const ceil = mesh(g, new THREE.PlaneGeometry(w, d), M.ceiling, 0, h, 0);
  ceil.rotation.x = Math.PI / 2; ceil.castShadow = false;

  // Ceiling beams running across the width.
  [-1.35, -0.1, 1.15].forEach((z) => box(g, w, 0.14, 0.17, 0, h - 0.07, z, M.beamWood));
  // Skirting + picture rail on the three built walls.
  box(g, w, 0.11, 0.025, 0, 0.055, -d / 2 + 0.013, M.trim);
  box(g, 0.025, 0.11, d, -w / 2 + 0.013, 0.055, 0, M.trim);
  box(g, 0.025, 0.11, d, w / 2 - 0.013, 0.055, 0, M.trim);
  box(g, w, 0.05, 0.02, 0, h - 0.09, -d / 2 + 0.01, M.trim);
  box(g, 0.02, 0.05, d, -w / 2 + 0.01, h - 0.09, 0, M.trim);
  box(g, 0.02, 0.05, d, w / 2 - 0.01, h - 0.09, 0, M.trim);

  // Patterned rug under the dining set, with fringe at both short ends.
  const rug = mesh(g, new THREE.PlaneGeometry(2.75, 2.0),
    std({ map: rugTex, roughness: 0.98 }), 0, 0.008, 0.2);
  rug.rotation.x = -Math.PI / 2; rug.castShadow = false;
  const fringe = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.004, 0.016),
    std({ color: 0xd9c39a, roughness: 1 }), 52);
  {
    const dummy = new THREE.Object3D(); let fi = 0;
    [-1.42, 1.42].forEach((x) => {
      for (let i = 0; i < 26; i++) {
        dummy.position.set(x, 0.005, -0.72 + i * 0.074);
        dummy.rotation.set(0, rr(-0.1, 0.1), 0);
        dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        fringe.setMatrixAt(fi++, dummy.matrix);
      }
    });
  }
  fringe.receiveShadow = true;
  g.add(fringe);

  // Doorway in the left wall (closed panelled door, wreath beside it).
  const door = new THREE.Group();
  door.position.set(-w / 2 + 0.02, 0, 0.52); door.rotation.y = Math.PI / 2;
  g.add(door);
  box(door, 1.02, 2.18, 0.05, 0, 1.09, -0.01, M.trim); // architrave backing
  box(door, 0.92, 2.08, 0.045, 0, 1.04, 0.012, M.darkWood);
  [[-0.23, 1.58], [0.23, 1.58], [-0.23, 0.62], [0.23, 0.62]].forEach(([px, py]) => {
    box(door, 0.34, py > 1 ? 0.78 : 0.92, 0.02, px, py, 0.04, M.midWood);
    box(door, 0.26, (py > 1 ? 0.78 : 0.92) - 0.12, 0.012, px, py, 0.052, M.darkWood);
  });
  sph(door, 0.032, 0.36, 1.02, 0.075, M.brass, 14, 10);
  cyl(door, 0.014, 0.014, 0.05, 0.36, 1.02, 0.045, M.brass, 10).rotation.x = Math.PI / 2;
}

/* ================================================================
   Window on the back wall (right), snowy night outside, curtains.
   Snow points live in the window group's local coordinates and are
   confined to the pane.
   ================================================================ */
function buildWindow(g, garlandBulbs) {
  const win = new THREE.Group();
  win.position.set(1.94, 1.47, -ROOM.d / 2 + 0.015);
  g.add(win);
  const W = 1.28, H = 1.5, ft = 0.07, fd = 0.09;

  // Backdrop sits just in front of the wall plane (z=-2) so the wall
  // does not occlude the night scene; frame covers its edges.
  const backdrop = mesh(win, new THREE.PlaneGeometry(W + 0.08, H + 0.08),
    new THREE.MeshBasicMaterial({ map: nightTex }), 0, 0, -0.008);
  backdrop.castShadow = false; backdrop.receiveShadow = false;

  // Frame + mullions (3 cols x 2 rows) + sill.
  box(win, W + ft * 2, ft, fd, 0, H / 2 + ft / 2, 0, M.darkWood);
  box(win, W + ft * 2, ft, fd, 0, -H / 2 - ft / 2, 0, M.darkWood);
  box(win, ft, H, fd, -W / 2 - ft / 2, 0, 0, M.darkWood);
  box(win, ft, H, fd, W / 2 + ft / 2, 0, 0, M.darkWood);
  [-W / 6, W / 6].forEach((x) => box(win, 0.045, H, 0.055, x, 0, 0, M.darkWood));
  box(win, W, 0.045, 0.055, 0, 0.08, 0, M.darkWood);
  box(win, W + 0.24, 0.045, 0.16, 0, -H / 2 - ft - 0.01, 0.045, M.midWood); // sill

  const glass = mesh(win, new THREE.PlaneGeometry(W, H), std({
    color: 0xbfd2e8, transparent: true, opacity: 0.1, roughness: 0.06,
    metalness: 0.15, depthWrite: false,
  }), 0, 0, 0.012);
  glass.castShadow = false; glass.receiveShadow = false;

  // Curtain rod + pleated panels gathered at both sides.
  const rod = cyl(win, 0.016, 0.016, W + 0.3, 0, H / 2 + 0.17, 0.14, M.bronze, 12);
  rod.rotation.z = Math.PI / 2;
  sph(win, 0.032, -(W / 2 + 0.17), H / 2 + 0.17, 0.14, M.bronze, 12, 10);
  sph(win, 0.032, W / 2 + 0.17, H / 2 + 0.17, 0.14, M.bronze, 12, 10);
  [-1, 1].forEach((side) => {
    const geo = new THREE.PlaneGeometry(0.36, H + 0.42, 36, 24);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const v = (y + (H + 0.42) / 2) / (H + 0.42); // 0 bottom, 1 top
      const gather = 0.55 + 0.45 * v; // narrower where tied at the bottom
      pos.setX(i, x * gather);
      pos.setZ(i, Math.sin((x / 0.36 + 0.5) * Math.PI * 7) * 0.038 * (0.5 + 0.5 * v));
    }
    geo.computeVertexNormals();
    const panel = mesh(win, geo, M.curtain, side * (W / 2 + 0.03), -0.06, 0.14);
    panel.rotation.y = side * -0.06;
    // tieback
    const tie = mesh(win, new THREE.TorusGeometry(0.085, 0.014, 8, 20),
      std({ color: 0x8c2f26, roughness: 0.8 }), side * (W / 2 + 0.03), -0.34, 0.14);
    tie.rotation.x = Math.PI / 2 - 0.25;
  });

  // Small plant + candle jar on the sill.
  plant(win, -W / 2 + 0.14, -H / 2 - 0.035, 0.06, 0.42, M.ceramic, 20);
  candle(win, W / 2 - 0.12, -H / 2 - 0.035, 0.06, 0.09, 0.03);

  // Fairy lights swagged along the top of the frame.
  stringLights(g,
    new THREE.Vector3(1.94 - W / 2 - 0.04, 1.47 + H / 2 + 0.1, -ROOM.d / 2 + 0.1),
    new THREE.Vector3(1.94 + W / 2 + 0.04, 1.47 + H / 2 + 0.1, -ROOM.d / 2 + 0.1),
    13, 0.07, garlandBulbs);

  // Snowfall, strictly inside the pane (local coords).
  const COUNT = 420;
  const positions = new Float32Array(COUNT * 3);
  const baseX = new Float32Array(COUNT);
  const speed = new Float32Array(COUNT);
  const phase = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    baseX[i] = rr(-W / 2 + 0.02, W / 2 - 0.02);
    positions[i * 3] = baseX[i];
    positions[i * 3 + 1] = rr(-H / 2, H / 2);
    positions[i * 3 + 2] = rr(-0.004, 0.004);
    speed[i] = rr(0.06, 0.17);
    phase[i] = rand() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(snowGeo, new THREE.PointsMaterial({
    color: 0xf4f8ff, size: 0.016, sizeAttenuation: true, transparent: true,
    opacity: 0.92, depthWrite: false, map: glowTex, alphaTest: 0.01,
  }));
  points.frustumCulled = false;
  win.add(points);
  let t = 0;
  const snow = {
    points,
    update(dt) {
      t += dt;
      const arr = snowGeo.attributes.position.array;
      for (let i = 0; i < COUNT; i++) {
        let y = arr[i * 3 + 1] - speed[i] * dt;
        if (y < -H / 2) y = H / 2;
        arr[i * 3 + 1] = y;
        arr[i * 3] = baseX[i] + Math.sin(t * 0.65 + phase[i]) * 0.022;
      }
      snowGeo.attributes.position.needsUpdate = true;
    },
  };
  return { group: win, snow, anchor: new THREE.Vector3(1.94, 1.47, -ROOM.d / 2 + 0.05) };
}

/* ================================================================
   Stone fireplace, back-left: stockings, mantel garland, picture,
   lantern, logs, layered additive flames.
   ================================================================ */
function stocking(parent, x, y, z, color) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.075, 0); shape.lineTo(0.075, 0);
  shape.lineTo(0.075, -0.24);
  shape.quadraticCurveTo(0.075, -0.31, 0.13, -0.335);
  shape.quadraticCurveTo(0.185, -0.36, 0.175, -0.415);
  shape.quadraticCurveTo(0.165, -0.455, 0.1, -0.455);
  shape.lineTo(-0.03, -0.455);
  shape.quadraticCurveTo(-0.075, -0.455, -0.075, -0.4);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2,
  });
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = rr(-0.05, 0.05);
  parent.add(g);
  mesh(g, geo, std({ map: fabricTexture(color, [2, 2]), roughness: 0.97 }), 0, 0, -0.017);
  box(g, 0.175, 0.085, 0.062, 0, -0.028, 0, M.creamFabric); // cuff
  const loop = mesh(g, new THREE.TorusGeometry(0.02, 0.005, 6, 14), M.redFabric, -0.05, 0.025, 0);
  loop.castShadow = false;
  return g;
}

function buildFireplace(g, flames, garlandBulbs) {
  const fp = new THREE.Group();
  fp.position.set(-1.8, 0, -ROOM.d / 2);
  g.add(fp);
  const W = 1.3, H = 1.34, D = 0.4;
  // Stone pillars + lintel around a recessed firebox.
  box(fp, 0.27, H, D, -W / 2 + 0.135, H / 2, D / 2, M.stone);
  box(fp, 0.27, H, D, W / 2 - 0.135, H / 2, D / 2, M.stone);
  box(fp, W, 0.42, D, 0, H - 0.21, D / 2, M.stone);
  box(fp, W - 0.1, 0.1, D - 0.04, 0, 0.05, D / 2, M.stone);
  // Firebox interior (soot-dark) + back panel.
  const inner = box(fp, 0.78, 0.84, 0.04, 0, 0.5, 0.045, M.soot);
  inner.castShadow = false;
  box(fp, 0.04, 0.84, 0.3, -0.39, 0.5, 0.19, M.soot).castShadow = false;
  box(fp, 0.04, 0.84, 0.3, 0.39, 0.5, 0.19, M.soot).castShadow = false;
  box(fp, 0.78, 0.04, 0.3, 0, 0.92, 0.19, M.soot).castShadow = false;
  // Hearth slab + timber mantel shelf.
  box(fp, 1.55, 0.035, 0.62, 0, 0.018, D + 0.12, M.hearth);
  box(fp, 1.46, 0.065, 0.46, 0, H + 0.033, D / 2 + 0.02, M.darkWood);
  box(fp, 1.34, 0.05, 0.4, 0, H - 0.025, D / 2, M.darkWood);

  // Grate bars + logs + embers.
  for (let i = 0; i < 5; i++) {
    const bar = cyl(fp, 0.008, 0.008, 0.3, -0.24 + i * 0.12, 0.16, 0.33, M.blackMetal, 8);
    bar.rotation.x = 0.18;
  }
  const logAt = (x, y, z, rz, ry, len = 0.56, r = 0.045) => {
    const log = cyl(fp, r * 0.88, r, len, x, y, z, M.bark, 12);
    log.rotation.set(0, ry, rz);
    [-1, 1].forEach((e) => {
      const cap = mesh(fp, new THREE.CircleGeometry(r * 0.92, 12), M.logEnd,
        x + Math.cos(rz) * e * len * 0.5 * Math.cos(ry), y + Math.sin(rz) * e * len * 0.5,
        z - Math.cos(rz) * e * len * 0.5 * Math.sin(ry));
      cap.rotation.y = ry + (e > 0 ? Math.PI / 2 : -Math.PI / 2);
      cap.castShadow = false;
    });
    return log;
  };
  logAt(-0.05, 0.13, 0.24, Math.PI / 2 - 0.1, 0.16);
  logAt(0.08, 0.13, 0.17, Math.PI / 2 + 0.14, -0.22);
  logAt(0, 0.21, 0.21, Math.PI / 2 - 0.3, 0.5, 0.48, 0.04);
  logAt(-0.14, 0.2, 0.28, Math.PI / 2 + 0.35, -0.55, 0.42, 0.036);
  const emberMat = std({
    color: 0x38160a, emissive: 0xff5a14, emissiveIntensity: 1.9, roughness: 1,
  });
  for (let i = 0; i < 18; i++) {
    const e = sph(fp, rr(0.012, 0.026), rr(-0.26, 0.26), rr(0.07, 0.15), rr(0.14, 0.3),
      emberMat, 8, 6);
    e.scale.y = 0.6; e.castShadow = false;
  }

  // Layered additive flame billboards (crossed planes). userData.baseY
  // is the rest height the lighting module flickers around.
  const flameMat = new THREE.MeshBasicMaterial({
    map: flameTex, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const flameDefs = [
    { w: 0.52, h: 0.66, x: 0, z: 0.21, ry: 0 },
    { w: 0.46, h: 0.6, x: -0.05, z: 0.22, ry: 0.65 },
    { w: 0.46, h: 0.62, x: 0.06, z: 0.2, ry: -0.65 },
    { w: 0.34, h: 0.5, x: -0.16, z: 0.24, ry: 0.3 },
    { w: 0.32, h: 0.46, x: 0.17, z: 0.24, ry: -0.3 },
    { w: 0.26, h: 0.4, x: 0, z: 0.26, ry: 1.1 },
  ];
  flameDefs.forEach((d, i) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), flameMat);
    f.position.set(d.x, 0.12 + d.h / 2, d.z);
    f.rotation.y = d.ry;
    f.renderOrder = 5;
    f.userData.baseY = f.position.y;
    f.userData.baseScaleY = 1;
    f.userData.phase = i * 1.37;
    fp.add(f);
    flames.push(f);
  });
  glowSprite(fp, 0, 0.42, 0.34, 1.25, 0xff8a3c, 0.5);
  glowSprite(fp, 0, 0.3, 0.3, 0.7, 0xffc37a, 0.45);

  // Mantel dressing: garland + bulbs, stockings, lantern, house, candles.
  garland(g,
    new THREE.Vector3(-1.8 - 0.62, H + 0.1, -ROOM.d / 2 + D + 0.02),
    new THREE.Vector3(-1.8 + 0.62, H + 0.1, -ROOM.d / 2 + D + 0.02),
    0.055, garlandBulbs);
  stocking(g, -2.08, H + 0.02, -ROOM.d / 2 + D + 0.045, '#9a1f24');
  stocking(g, -1.52, H + 0.02, -ROOM.d / 2 + D + 0.045, '#7e2a24');
  lantern(g, -2.32, H + 0.066, -ROOM.d / 2 + 0.22, 1.05);
  candle(g, -2.12, H + 0.066, -ROOM.d / 2 + 0.3, 0.16, 0.026);
  // Tiny lit house on the right of the mantel.
  const house = new THREE.Group();
  house.position.set(-1.3, H + 0.066, -ROOM.d / 2 + 0.22); house.rotation.y = -0.18;
  g.add(house);
  box(house, 0.15, 0.15, 0.13, 0, 0.075, 0, std({ color: 0x6e4a34, roughness: 0.85 }));
  const hRoof = mesh(house, new THREE.ConeGeometry(0.135, 0.09, 4),
    std({ color: 0x4c3325, roughness: 0.9 }), 0, 0.195, 0);
  hRoof.rotation.y = Math.PI / 4;
  const winMat = std({ color: 0xffd9a0, emissive: 0xffb45c, emissiveIntensity: 2.2, roughness: 0.5 });
  box(house, 0.035, 0.045, 0.006, -0.035, 0.085, 0.068, winMat).castShadow = false;
  box(house, 0.035, 0.045, 0.006, 0.04, 0.085, 0.068, winMat).castShadow = false;
  glowSprite(house, 0, 0.09, 0.1, 0.3, 0xffb45c, 0.32);

  picture(g, -1.8, 2.02, -ROOM.d / 2 + 0.03, 0.72, 0.56, 0, 'mountain');

  // Log basket + floor plant + a gift at the hearth side.
  const basket = new THREE.Group(); basket.position.set(-1.02, 0, -1.42); g.add(basket);
  const weave = std({ map: fabricTexture('#8a6a42', [6, 2]), roughness: 1, side: THREE.DoubleSide });
  cyl(basket, 0.21, 0.16, 0.3, 0, 0.15, 0, weave, 18);
  const brim = mesh(basket, new THREE.TorusGeometry(0.21, 0.016, 8, 24), weave, 0, 0.3, 0);
  brim.rotation.x = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const log = cyl(basket, 0.032, 0.038, rr(0.4, 0.52), rr(-0.09, 0.09), 0.38, rr(-0.09, 0.09), M.bark, 10);
    log.rotation.set(rr(-0.35, 0.35), 0, rr(-0.35, 0.35));
  }
  plant(g, -2.42, 0, -1.32, 1.25, M.terracotta, 54);
  gift(g, -2.38, 0, -0.88, 0.95, 0.4, '#256b44', 0xd9b978);
  gift(g, -2.14, 0, -0.8, 0.7, -0.3, '#8c2320', 0xe4d5b8);

  return new THREE.Vector3(-1.8, 0.48, -ROOM.d / 2 + D + 0.05);
}

/* ================================================================
   Christmas tree, back-right: tiered jittered cones, foliage puffs,
   baubles seated IN the surface, warm spiral bulbs, star, gifts.
   ================================================================ */
function buildTree(g, treeBulbs) {
  const tree = new THREE.Group();
  tree.position.set(1.85, 0, -1.35);
  g.add(tree);
  const skirt = mesh(tree, new THREE.CircleGeometry(0.62, 36),
    std({ map: plaidTex, roughness: 0.98 }), 0, 0.012, 0);
  skirt.rotation.x = -Math.PI / 2; skirt.castShadow = false;
  cyl(tree, 0.16, 0.2, 0.24, 0, 0.12, 0, M.darkWood, 16); // stand pot
  cyl(tree, 0.035, 0.05, 0.5, 0, 0.4, 0, M.bark, 10); // trunk

  const tiers = [
    { y: 0.62, r: 0.6, h: 0.72 }, { y: 0.94, r: 0.52, h: 0.68 },
    { y: 1.24, r: 0.43, h: 0.62 }, { y: 1.5, r: 0.34, h: 0.56 },
    { y: 1.72, r: 0.25, h: 0.5 }, { y: 1.9, r: 0.16, h: 0.44 },
  ];
  tiers.forEach((t) => {
    const geo = new THREE.ConeGeometry(t.r, t.h, 28, 5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const rad = Math.hypot(x, z);
      if (rad > 0.02) {
        const jitter = 1 + rr(-0.09, 0.09);
        pos.setX(i, x * jitter); pos.setZ(i, z * jitter);
        pos.setY(i, y + rr(-0.025, 0.025));
      }
    }
    geo.computeVertexNormals();
    mesh(tree, geo, M.foliage, 0, t.y, 0);
  });
  // Radius of the foliage silhouette at a given height (for decor seating).
  const radiusAt = (y) => {
    let r = 0.05;
    tiers.forEach((t) => {
      const top = t.y + t.h / 2, bot = t.y - t.h / 2;
      if (y >= bot && y <= top) r = Math.max(r, t.r * (top - y) / t.h);
    });
    return r;
  };
  // Foliage puffs breaking up the cone silhouette.
  const PUFFS = 170;
  const puffs = new THREE.InstancedMesh(puffGeo, M.leaf, PUFFS);
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  for (let i = 0; i < PUFFS; i++) {
    const y = rr(0.38, 2.02), a = rand() * Math.PI * 2;
    const r = radiusAt(y) * rr(0.82, 1.0);
    dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    const s = rr(0.05, 0.105) * (1.15 - y * 0.22);
    dummy.scale.set(s, s * 0.72, s);
    dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix);
    puffs.setColorAt(i, col.setHSL(0.33 + rr(-0.035, 0.035), rr(0.42, 0.6), rr(0.12, 0.23)));
  }
  puffs.castShadow = true; puffs.receiveShadow = true;
  tree.add(puffs);

  // Spiral of warm bulbs hugging the surface.
  const NB = 72;
  for (let i = 0; i < NB; i++) {
    const t = i / (NB - 1);
    const y = 0.46 + t * 1.52;
    const a = t * Math.PI * 2 * 5.2 + 0.6;
    const r = radiusAt(y) + 0.012;
    bulb(tree, Math.cos(a) * r, y, Math.sin(a) * r, 0.0155, treeBulbs, 0.092, 3.0);
  }
  // Baubles seated into the foliage (centre just inside the surface).
  const baubleColors = [0xa4133c, 0xc0272d, 0xd9a441, 0xe8e2d4, 0x8c6a2f, 0x7e2a24];
  const baubles = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 16, 12),
    std({ color: 0xffffff, roughness: 0.22, metalness: 0.85 }), 46);
  for (let i = 0; i < 46; i++) {
    const y = rr(0.5, 1.92), a = rand() * Math.PI * 2;
    const br = rr(0.026, 0.042);
    const r = radiusAt(y) - br * 0.25;
    dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(br);
    dummy.updateMatrix(); baubles.setMatrixAt(i, dummy.matrix);
    baubles.setColorAt(i, col.set(pick(baubleColors)));
  }
  baubles.castShadow = true;
  tree.add(baubles);

  // Glowing star topper.
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? 0.105 : 0.045;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const star = mesh(tree, new THREE.ExtrudeGeometry(starShape, {
    depth: 0.025, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1,
  }), std({
    color: 0xf3d98b, emissive: 0xffc95e, emissiveIntensity: 1.9,
    roughness: 0.35, metalness: 0.4,
  }), 0, 2.16, -0.012);
  star.rotation.y = 0.35; star.castShadow = false;
  glowSprite(tree, 0, 2.16, 0, 0.55, 0xffd98a, 0.5);

  gift(g, 1.38, 0, -0.92, 1.05, 0.3, '#8c2320', 0xd9b978);
  gift(g, 2.3, 0, -0.95, 0.9, -0.4, '#256b44', 0xc0272d);
  gift(g, 1.62, 0, -0.78, 0.68, 0.9, '#33526b', 0xe4d5b8);
  gift(g, 2.42, 0, -1.5, 0.75, 0.15, '#c9a37e', 0x8c2320);
  gift(g, 1.45, 0, -1.62, 0.6, -0.7, '#7a2e35', 0xd9b978);

  return new THREE.Vector3(1.85, 1.15, -1.35);
}

/* ================================================================
   Wreath, right-wall shelves, pendant, wall pictures, extra decor
   ================================================================ */
function buildWreath(g, garlandBulbs) {
  const wreath = new THREE.Group();
  wreath.position.set(-ROOM.w / 2 + 0.06, 1.78, -0.72);
  wreath.rotation.y = Math.PI / 2;
  g.add(wreath);
  const R = 0.27, N = 64;
  const puffs = new THREE.InstancedMesh(puffGeo, M.leaf, N);
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = R + rr(-0.03, 0.03);
    dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, rr(-0.03, 0.03));
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    const s = rr(0.045, 0.07);
    dummy.scale.set(s, s * 0.8, s);
    dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix);
    puffs.setColorAt(i, col.setHSL(0.33, rr(0.42, 0.58), rr(0.13, 0.23)));
  }
  puffs.castShadow = true;
  wreath.add(puffs);
  const berries = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.012, 8, 6),
    std({ color: 0xb01e32, roughness: 0.3 }), 30);
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2, r = R + rr(-0.045, 0.045);
    dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, rr(0.03, 0.06));
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(rr(0.8, 1.2));
    dummy.updateMatrix(); berries.setMatrixAt(i, dummy.matrix);
  }
  wreath.add(berries);
  // Bow at the bottom: two loops, knot, two tails.
  const bowMat = std({ map: fabricTexture('#9a1f24', [2, 2]), roughness: 0.85, side: THREE.DoubleSide });
  [-1, 1].forEach((side) => {
    const loop = mesh(wreath, new THREE.ConeGeometry(0.055, 0.13, 10), bowMat,
      side * 0.075, -R - 0.01, 0.055);
    loop.rotation.z = side * (Math.PI / 2 + 0.35); loop.scale.z = 0.45;
    const tail = box(wreath, 0.05, 0.16, 0.008, side * 0.045, -R - 0.12, 0.045, bowMat);
    tail.rotation.z = side * 0.28;
  });
  sph(wreath, 0.028, 0, -R - 0.01, 0.06, bowMat, 12, 10).scale.set(1, 0.85, 0.7);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    bulb(wreath, Math.cos(a) * R, Math.sin(a) * R, 0.055, 0.012, garlandBulbs);
  }
}

function buildShelves(g, garlandBulbs) {
  // Two floating shelves on the right wall above the sofa.
  [1.92, 2.3].forEach((y, shelfIdx) => {
    box(g, 0.27, 0.04, 1.85, ROOM.w / 2 - 0.145, y, 0.32, M.darkWood);
    [-0.55, 0.32, 1.15].forEach((z) => {
      const bracket = box(g, 0.2, 0.16, 0.03, ROOM.w / 2 - 0.11, y - 0.1, z, M.blackMetal);
      bracket.castShadow = false;
    });
    const run = new THREE.Group();
    run.position.set(ROOM.w / 2 - 0.15, y + 0.02, -0.52);
    run.rotation.y = -Math.PI / 2; // local +X runs toward +Z along the wall
    g.add(run);
    if (shelfIdx === 0) {
      booksRow(run, 0, 0, 0, 0.85, 0.16);
      plant(run, 1.12, 0, 0, 0.52, M.ceramic, 26);
      bookStack(run, 1.48, 0, 0, 2, Math.PI / 2);
    } else {
      booksRow(run, 0.55, 0, 0, 0.8, 0.16);
      trailingPlant(run, 0.22, 0, 0.02, 0.42, 0.8);
      // Little Santa figurine.
      const santa = new THREE.Group(); santa.position.set(1.55, 0, 0); run.add(santa);
      mesh(santa, new THREE.ConeGeometry(0.055, 0.15, 14),
        std({ color: 0xa4133c, roughness: 0.85 }), 0, 0.075, 0);
      sph(santa, 0.034, 0, 0.175, 0, std({ color: 0xe8bfa0, roughness: 0.7 }), 14, 10);
      const beard = mesh(santa, new THREE.ConeGeometry(0.032, 0.09, 12),
        M.paperWhite, 0, 0.125, 0.018);
      beard.rotation.x = Math.PI;
      const hat = mesh(santa, new THREE.ConeGeometry(0.036, 0.085, 12),
        std({ color: 0xa4133c, roughness: 0.85 }), 0.008, 0.225, 0);
      hat.rotation.z = -0.35;
      sph(santa, 0.013, 0.032, 0.258, 0, M.paperWhite, 10, 8);
      cyl(santa, 0.037, 0.037, 0.018, 0, 0.2, 0, M.paperWhite, 14);
    }
  });
  stringLights(g,
    new THREE.Vector3(ROOM.w / 2 - 0.3, 1.86, -0.55),
    new THREE.Vector3(ROOM.w / 2 - 0.3, 1.86, 1.2),
    15, 0.08, garlandBulbs);
}

function buildPendant(g) {
  const p = new THREE.Group();
  p.position.set(0, 0, 0.2);
  g.add(p);
  cyl(p, 0.035, 0.05, 0.035, 0, ROOM.h - 0.018, 0, M.blackMetal, 14); // ceiling rose
  cyl(p, 0.006, 0.006, ROOM.h - 2.22, 0, (ROOM.h + 2.22) / 2, 0, M.soot, 8);
  // Dome shade via lathe profile.
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push(new THREE.Vector2(0.035 + Math.sin(t * Math.PI * 0.52) * 0.27, 2.24 - t * 0.2));
  }
  mesh(p, new THREE.LatheGeometry(pts, 36), M.pendantShade, 0, 0, 0);
  const innerDisc = mesh(p, new THREE.CircleGeometry(0.285, 32), std({
    color: 0xffe2b0, emissive: 0xffbe78, emissiveIntensity: 1.5,
    roughness: 0.9, side: THREE.DoubleSide,
  }), 0, 2.055, 0);
  innerDisc.rotation.x = Math.PI / 2; innerDisc.castShadow = false;
  const bulbMesh = sph(p, 0.038, 0, 2.03, 0, std({
    color: 0xfff3da, emissive: 0xffc37a, emissiveIntensity: 3.4, roughness: 0.35,
  }), 16, 12);
  bulbMesh.castShadow = false;
  glowSprite(p, 0, 2.02, 0, 0.85, 0xffbe78, 0.42);
  return new THREE.Vector3(0, 2.03, 0.2);
}

function buildWallDecor(g) {
  picture(g, 0.32, 1.86, -ROOM.d / 2 + 0.03, 0.62, 0.78, 0, 'pagoda');
  picture(g, -ROOM.w / 2 + 0.03, 1.72, -1.5, 0.5, 0.64, Math.PI / 2, 'village');
  picture(g, ROOM.w / 2 - 0.03, 1.66, -0.95, 0.44, 0.56, -Math.PI / 2, 'mountain');
  plant(g, -2.45, 0, 1.62, 1.05, M.ceramic, 46); // by the door
  lantern(g, -2.42, 0, 0.98, 1.25); // floor lantern near doorway
}

/* ================================================================
   Procedural fallback furniture (exact blueprint dimensions,
   origin at floor centre, facing +Z). Used if a GLB fails.
   ================================================================ */
function fbTable() {
  const g = new THREE.Group();
  box(g, 1.45, 0.045, 0.88, 0, 0.7275, 0, M.midWood);
  box(g, 1.28, 0.09, 0.72, 0, 0.66, 0, M.darkWood); // apron block
  [[-0.64, -0.36], [0.64, -0.36], [-0.64, 0.36], [0.64, 0.36]].forEach(([x, z]) => {
    const leg = cyl(g, 0.032, 0.042, 0.705, x, 0.3525, z, M.darkWood, 4);
    leg.rotation.y = Math.PI / 4;
  });
  box(g, 1.28, 0.04, 0.05, 0, 0.16, -0.36, M.darkWood);
  box(g, 1.28, 0.04, 0.05, 0, 0.16, 0.36, M.darkWood);
  return g;
}
function fbChair() {
  const g = new THREE.Group();
  box(g, 0.46, 0.04, 0.44, 0, 0.45, 0, M.midWood);
  box(g, 0.42, 0.035, 0.4, 0, 0.487, 0.01, M.chairPad);
  [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]].forEach(([x, z]) =>
    cyl(g, 0.02, 0.026, 0.45, x, 0.225, z, M.darkWood, 10));
  [-0.19, 0.19].forEach((x) => {
    const post = box(g, 0.04, 0.5, 0.035, x, 0.7, -0.2, M.darkWood);
    post.rotation.x = 0.07;
  });
  [0.88, 0.72].forEach((y, i) => {
    const slat = box(g, 0.42, i === 0 ? 0.11 : 0.085, 0.028, 0, y, -0.215 - (y - 0.7) * 0.07, M.midWood);
    slat.rotation.x = 0.07;
  });
  box(g, 0.38, 0.03, 0.03, 0, 0.16, 0.18, M.darkWood);
  return g;
}
function fbSofaLike(w, seatCount) {
  const g = new THREE.Group();
  const d = 0.92, h = 0.88;
  box(g, w, 0.34, d - 0.08, 0, 0.27, 0.02, M.sofaFabric); // base
  box(g, w, 0.52, 0.2, 0, 0.62, -d / 2 + 0.1, M.sofaFabric); // back
  [-1, 1].forEach((s) => {
    box(g, 0.2, 0.34, d - 0.04, s * (w / 2 - 0.1), 0.56, 0, M.sofaFabric); // arms
    const roll = cyl(g, 0.095, 0.095, d - 0.1, s * (w / 2 - 0.1), 0.75, 0, M.sofaFabric, 14);
    roll.rotation.x = Math.PI / 2;
  });
  const seatW = (w - 0.44) / seatCount;
  for (let i = 0; i < seatCount; i++) {
    const x = -((seatCount - 1) * seatW) / 2 + i * seatW;
    const seat = box(g, seatW - 0.03, 0.16, 0.56, x, 0.5, 0.1, M.sofaFabric);
    seat.rotation.x = -0.04;
    const backC = box(g, seatW - 0.03, 0.42, 0.15, x, 0.72, -0.24, M.sofaFabric);
    backC.rotation.x = 0.16;
  }
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
    cyl(g, 0.026, 0.034, 0.1, sx * (w / 2 - 0.12), 0.05, sz * (d / 2 - 0.12), M.darkWood, 10));
  return g;
}
function fbSideTable() {
  const g = new THREE.Group();
  cyl(g, 0.24, 0.24, 0.035, 0, 0.5825, 0, M.midWood, 26);
  cyl(g, 0.19, 0.19, 0.025, 0, 0.16, 0, M.darkWood, 22);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    tube(g, new THREE.Vector3(Math.cos(a) * 0.17, 0.565, Math.sin(a) * 0.17),
      new THREE.Vector3(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2), 0.018, M.darkWood, 8);
  }
  return g;
}
function fbConsole() {
  const g = new THREE.Group();
  box(g, 1.44, 0.04, 0.46, 0, 0.82, 0, M.midWood);
  box(g, 1.36, 0.62, 0.4, 0, 0.49, 0, M.darkWood);
  [-0.34, 0.34].forEach((x) => {
    box(g, 0.6, 0.5, 0.025, x, 0.49, 0.205, M.midWood);
    box(g, 0.48, 0.38, 0.014, x, 0.49, 0.22, M.darkWood);
    sph(g, 0.02, x > 0 ? x - 0.24 : x + 0.24, 0.49, 0.245, M.brass, 12, 10);
  });
  [[-0.62, -0.16], [0.62, -0.16], [-0.62, 0.16], [0.62, 0.16]].forEach(([x, z]) =>
    cyl(g, 0.024, 0.032, 0.18, x, 0.09, z, M.darkWood, 10));
  return g;
}
function fbBookcase() {
  const g = new THREE.Group();
  const w = 0.78, h = 1.92, d = 0.34;
  box(g, 0.04, h, d, -w / 2 + 0.02, h / 2, 0, M.darkWood);
  box(g, 0.04, h, d, w / 2 - 0.02, h / 2, 0, M.darkWood);
  box(g, w, 0.045, d, 0, h - 0.0225, 0, M.darkWood);
  box(g, w, 0.09, d, 0, 0.045, 0, M.darkWood);
  box(g, w - 0.06, h - 0.1, 0.025, 0, h / 2, -d / 2 + 0.02, M.midWood);
  const shelfYs = [0.09, 0.55, 1.0, 1.44];
  shelfYs.forEach((y, i) => {
    if (i > 0) box(g, w - 0.08, 0.035, d - 0.05, 0, y, 0, M.darkWood);
    const top = y + (i === 0 ? 0 : 0.018);
    if (i === 2) {
      booksRow(g, -w / 2 + 0.06, top, 0.01, 0.42, 0.2);
      plant(g, 0.24, top, 0.01, 0.5, M.terracotta, 24);
    } else if (i === 3) {
      bookStack(g, -0.2, top, 0.01, 3);
      booksRow(g, 0.02, top, 0.01, 0.3, 0.2);
    } else {
      booksRow(g, -w / 2 + 0.06, top, 0.01, w - 0.14, 0.21);
    }
  });
  return g;
}
function fbLamp(hgt, shadeR) {
  const g = new THREE.Group();
  cyl(g, shadeR * 0.55, shadeR * 0.68, 0.03, 0, 0.015, 0, M.bronze, 18);
  cyl(g, 0.014, 0.014, hgt - shadeR * 1.15, 0, (hgt - shadeR * 1.15) / 2 + 0.02, 0, M.bronze, 10);
  const shade = mesh(g, new THREE.CylinderGeometry(
    shadeR * 0.72, shadeR, shadeR * 1.15, 26, 1, true), M.shade, 0, hgt - shadeR * 0.575, 0);
  shade.castShadow = false;
  const b = sph(g, shadeR * 0.3, 0, hgt - shadeR * 0.62, 0, std({
    color: 0xfff3da, emissive: 0xffc37a, emissiveIntensity: 3.2, roughness: 0.35,
  }), 14, 10);
  b.castShadow = false;
  glowSprite(g, 0, hgt - shadeR * 0.6, 0, shadeR * 3.4, 0xffbe78, 0.4);
  return g;
}

/* ================================================================
   GLB loading: fetch once per id (with timeout), tint/darken so
   nothing blows out white under warm light, bbox-fit to blueprint
   dimensions, ground at y=0. Fallback on any failure.
   ================================================================ */
function prepareGLB(obj, tint, roughMin) {
  obj.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = true; m.receiveShadow = true;
    // Clone materials so repeated placements don't compound the tint.
    m.material = Array.isArray(m.material)
      ? m.material.map((mat) => mat && mat.clone())
      : (m.material && m.material.clone());
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      if (!mat) return;
      if (mat.color) mat.color.multiply(tint);
      if ('roughness' in mat) mat.roughness = Math.max(mat.roughness ?? 0.85, roughMin);
      if ('metalness' in mat) mat.metalness = Math.min(mat.metalness ?? 0, 0.35);
      if ('envMapIntensity' in mat) mat.envMapIntensity = 0.4;
    });
  });
  return obj;
}
function fitTo(obj, w, h, d) {
  const outer = new THREE.Group();
  const bb = new THREE.Box3().setFromObject(obj);
  const size = bb.getSize(new THREE.Vector3());
  const centre = bb.getCenter(new THREE.Vector3());
  const sx = w / Math.max(size.x, 0.001);
  const sy = h / Math.max(size.y, 0.001);
  const sz = d / Math.max(size.z, 0.001);
  obj.scale.set(sx, sy, sz);
  obj.position.set(-centre.x * sx, -bb.min.y * sy, -centre.z * sz);
  outer.add(obj);
  return outer;
}

const FURNITURE = [
  // id, fallback, [w,h,d], position, rotY, tint, roughMin
  ['table', fbTable, [1.45, 0.75, 0.88], [0, 0, 0.2], 0, [0.82, 0.72, 0.6], 0.5],
  ['chairA', fbChair, [0.46, 0.92, 0.5], [-0.38, 0, -0.44], 0.05, [0.8, 0.7, 0.58], 0.6],
  ['chairB', fbChair, [0.46, 0.92, 0.5], [0.38, 0, -0.44], -0.04, [0.8, 0.7, 0.58], 0.6],
  ['chairB', fbChair, [0.46, 0.92, 0.5], [-0.38, 0, 0.84], Math.PI - 0.06, [0.8, 0.7, 0.58], 0.6],
  ['chairA', fbChair, [0.46, 0.92, 0.5], [0.38, 0, 0.84], Math.PI + 0.05, [0.8, 0.7, 0.58], 0.6],
  ['sofa', () => fbSofaLike(1.9, 2), [0.92, 0.88, 1.9], [2.29, 0, 0.32], 0, [0.6, 0.52, 0.44], 0.9],
  ['armchair', () => fbSofaLike(0.85, 1), [0.85, 0.95, 0.85], [-2.02, 0, 1.18], 2.35, [0.66, 0.57, 0.48], 0.9],
  ['sideTable', fbSideTable, [0.48, 0.6, 0.48], [2.35, 0, 1.52], 0, [0.8, 0.7, 0.58], 0.6],
  ['console', fbConsole, [1.4, 0.84, 0.42], [0.32, 0, -1.76], 0, [0.78, 0.68, 0.56], 0.6],
  ['bookcase', fbBookcase, [0.78, 1.92, 0.34], [-0.8, 0, -1.8], 0, [0.78, 0.68, 0.56], 0.65],
  ['tableLamp', () => fbLamp(0.52, 0.15), [0.3, 0.52, 0.3], [-0.18, 0.84, -1.76], 0, [0.92, 0.82, 0.66], 0.8],
  ['tableLamp', () => fbLamp(0.52, 0.15), [0.3, 0.52, 0.3], [2.35, 0.6, 1.52], 0, [0.92, 0.82, 0.66], 0.8],
  ['floorLamp', () => fbLamp(1.6, 0.19), [0.38, 1.6, 0.38], [-2.46, 0, -0.18], 0, [0.92, 0.82, 0.66], 0.8],
];
// Note on sofa/armchair: source models face +Z with length along X, so
// they are fitted in that orientation then rotated into place below.
const ROTATE_IN_PLACE = { sofa: -Math.PI / 2 };

async function loadFurniture(g, onProgress) {
  const ids = [...new Set(FURNITURE.map((f) => f[0]))];
  const loader = new GLTFLoader();
  const sources = new Map();
  let done = 0;
  await Promise.all(ids.map(async (id) => {
    try {
      let timer;
      const gltf = await Promise.race([
        loader.loadAsync(CDN(ASSET[id])),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 14000); }),
      ]).finally(() => clearTimeout(timer));
      sources.set(id, gltf.scene);
    } catch (err) {
      console.warn(`[room] furniture "${id}" failed, using procedural fallback`, err);
      sources.set(id, null);
    }
    done++;
    if (onProgress) onProgress(0.1 + 0.85 * (done / ids.length), `furniture ${done}/${ids.length}`);
  }));

  const placed = {};
  FURNITURE.forEach(([id, fallback, dims, pos, ry, tint, roughMin]) => {
    let outer;
    const src = sources.get(id);
    if (src) {
      const inst = prepareGLB(src.clone(true),
        new THREE.Color(tint[0], tint[1], tint[2]), roughMin);
      // Sofa is fitted length-along-X then rotated to face the table.
      const fitDims = id === 'sofa' ? [dims[2], dims[1], dims[0]] : dims;
      outer = fitTo(inst, fitDims[0], fitDims[1], fitDims[2]);
      if (id === 'tableLamp' || id === 'floorLamp') {
        // Warm emissive core + halo inside the shade (GLB shades are unlit).
        const shadeY = dims[1] * 0.82;
        const core = sph(outer, 0.032, 0, shadeY, 0, std({
          color: 0xfff3da, emissive: 0xffc37a, emissiveIntensity: 3.2, roughness: 0.35,
        }), 14, 10);
        core.castShadow = false;
        glowSprite(outer, 0, shadeY, 0, id === 'floorLamp' ? 0.75 : 0.55, 0xffbe78, 0.38);
      }
    } else {
      outer = fallback();
      if (id === 'sofa') outer.rotation.y = 0; // fallback built length-along-X too
    }
    const holder = new THREE.Group();
    holder.position.set(pos[0], pos[1], pos[2]);
    holder.rotation.y = ry + (ROTATE_IN_PLACE[id] || 0);
    holder.add(outer);
    g.add(holder);
    (placed[id] = placed[id] || []).push(holder);
  });
  return placed;
}

/* ================================================================
   Dressing that depends on furniture positions: plaid throw +
   cushions on the sofa, sideboard styling, mug, garlands.
   ================================================================ */
function buildDressing(g, garlandBulbs) {
  // Plaid throw draped over the sofa back (sofa back top ~y0.88 at x~2.6).
  const profile = [
    [2.74, 0.42], [2.73, 0.78], [2.66, 0.92], [2.56, 0.95],
    [2.47, 0.88], [2.44, 0.6], [2.42, 0.44],
  ];
  const zC = 0.72, zW = 0.6, segU = 22, segV = 30;
  const curve = new THREE.CatmullRomCurve3(
    profile.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const positions = [], uvs = [], indices = [];
  for (let j = 0; j <= segV; j++) {
    const p = curve.getPoint(j / segV);
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const ripple = Math.sin(u * Math.PI * 7) * 0.016;
      positions.push(p.x + ripple, p.y + Math.abs(ripple) * 0.4, zC - zW / 2 + u * zW);
      uvs.push(u * 1.6, (j / segV) * 1.6);
    }
  }
  for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
    const a = j * (segU + 1) + i, b = a + 1, c = a + segU + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const throwGeo = new THREE.BufferGeometry();
  throwGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  throwGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  throwGeo.setIndex(indices);
  throwGeo.computeVertexNormals();
  mesh(g, throwGeo, M.plaid, 0, 0, 0);

  // Tree-motif cushion + rust cushion against the sofa back, facing -X.
  const cushionMats = [M.creamFabric, M.creamFabric, M.creamFabric, M.creamFabric,
    std({ map: cushionTex, roughness: 0.96 }), M.creamFabric];
  const cushion = mesh(g, new THREE.BoxGeometry(0.44, 0.44, 0.14), cushionMats, 2.45, 0.66, -0.08);
  cushion.rotation.set(-0.14, -Math.PI / 2, 0.05);
  const cushion2 = box(g, 0.42, 0.42, 0.13, 2.47, 0.64, 1.08, M.redFabric);
  cushion2.rotation.set(-0.14, -Math.PI / 2, -0.06);
  // Small plaid cushion on the armchair.
  const ac = box(g, 0.36, 0.36, 0.12, -2.14, 0.62, 1.3, M.plaid);
  ac.rotation.set(-0.15, 2.35, 0.08);

  // Sideboard styling (top y=0.84): deer, books, plant, bowl, garland.
  deer(g, 0.64, 0.84, -1.74, -2.45, 0.92);
  bookStack(g, 0.24, 0.84, -1.8, 3, 0.12);
  plant(g, 0.96, 0.84, -1.8, 0.55, M.ceramic, 26);
  const bowl = cyl(g, 0.085, 0.045, 0.05, 0.02, 0.865, -1.66, M.brass, 20);
  bowl.castShadow = false;
  for (let i = 0; i < 4; i++) {
    sph(g, 0.026, 0.02 + rr(-0.035, 0.035), 0.9, -1.66 + rr(-0.035, 0.035),
      std({ color: pick([0xa4133c, 0xd9a441, 0xc0272d]), roughness: 0.3, metalness: 0.6 }), 12, 10);
  }
  garland(g,
    new THREE.Vector3(-0.34, 0.86, -1.52),
    new THREE.Vector3(0.98, 0.86, -1.52),
    0.05, garlandBulbs, 0.036);
  trailingPlant(g, -0.98, 1.92, -1.78, 0.85, 0.95);
  lantern(g, -0.52, 1.92, -1.82, 0.8);

  // Fairy-light swag on the back wall above the sideboard picture.
  stringLights(g,
    new THREE.Vector3(-0.42, 2.42, -1.9),
    new THREE.Vector3(1.06, 2.42, -1.9),
    13, 0.11, garlandBulbs);

  // Mug + book on the sofa side table.
  const mug = new THREE.Group(); mug.position.set(2.22, 0.6, 1.38); g.add(mug);
  cyl(mug, 0.042, 0.036, 0.095, 0, 0.048, 0,
    std({ color: 0xa4133c, roughness: 0.35 }), 18);
  cyl(mug, 0.038, 0.038, 0.008, 0, 0.092, 0,
    std({ color: 0x3a2415, roughness: 0.25 }), 18).castShadow = false;
  const handle = mesh(mug, new THREE.TorusGeometry(0.028, 0.007, 8, 18),
    std({ color: 0xa4133c, roughness: 0.35 }), 0.048, 0.05, 0);
  handle.rotation.z = 0.2;
  bookStack(g, 2.48, 0.6, 1.66, 2, -0.4);
}

function buildContactShadows(g) {
  const shadows = [];
  const disc = (x, z, sx, sz, y = 0.006, opacity = 0.52) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32),
      new THREE.MeshBasicMaterial({
        map: contactTex, transparent: true, opacity, depthWrite: false,
      }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.scale.set(sx, sz, 1);
    m.renderOrder = 1;
    g.add(m);
    shadows.push(m);
    return m;
  };
  disc(0, 0.2, 2.15, 1.5, 0.016, 0.55);        // table + chairs (over rug)
  disc(2.3, 0.32, 1.35, 2.35);                 // sofa
  disc(1.85, -1.35, 1.55, 1.55);               // tree
  disc(-1.8, -1.62, 1.95, 1.05);               // fireplace
  disc(-2.02, 1.18, 1.25, 1.25);               // armchair
  disc(0.32, -1.72, 1.7, 0.75);                // sideboard
  disc(-0.8, -1.76, 1.05, 0.65);               // bookcase
  disc(2.35, 1.52, 0.75, 0.75);                // side table
  disc(-2.46, -0.18, 0.6, 0.6);                // floor lamp
  return shadows;
}

/* ================================================================
   Public entry point
   ================================================================ */
export async function buildRoom(scene, onProgress) {
  const group = new THREE.Group();
  group.name = 'christmas-room';
  const flames = [], treeBulbs = [], garlandBulbs = [];

  if (onProgress) onProgress(0.04, 'building room');
  buildShell(group);
  const win = buildWindow(group, garlandBulbs);
  const fireplaceAnchor = buildFireplace(group, flames, garlandBulbs);
  const treeAnchor = buildTree(group, treeBulbs);
  buildWreath(group, garlandBulbs);
  buildShelves(group, garlandBulbs);
  const pendantAnchor = buildPendant(group);
  buildWallDecor(group);

  await loadFurniture(group, onProgress);
  buildDressing(group, garlandBulbs);
  const contactShadows = buildContactShadows(group);

  if (scene) scene.add(group);
  if (onProgress) onProgress(1, 'room ready');

  const tableTopY = 0.75; // table is bbox-fitted to exactly this height
  return {
    group,
    tableTopY,
    tableCenter: new THREE.Vector3(0, tableTopY, 0.2),
    anchors: {
      fireplace: fireplaceAnchor,
      tree: treeAnchor,
      sofa: new THREE.Vector3(2.29, 0.68, 0.32),
      window: win.anchor,
      pendant: pendantAnchor,
    },
    flames,
    treeBulbs,
    garlandBulbs,
    snow: win.snow,
    contactShadows,
  };
}
