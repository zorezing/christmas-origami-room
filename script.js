// Christmas Origami Room — real 3D (Three.js)
// Room + furniture: free CC0 GLB models from 3DAssets.dev
// Origami animals: free CC BY 4.0 GLB models from vinish.dev
// Camera: GSAP ScrollTrigger scrubs a dolly + pan path over the desk.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

gsap.registerPlugin(ScrollTrigger);

/* ---------------- cover snow + tear ---------------- */
const snowEl = document.getElementById('snow');
for (let i = 0; i < 90; i++) {
  const f = document.createElement('i'), s = 2 + Math.random() * 5;
  f.style.cssText = `left:${Math.random()*100}%;width:${s}px;height:${s}px;animation-duration:${5+Math.random()*7}s;animation-delay:${-Math.random()*8}s`;
  snowEl.appendChild(f);
}
const cover = document.getElementById('cover');
document.body.style.overflow = 'hidden';
cover.addEventListener('click', () => {
  cover.classList.add('torn');
  document.body.style.overflow = '';
  setTimeout(() => cover.classList.add('gone'), 1500);
}, { once: true });

/* ---------------- renderer / scene ---------------- */
const canvas = document.getElementById('scene3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x140a05);
scene.fog = new THREE.Fog(0x140a05, 12, 26);

const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 60);
camera.position.set(4.6, 2.5, 5.6);
const lookTarget = new THREE.Vector3(0, 0.95, -0.4); // what the camera aims at (animated)

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------------- lights (warm room) ---------------- */
scene.add(new THREE.AmbientLight(0xffd9b0, 0.35));
const key = new THREE.DirectionalLight(0xffe3c0, 1.1);       // soft window-ish key
key.position.set(-4, 5, 3); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -6; key.shadow.camera.right = 6;
key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
scene.add(key);
const lampLight = new THREE.PointLight(0xffb45e, 14, 9, 1.8); // floor lamp glow
lampLight.position.set(-2.7, 1.7, -1.6); scene.add(lampLight);
const fireLight = new THREE.PointLight(0xff7a2c, 10, 7, 1.8); // fireplace (flickers)
fireLight.position.set(2.9, 0.7, -2.2); scene.add(fireLight);
const deskLight = new THREE.PointLight(0xffd9a0, 6, 4, 1.8);  // warm pool over desk
deskLight.position.set(0, 2.1, 0.4); scene.add(deskLight);

/* ---------------- procedural textures ---------------- */
function canvasTexture(draw, w = 512, h = 512, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const woodTex = canvasTexture((g, w, h) => {           // floor planks
  g.fillStyle = '#6e4526'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = `hsl(${26 + Math.random()*8},48%,${26 + Math.random()*10}%)`;
    g.fillRect(0, y, w, 62);
    g.strokeStyle = 'rgba(40,20,8,.55)';
    for (let i = 0; i < 26; i++) { g.beginPath(); const yy = y + Math.random()*62;
      g.moveTo(0, yy); g.bezierCurveTo(w*.3, yy+4, w*.7, yy-4, w, yy); g.stroke(); }
    g.fillStyle = 'rgba(30,15,5,.8)'; g.fillRect(Math.random()*w, y, 3, 64);
  }
}, 512, 512, 3, 3);
const wallTex = canvasTexture((g, w, h) => {           // warm plaster + subtle stripes
  g.fillStyle = '#7c4a34'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 42) { g.fillStyle = 'rgba(255,220,180,.05)'; g.fillRect(x, 0, 20, h); }
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${Math.random()<.5?0:255},200,160,${Math.random()*.05})`;
    g.fillRect(Math.random()*w, Math.random()*h, 2, 2); }
}, 512, 512, 4, 2);

/* ---------------- room shell ---------------- */
const ROOM = { w: 9, h: 3.4, d: 7 };
const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d),
  new THREE.MeshStandardMaterial({ map: woodTex, roughness: .75 }));
floor.rotation.x = -Math.PI/2; floor.receiveShadow = true; scene.add(floor);

const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: .95 });
function wall(w, h, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
  m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m); return m;
}
wall(ROOM.w, ROOM.h, 0, ROOM.h/2, -ROOM.d/2, 0);              // back
wall(ROOM.d, ROOM.h, -ROOM.w/2, ROOM.h/2, 0, Math.PI/2);      // left
wall(ROOM.d, ROOM.h,  ROOM.w/2, ROOM.h/2, 0, -Math.PI/2);     // right
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d),
  new THREE.MeshStandardMaterial({ color: 0x5a3a28, roughness: 1 }));
ceil.rotation.x = Math.PI/2; ceil.position.y = ROOM.h; scene.add(ceil);

/* window on back-left wall, snowy night outside */
const winGroup = new THREE.Group(); winGroup.position.set(-2.9, 1.85, -ROOM.d/2 + 0.03);
const night = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.1),
  new THREE.MeshBasicMaterial({ color: 0x14263f }));
winGroup.add(night);
const moon = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24),
  new THREE.MeshBasicMaterial({ color: 0xf4ecd8 }));
moon.position.set(-0.45, 0.62, 0.01); winGroup.add(moon);
const frameMat = new THREE.MeshStandardMaterial({ color: 0x3d2415, roughness: .8 });
[[0,1.08,1.82,.1],[0,-1.08,1.82,.1],[-.88,0,.1,2.26],[.88,0,.1,2.26],[0,0,.06,2.1],[0,0,1.7,.06]]
.forEach(([x,y,w,h]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w,h,.07), frameMat);
  b.position.set(x,y,.03); winGroup.add(b); });
scene.add(winGroup);
// falling snow outside the window
const snowGeo = new THREE.BufferGeometry();
const snowPos = new Float32Array(600 * 3);
for (let i = 0; i < 600; i++) {
  snowPos[i*3] = -3.8 + Math.random()*1.8;
  snowPos[i*3+1] = Math.random()*3.2;
  snowPos[i*3+2] = -ROOM.d/2 - 0.25 - Math.random()*0.8;
}
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowPts = new THREE.Points(snowGeo,
  new THREE.PointsMaterial({ color: 0xffffff, size: 0.022, transparent: true, opacity: .9 }));
scene.add(snowPts);

/* fireplace on back-right */
const fire = new THREE.Group(); fire.position.set(2.95, 0, -ROOM.d/2 + 0.28);
const brick = new THREE.MeshStandardMaterial({ color: 0x7a3b2e, roughness: .95 });
const fb = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, .5), brick);
fb.position.y = .95; fb.castShadow = fb.receiveShadow = true; fire.add(fb);
const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.7, .09, .62),
  new THREE.MeshStandardMaterial({ color: 0x54301c, roughness: .7 }));
mantel.position.y = 1.95; fire.add(mantel);
const mouth = new THREE.Mesh(new THREE.BoxGeometry(.86, .95, .1),
  new THREE.MeshBasicMaterial({ color: 0x180a04 }));
mouth.position.set(0, .55, .22); fire.add(mouth);
const flames = [];
for (let i = 0; i < 7; i++) {
  const f = new THREE.Mesh(new THREE.ConeGeometry(.09 + Math.random()*.07, .5 + Math.random()*.35, 7),
    new THREE.MeshBasicMaterial({ color: i % 2 ? 0xf4842c : 0xffd75e, transparent: true, opacity: .92 }));
  f.position.set(-.26 + i*.085, .42, .3); fire.add(f); flames.push(f);
}
[-.5, .5].forEach((x, i) => {  // stockings
  const s = new THREE.Mesh(new THREE.BoxGeometry(.15, .42, .05),
    new THREE.MeshStandardMaterial({ color: i ? 0x256b44 : 0xc1272d, roughness: .9 }));
  s.position.set(x, 1.66, .3); fire.add(s);
});
scene.add(fire);

/* christmas tree, left corner */
const tree = new THREE.Group(); tree.position.set(-3.7, 0, -2.4);
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.09, .12, .5, 10),
  new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1 }));
trunk.position.y = .25; tree.add(trunk);
[[1.05,1.5,.95],[.82,1.3,1.55],[.58,1.1,2.1],[.34,.85,2.6]].forEach(([r,h,y]) => {
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 22),
    new THREE.MeshStandardMaterial({ color: 0x1f5c3a, roughness: .95, flatShading: true }));
  cone.position.y = y; cone.castShadow = true; tree.add(cone);
});
const star = new THREE.Mesh(new THREE.OctahedronGeometry(.17),
  new THREE.MeshStandardMaterial({ color: 0xffd75e, emissive: 0xcc9900, emissiveIntensity: .9 }));
star.position.y = 3.18; star.scale.y = 1.5; tree.add(star);
const bulbColors = [0xe63946, 0xffd75e, 0xf4a261, 0x7bd88f, 0x6ec6ff];
const treeBulbs = [];
for (let i = 0; i < 90; i++) {           // spiral of lights + baubles
  const t = i / 90, ang = t * Math.PI * 9, r = 1.02 * (1 - t * .78), y = .55 + t * 2.45;
  const b = new THREE.Mesh(new THREE.SphereGeometry(i % 4 === 0 ? .05 : .028, 10, 10),
    new THREE.MeshStandardMaterial({ color: bulbColors[i % 5],
      emissive: bulbColors[i % 5], emissiveIntensity: i % 4 === 0 ? .25 : 1.6, roughness: .3 }));
  b.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
  tree.add(b); if (i % 4 !== 0) treeBulbs.push(b);
}
[[.55,.35,0xc1272d],[-.5,.3,0x256b44],[.1,.62,0xf4a261]].forEach(([x,z,c]) => {  // gifts
  const g = new THREE.Mesh(new THREE.BoxGeometry(.42,.3,.42),
    new THREE.MeshStandardMaterial({ color: c, roughness: .6 }));
  g.position.set(x, .15, z); g.rotation.y = Math.random(); g.castShadow = true; tree.add(g);
});
scene.add(tree);

/* garland of lights across the back wall */
for (let i = 0; i < 40; i++) {
  const x = -4.2 + i * (8.4/39), y = 3.05 - Math.abs(Math.sin(i * .55)) * .28;
  const b = new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 8),
    new THREE.MeshStandardMaterial({ color: bulbColors[i % 5], emissive: bulbColors[i % 5], emissiveIntensity: 1.8 }));
  b.position.set(x, y, -ROOM.d/2 + .12); scene.add(b); treeBulbs.push(b);
}

/* ---------------- load free GLB models ---------------- */
const manager = new THREE.LoadingManager();
const bar = document.getElementById('load-bar'), loadText = document.getElementById('load-text');
manager.onProgress = (url, done, total) => {
  bar.style.width = `${(done/total)*100}%`;
  loadText.textContent = `loading models ${done}/${total}`;
};
manager.onLoad = () => document.getElementById('loader').classList.add('done');
const loader = new GLTFLoader(manager);
const CDN = id => `https://cdn.3dassets.dev/assets/${id}/v1/model.glb`;      // CC0 furniture
const PAPER = n => `https://vinish-models.pages.dev/papercraft/${n}.glb`;     // CC BY origami

function place(url, x, y, z, ry = 0, s = 1) {
  return loader.loadAsync(url).then(g => {
    const o = g.scene;
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(o); return o;
  }).catch(e => console.warn('model failed', url, e));
}

// furniture (metre scale, origin at floor centre)
place(CDN(38791), 0, 0, -0.3);                    // dining table = the desk (top y≈0.77)
place(CDN(38784), -0.65, 0, 0.55, Math.PI);       // chair front-left
place(CDN(38785),  0.65, 0, 0.55, Math.PI);       // chair front-right
place(CDN(38784),  0, 0, -1.15, 0);               // chair back
place(CDN(38778), -2.6, 0, 1.55, Math.PI + .5);  // sofa
place(CDN(38780),  2.75, 0, 1.35, Math.PI - .55);// armchair
place(CDN(38814),  0, 0.005, 0.35);               // rug under desk
place(CDN(38796), -2.7, 0, -1.6);                 // floor lamp
place(CDN(38810),  4.18, 0, -0.6, -Math.PI/2);    // bookcase right wall
place(CDN(38799), -0.82, 0.77, -0.62);            // table lamp on desk
place(CDN(38793),  2.0, 0, 1.9);                  // side table

/* origami animals on the desk (desk top y = 0.77) */
const DESK_Y = 0.775;
const ANIMALS = [
  { id:'crane', file:'origami-paper-crane',  x:-0.55, z:-0.18, ry:.5,  s:1.5,
    title:'🕊️ Origami Crane', body:'The classic of origami, folded in red paper with spread wings. Legend says 1,000 of these grant a wish — this one wishes you a warm Christmas.', meta:'Real folded-paper 3D model · CC BY vinish.dev' },
  { id:'fox', file:'papercraft-fox', x:-0.08, z:-0.42, ry:.15, s:1.15,
    title:'🦊 Papercraft Fox', body:'A faceted sitting fox in orange paper with a white chest and curled tail, sitting like it owns the desk.', meta:'Real papercraft 3D model · CC BY vinish.dev' },
  { id:'frog', file:'origami-jumping-frog', x:0.38, z:-0.12, ry:-.4, s:1.6,
    title:'🐸 Origami Jumping Frog', body:'Press its back and it jumps — the toy every origami beginner folds second, right after the boat.', meta:'Real folded-paper 3D model · CC BY vinish.dev' },
  { id:'whale', file:'papercraft-whale', x:0.72, z:-0.5, ry:-.9, s:.95,
    title:'🐳 Papercraft Whale', body:'A navy paper whale with a pale belly and a paper water spout, visiting the desk for the holidays.', meta:'Real papercraft 3D model · CC BY vinish.dev' },
  { id:'boat', file:'origami-paper-boat', x:0.12, z:0.02, ry:.9, s:1.35,
    title:'⛵ Origami Boat', body:'The first thing most of us ever folded. Blue hull, tall white sail, sharp creases.', meta:'Real folded-paper 3D model · CC BY vinish.dev' },
];
const animalMeshes = [];
ANIMALS.forEach(a => {
  place(PAPER(a.file), a.x, DESK_Y, a.z, a.ry, a.s).then(o => {
    if (!o) return;
    o.traverse(m => { if (m.isMesh) { m.userData.animal = a.id; animalMeshes.push(m); } });
    a.obj = o;
  });
});

/* cocoa mug + candle on the desk (small procedural props) */
const mug = new THREE.Group(); mug.position.set(-0.35, DESK_Y, 0.08);
const cup = new THREE.Mesh(new THREE.CylinderGeometry(.045,.04,.09,20),
  new THREE.MeshStandardMaterial({ color:0xc1272d, roughness:.35 }));
cup.position.y = .045; cup.castShadow = true; mug.add(cup);
const cocoa = new THREE.Mesh(new THREE.CircleGeometry(.04,20),
  new THREE.MeshStandardMaterial({ color:0x4a2a14, roughness:.25 }));
cocoa.rotation.x = -Math.PI/2; cocoa.position.y = .088; mug.add(cocoa);
scene.add(mug);
const candle = new THREE.Group(); candle.position.set(0.88, DESK_Y, -0.05);
const wax = new THREE.Mesh(new THREE.CylinderGeometry(.028,.03,.11,16),
  new THREE.MeshStandardMaterial({ color:0xfdf6e3, roughness:.6 }));
wax.position.y = .055; candle.add(wax);
const flame = new THREE.Mesh(new THREE.ConeGeometry(.014,.05,10),
  new THREE.MeshBasicMaterial({ color:0xffc94d }));
flame.position.y = .135; candle.add(flame);
const candleLight = new THREE.PointLight(0xffb45e, 1.6, 1.6, 2);
candleLight.position.y = .18; candle.add(candleLight);
scene.add(candle);

/* ---------------- inspect card ---------------- */
const card = document.getElementById('card');
function inspect(id) {
  const a = ANIMALS.find(x => x.id === id); if (!a) return;
  document.getElementById('card-title').textContent = a.title;
  document.getElementById('card-body').textContent = a.body;
  document.getElementById('card-meta').textContent = a.meta;
  card.hidden = false;
}
document.getElementById('card-close').onclick = () => card.hidden = true;

const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
canvas.addEventListener('pointerdown', e => {
  mouse.set((e.clientX/innerWidth)*2-1, -(e.clientY/innerHeight)*2+1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(animalMeshes, false)[0];
  if (hit) inspect(hit.object.userData.animal);
});

/* ---------------- camera path: dolly in + pan across the desk ----------------
   Scroll scrubs through keyframes: wide room → walk to desk →
   glide left→right over the desktop, pausing at each origami →
   rise and pull back for a top-down farewell.                        */
const shots = [
  { pos:[4.6,2.5,5.6],   look:[0,0.95,-0.4] },   // wide establishing
  { pos:[2.6,1.9,3.4],   look:[0,0.85,-0.3] },   // dolly in
  { pos:[0.9,1.45,1.7],  look:[-0.2,0.82,-0.3] },// arrive at desk edge
  { pos:[-0.95,1.18,0.62], look:[-0.55,0.86,-0.18], animal:'crane' },
  { pos:[-0.42,1.15,0.45], look:[-0.08,0.88,-0.42], animal:'fox' },
  { pos:[0.05,1.12,0.62],  look:[0.38,0.84,-0.12],  animal:'frog' },
  { pos:[0.42,1.16,0.35],  look:[0.72,0.88,-0.5],   animal:'whale' },
  { pos:[0.55,1.2,0.85],   look:[0.12,0.83,0.02],   animal:'boat' },
  { pos:[1.7,2.3,2.6],   look:[0,0.8,-0.3] },    // rise + pull back
  { pos:[3.4,2.7,4.6],   look:[-0.4,1.0,-0.8] }, // farewell wide
];
const tl = gsap.timeline({
  scrollTrigger: { trigger:'#scroll-space', start:'top top', end:'bottom bottom', scrub:0.7 }
});
shots.slice(1).forEach((s, i) => {
  tl.to(camera.position, { x:s.pos[0], y:s.pos[1], z:s.pos[2], duration:1, ease:'power1.inOut' }, i)
    .to(lookTarget, { x:s.look[0], y:s.look[1], z:s.look[2], duration:1, ease:'power1.inOut',
        onComplete: () => { if (s.animal) inspect(s.animal); } }, i);
});
gsap.to('#hint', { opacity:0, scrollTrigger:{ trigger:'#scroll-space', start:'top top', end:'12% top', scrub:true } });

/* ---------------- render loop (flicker, twinkle, snow) ---------------- */
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  fireLight.intensity = 9 + Math.sin(t*11)*1.6 + Math.sin(t*23+1)*1.2;
  flames.forEach((f,i) => { f.scale.y = 1 + Math.sin(t*9 + i*1.7)*.22; f.rotation.z = Math.sin(t*7+i)*.08; });
  flame.scale.y = 1 + Math.sin(t*13)*.18;
  candleLight.intensity = 1.5 + Math.sin(t*13)*.25;
  treeBulbs.forEach((b,i) => b.material.emissiveIntensity = 1.2 + Math.sin(t*2.4 + i*1.3)*.9);
  star.rotation.y = t * .6;
  const p = snowGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i) - .0035; if (y < 0) y = 3.2;
    p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t + i)*.0006);
  }
  p.needsUpdate = true;
  ANIMALS.forEach((a,i) => { if (a.obj && a.id==='crane') a.obj.position.y = DESK_Y + Math.sin(t*1.6)*.012; });
  camera.lookAt(lookTarget);
  renderer.render(scene, camera);
});
