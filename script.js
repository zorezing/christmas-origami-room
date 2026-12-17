// Christmas Origami Room v4 — layout from zore's reference board (5.5m x 4.0m)
// Origami: hand-authored folded-paper facet figures (PAPERFOLD two-homes method).
// Every vertex has a SHEET home (flat square, note texture inside) and a FOLD
// home (3D animal). Unfolding = staged interpolation sheet<->fold with arc lift,
// so it opens like real paper, never shatters. Front = coloured paper,
// back = cream inside with "i love you" (custom shader, gl_FrontFacing).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

gsap.registerPlugin(ScrollTrigger);

/* ---------- tear cover ---------- */
const snowEl = document.getElementById('snow');
for (let i = 0; i < 90; i++) {
  const f = document.createElement('i'), s = 2 + Math.random() * 5;
  f.style.cssText = `left:${Math.random()*100}%;width:${s}px;height:${s}px;animation-duration:${5+Math.random()*7}s;animation-delay:${-Math.random()*8}s`;
  snowEl.appendChild(f);
}
const cover = document.getElementById('cover');
document.body.style.overflow = 'hidden';
cover.addEventListener('click', () => {
  cover.classList.add('torn'); document.body.style.overflow = ''; document.getElementById('loader').classList.add('done');
  setTimeout(() => cover.classList.add('gone'), 1500);
}, { once: true });

/* ---------- renderer / scene / camera (front, slightly down) ---------- */
const canvas = document.getElementById('scene3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene();
const pmrem=new THREE.PMREMGenerator(renderer);
scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;
scene.environmentIntensity=.16;
scene.background = new THREE.Color(0x1a0e06);
const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 60);
camera.position.set(0, 2.35, 4.9);
const lookTarget = new THREE.Vector3(-0.2, 0.85, -0.9);
const composer=new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,camera));
const bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.22,.5,.88);
composer.addPass(bloom); composer.addPass(new OutputPass());
function resize() {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth,innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------- warm lighting like the reference ---------- */
scene.add(new THREE.AmbientLight(0xffd9b0, 0.32));
scene.add(new THREE.HemisphereLight(0xffe6c8, 0x4a2a18, 0.55));
const pendantLight = new THREE.PointLight(0xffc37a, 13, 10, 1.7);
pendantLight.position.set(-0.55, 2.05, -0.15); pendantLight.castShadow = true;
pendantLight.shadow.mapSize.set(1024, 1024); scene.add(pendantLight);
const fireLight = new THREE.PointLight(0xff7a2c, 13, 8, 1.7);
fireLight.position.set(-1.85, 0.75, -1.45); scene.add(fireLight);
const sofaLamp = new THREE.PointLight(0xffb45e, 5.5, 6, 1.8);
sofaLamp.position.set(2.35, 1.25, 0.95); scene.add(sofaLamp);
const treeGlow = new THREE.PointLight(0xffd9a0, 6, 5, 1.8);
treeGlow.position.set(1.75, 1.5, -1.35); scene.add(treeGlow);

/* contact shadows: soft AO discs grounding furniture */
function contactShadow(x,z,rx,rz,op=.42){
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d'), gr=g.createRadialGradient(64,64,4,64,64,62);
  gr.addColorStop(0,'rgba(0,0,0,.85)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(rx*2,rz*2),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,opacity:op,depthWrite:false}));
  m.rotation.x=-Math.PI/2; m.position.set(x,.012,z); m.renderOrder=1; scene.add(m);
}
contactShadow(-.55,-.15,1.5,1.05,.5);   // table+chairs
contactShadow(2.18,.15,.75,1.25,.45);   // sofa
contactShadow(-1.95,1.15,.7,.7,.4);     // armchair
contactShadow(1.85,-1.35,.85,.85,.45);  // tree
contactShadow(-1.9,-1.7,1.0,.55,.45);   // fireplace
/* ---------- procedural textures ---------- */
function canvasTexture(draw, w = 512, h = 512, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace; return t;
}
const woodTex = canvasTexture((g, w, h) => {
  g.fillStyle = '#7a4e2a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = `hsl(${27+Math.random()*7},52%,${30+Math.random()*9}%)`; g.fillRect(0, y, w, 62);
    g.strokeStyle = 'rgba(50,26,10,.5)';
    for (let i = 0; i < 22; i++) { g.beginPath(); const yy = y + Math.random()*62;
      g.moveTo(0, yy); g.bezierCurveTo(w*.3, yy+4, w*.7, yy-4, w, yy); g.stroke(); }
  }
}, 512, 512, 3, 2.2);
const wallTex = canvasTexture((g, w, h) => {
  g.fillStyle = '#c9a37e'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(120,80,50,${Math.random()*.06})`;
    g.fillRect(Math.random()*w, Math.random()*h, 2, 2); }
}, 512, 512, 3, 1.6);
const stoneTex = canvasTexture((g, w, h) => {
  g.fillStyle = '#6b5a4a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 52) for (let x = -30; x < w; x += 92) {
    const ox = x + ((y/52) % 2) * 46;
    g.fillStyle = `hsl(${28+Math.random()*14},${14+Math.random()*14}%,${34+Math.random()*16}%)`;
    g.beginPath(); g.roundRect(ox+3, y+3, 86, 46, 12); g.fill();
  }
}, 512, 512, 1.6, 1.6);
const rugTex = canvasTexture((g, w, h) => {
  g.fillStyle = '#7a2e35'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d9b380'; g.lineWidth = 6; g.strokeRect(24, 24, w-48, h-48);
  g.lineWidth = 2; g.strokeRect(48, 48, w-96, h-96);
  g.fillStyle = 'rgba(217,179,128,.5)';
  for (let x = 90; x < w-60; x += 64) for (let y = 90; y < h-60; y += 64) {
    g.save(); g.translate(x, y); g.rotate(Math.PI/4); g.fillRect(-13, -13, 26, 26); g.restore();
  }
});

/* ---------- room shell: 5.5m wide x 4.0m deep (reference board) ---------- */
const ROOM = { w: 5.5, h: 2.9, d: 4.0 };
const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d),
  new THREE.MeshStandardMaterial({ map: woodTex, roughness: .65 }));
floor.rotation.x = -Math.PI/2; floor.receiveShadow = true; scene.add(floor);
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: .96 });
function wall(w, h, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
  m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m);
}
wall(ROOM.w, ROOM.h, 0, ROOM.h/2, -ROOM.d/2, 0);
wall(ROOM.d, ROOM.h, -ROOM.w/2, ROOM.h/2, 0, Math.PI/2);
wall(ROOM.d, ROOM.h,  ROOM.w/2, ROOM.h/2, 0, -Math.PI/2);
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d),
  new THREE.MeshStandardMaterial({ color: 0xe8d3b5, roughness: 1 }));
ceil.rotation.x = Math.PI/2; ceil.position.y = ROOM.h; scene.add(ceil);
// rug under the dining table
const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.1),
  new THREE.MeshStandardMaterial({ map: rugTex, roughness: 1 }));
rug.rotation.x = -Math.PI/2; rug.position.set(-0.55, 0.006, -0.15);
rug.receiveShadow = true; scene.add(rug);

/* pendant lamp over table */
const pendant = new THREE.Group(); pendant.position.set(-0.55, ROOM.h, -0.15);
const cord = new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,.75,6),
  new THREE.MeshStandardMaterial({ color: 0x2b2b2b }));
cord.position.y = -.375; pendant.add(cord);
const shade = new THREE.Mesh(new THREE.CylinderGeometry(.13,.34,.3,28,1,true),
  new THREE.MeshStandardMaterial({ color: 0x35302c, roughness:.5, metalness:.35, side:THREE.DoubleSide }));
shade.position.y = -.82; pendant.add(shade);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(.055,14,14),
  new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
bulb.position.y = -.94; pendant.add(bulb); scene.add(pendant);

/* ---------- stone fireplace, back-left (reference) ---------- */
const fire = new THREE.Group(); fire.position.set(-1.9, 0, -ROOM.d/2 + 0.26);
const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: .95 });
const fb = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.85, .5), stone);
fb.position.y = .925; fb.castShadow = fb.receiveShadow = true; fire.add(fb);
const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.75, .09, .64),
  new THREE.MeshStandardMaterial({ color: 0x5f3d22, roughness: .65 }));
mantel.position.y = 1.9; mantel.castShadow = true; fire.add(mantel);
const mouth = new THREE.Mesh(new THREE.BoxGeometry(.88, .92, .12),
  new THREE.MeshBasicMaterial({ color: 0x180a04 }));
mouth.position.set(0, .56, .21); fire.add(mouth);
const flames = [];
[[-.16,.1,.5],[.14,-.06,.42],[0,.22,.34]].forEach(([x,rz,len])=>{ // logs
  const log=new THREE.Mesh(new THREE.CylinderGeometry(.05,.055,len,9),
    new THREE.MeshStandardMaterial({ color:0x3d2412, roughness:1 }));
  log.rotation.z=Math.PI/2+rz; log.position.set(x,.17,.3); fire.add(log); });
for (let i = 0; i < 9; i++) { // soft layered teardrop flames, additive
  const layer=i%3, f = new THREE.Mesh(new THREE.SphereGeometry(.11-layer*.025,12,12),
    new THREE.MeshBasicMaterial({ color:[0xd9480f,0xf48c06,0xffd75e][layer],
      transparent:true, opacity:.5+layer*.16, blending:THREE.AdditiveBlending, depthWrite:false }));
  f.scale.set(1,2.1+Math.random()*.7,.55);
  f.position.set(-.26+i*.065, .42+layer*.05, .3); f.userData.baseY=f.scale.y; fire.add(f); flames.push(f);
}
{ // radial glow sprite in firebox
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d'), gr=g.createRadialGradient(64,64,2,64,64,62);
  gr.addColorStop(0,'rgba(255,170,60,.85)'); gr.addColorStop(1,'rgba(255,90,0,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({ map:new THREE.CanvasTexture(c),
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false }));
  glow.scale.set(1.25,1.05,1); glow.position.set(0,.52,.34); fire.add(glow);
}
[-.48,.48].forEach((x,i) => {  // stockings with white cuffs
  const s = new THREE.Mesh(new THREE.BoxGeometry(.17,.46,.05),
    new THREE.MeshStandardMaterial({ color:0xb01e28, roughness:.95 }));
  s.position.set(x,1.58,.3); fire.add(s);
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(.19,.11,.055),
    new THREE.MeshStandardMaterial({ color:0xfdf6e3, roughness:.95 }));
  cuff.position.set(x,1.83,.3); fire.add(cuff);
  const toe = new THREE.Mesh(new THREE.BoxGeometry(.2,.13,.05),
    new THREE.MeshStandardMaterial({ color:0xb01e28, roughness:.95 }));
  toe.position.set(x+.05,1.38,.3); fire.add(toe);
});
scene.add(fire);

/* framed pictures + wreath */
function picture(x, y, z, ry, w=.62, h=.78, hue=210) {
  const g = new THREE.Group(); g.position.set(x,y,z); g.rotation.y = ry;
  const fr = new THREE.Mesh(new THREE.BoxGeometry(w+.07,h+.07,.04),
    new THREE.MeshStandardMaterial({ color:0x4a2f1a, roughness:.6 }));
  g.add(fr);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w,h),
    new THREE.MeshStandardMaterial({ map: canvasTexture((c,W,H)=>{
      const grad = c.createLinearGradient(0,0,0,H);
      grad.addColorStop(0,`hsl(${hue},35%,72%)`); grad.addColorStop(1,`hsl(${hue},30%,38%)`);
      c.fillStyle = grad; c.fillRect(0,0,W,H);
      c.fillStyle = 'rgba(255,250,240,.9)';
      c.beginPath(); c.moveTo(0,H); c.lineTo(W*.38,H*.32); c.lineTo(W*.62,H*.58);
      c.lineTo(W*.8,H*.4); c.lineTo(W,H); c.fill();
    },256,320), roughness:.9 }));
  art.position.z = .025; g.add(art); scene.add(g);
}
picture(-1.9, 2.32, -ROOM.d/2+.05, 0, .72, .58, 215);   // above fireplace
picture(0.15, 2.05, -ROOM.d/2+.05, 0, .55, .72, 28);    // centre back
const wreath = new THREE.Group(); wreath.position.set(-2.68, 2.0, -0.7); wreath.rotation.y = Math.PI/2;
wreath.add(new THREE.Mesh(new THREE.TorusGeometry(.21,.055,10,26),
  new THREE.MeshStandardMaterial({ color:0x1e5636, roughness:1, flatShading:true })));
for (let i=0;i<42;i++){ const a=i/42*Math.PI*2; // foliage puffs
  const leaf=new THREE.Mesh(new THREE.IcosahedronGeometry(.045+((i*7)%3)*.012,0),
    new THREE.MeshStandardMaterial({ color:i%3?0x256b44:0x2f7d4f, roughness:1, flatShading:true }));
  leaf.position.set(Math.cos(a)*.21,Math.sin(a)*.21,((i*5)%3-1)*.03); wreath.add(leaf);
  if (i%4===0){ const berry=new THREE.Mesh(new THREE.SphereGeometry(.02,10,10),
    new THREE.MeshStandardMaterial({ color:0xc1272d, roughness:.35 }));
    berry.position.set(Math.cos(a)*.22,Math.sin(a)*.22,.055); wreath.add(berry); } }
[-1,1].forEach(side=>{ const bow=new THREE.Mesh(new THREE.ConeGeometry(.055,.14,4),
    new THREE.MeshStandardMaterial({ color:0xb01e28, roughness:.7, flatShading:true }));
  bow.position.set(side*.07,-.27,.05); bow.rotation.z=side*1.15; wreath.add(bow); });
const knot=new THREE.Mesh(new THREE.SphereGeometry(.035,10,10),
  new THREE.MeshStandardMaterial({ color:0x8c1620, roughness:.7 }));
knot.position.set(0,-.26,.06); wreath.add(knot); scene.add(wreath);

/* window back-right with snowy night + curtains */
const winG = new THREE.Group(); winG.position.set(1.95, 1.72, -ROOM.d/2 + 0.03);
winG.add(new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.95),
  new THREE.MeshBasicMaterial({ color:0x16263f })));
const moon = new THREE.Mesh(new THREE.CircleGeometry(.13,24),
  new THREE.MeshBasicMaterial({ color:0xf4ecd8 }));
moon.position.set(.42,.62,.01); winG.add(moon);
const frameMat = new THREE.MeshStandardMaterial({ color:0x4a2f1a, roughness:.7 });
[[0,1.0,1.62,.09],[0,-1.0,1.62,.09],[-.78,0,.09,2.05],[.78,0,.09,2.05],[0,0,.055,1.95],[0,0,1.5,.055]]
.forEach(([x,y,w,h])=>{ const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,.07),frameMat);
  b.position.set(x,y,.03); winG.add(b); });
[-.95,.95].forEach(x=>{ const cur=new THREE.Mesh(new THREE.BoxGeometry(.3,2.25,.09),
  new THREE.MeshStandardMaterial({ color:0x8a6a4e, roughness:1 }));
  cur.position.set(x,.05,.08); winG.add(cur); });
scene.add(winG);
const snowGeo = new THREE.BufferGeometry();
const snowPos = new Float32Array(500*3);
for (let i=0;i<500;i++){ snowPos[i*3]=-.7+Math.random()*1.4; snowPos[i*3+1]=-.9+Math.random()*1.8;
  snowPos[i*3+2]=.02; }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos,3));
winG.add(new THREE.Points(snowGeo,
  new THREE.PointsMaterial({ color:0xffffff, size:.010, transparent:true, opacity:.55, depthWrite:false })));

/* christmas tree right-back, by the window */
const tree = new THREE.Group(); tree.position.set(1.62, 0, -1.32);
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.07,.1,.42,10),
  new THREE.MeshStandardMaterial({ color:0x5a3a22, roughness:1 }));
trunk.position.y=.21; tree.add(trunk);
[[.78,1.25,.82],[.62,1.1,1.32],[.45,.95,1.78],[.27,.75,2.18]].forEach(([r,h,y])=>{
  const cone=new THREE.Mesh(new THREE.ConeGeometry(r,h,22),
    new THREE.MeshStandardMaterial({ color:0x1f5c3a, roughness:.95, flatShading:true }));
  cone.position.y=y; cone.castShadow=true; tree.add(cone);
});
const star=new THREE.Mesh(new THREE.OctahedronGeometry(.13),
  new THREE.MeshStandardMaterial({ color:0xffe9c4, emissive:0xddaa33, emissiveIntensity:1.1 }));
star.position.y=2.66; star.scale.y=1.5; tree.add(star);
const bulbColors=[0xe63946,0xffd75e,0xf4a261,0xd9d9d9];
const treeBulbs=[];
for (let i=0;i<110;i++){
  const t=i/110, ang=t*Math.PI*10, r=.60*(1-t*.70), y=.55+t*1.95;
  const b=new THREE.Mesh(new THREE.SphereGeometry(i%4===0?.042:.024,10,10),
    new THREE.MeshStandardMaterial({ color:bulbColors[i%4], emissive:bulbColors[i%4],
      emissiveIntensity:i%4===0?.3:1.7, roughness:.3 }));
  b.position.set(Math.cos(ang)*r,y,Math.sin(ang)*r); tree.add(b);
  if (i%4!==0) treeBulbs.push(b);
}
[[.45,.3,0xc1272d],[-.42,.26,0x256b44],[.05,.55,0xf4a261],[-.15,-.45,0x7a2e35]].forEach(([x,z,c])=>{
  const g=new THREE.Mesh(new THREE.BoxGeometry(.34,.24,.34),
    new THREE.MeshStandardMaterial({ color:c, roughness:.6 }));
  g.position.set(x,.12,z); g.rotation.y=x*1.7; g.castShadow=true; tree.add(g);
  const rib=new THREE.Mesh(new THREE.BoxGeometry(.36,.25,.07),
    new THREE.MeshStandardMaterial({ color:0xffd75e, roughness:.5 }));
  rib.position.copy(g.position); rib.rotation.y=g.rotation.y; tree.add(rib);
});
scene.add(tree);

/* garland + string lights on mantel and right shelves */
const garlandBulbs=[];
function stringLights(x0,y0,z0,x1,y1,z1,n=16,sag=.1){
  for(let i=0;i<n;i++){ const t=i/(n-1);
    const b=new THREE.Mesh(new THREE.SphereGeometry(.02,8,8),
      new THREE.MeshStandardMaterial({ color:0xffd9a0, emissive:0xffc37a, emissiveIntensity:2 }));
    b.position.set(x0+(x1-x0)*t, y0+(y1-y0)*t-Math.sin(t*Math.PI)*sag, z0+(z1-z0)*t);
    scene.add(b); garlandBulbs.push(b); }
}
stringLights(-2.65,1.98,-1.68,-1.15,1.98,-1.68,18,.05);          // mantel garland
stringLights(2.68,2.18,-1.5,2.68,2.18,0.4,16,.09);               // right wall shelves
/* shelves right wall */
[2.28,1.86].forEach(y=>{
  const sh=new THREE.Mesh(new THREE.BoxGeometry(.26,.04,1.9),
    new THREE.MeshStandardMaterial({ color:0x6b4126, roughness:.7 }));
  sh.position.set(2.6,y,-0.55); sh.castShadow=true; scene.add(sh);
  for(let i=0;i<6;i++){ const bk=new THREE.Mesh(new THREE.BoxGeometry(.16,.24,.045),
    new THREE.MeshStandardMaterial({ color:[0x8c3b34,0x256b44,0x33526b,0xc9a37e,0x7a2e35,0x4a6741][i], roughness:.9 }));
    bk.position.set(2.6,y+.14,-1.3+i*.16); scene.add(bk); }
});

/* ---------- furniture (CC0 GLBs), placed per reference layout ---------- */
const manager = new THREE.LoadingManager();
const bar = document.getElementById('load-bar'), loadText = document.getElementById('load-text');
manager.onProgress = (u,done,total)=>{ bar.style.width=`${done/total*100}%`;
  loadText.textContent=`loading furniture ${done}/${total}`; };
manager.onLoad = ()=>document.getElementById('loader').classList.add('done');
const loader = new GLTFLoader(manager);
const CDN = id => `https://cdn.3dassets.dev/assets/${id}/v1/model.glb`;
function place(url,x,y,z,ry=0,s=1){
  return loader.loadAsync(url).then(g=>{ const o=g.scene;
    o.position.set(x,y,z); o.rotation.y=ry; o.scale.setScalar(s);
    o.traverse(m=>{ if(m.isMesh){ m.castShadow=true; m.receiveShadow=true; } });
    scene.add(o); return o; }).catch(e=>console.warn('model failed',url,e));
}
place(CDN(38791), -0.55, 0, -0.15);                    // dining table centre-left
place(CDN(38784), -1.15, 0, 0.42, Math.PI);            // chairs: front two
place(CDN(38785),  0.05, 0, 0.42, Math.PI);
place(CDN(38784), -1.15, 0, -0.72, 0);                 // back two
place(CDN(38785),  0.05, 0, -0.72, 0);
place(CDN(38778),  2.18, 0, 0.15, -Math.PI/2).then(o=>o&&o.traverse(m=>{if(m.isMesh&&m.material.color){m.material.color.multiplyScalar(.5); m.material.roughness=1;}})); // sofa
place(CDN(38793),  2.35, 0, 1.35);                     // side table by sofa
place(CDN(38799),  2.35, 0.6, 1.35);                   // lamp on side table
place(CDN(38800), -0.05, 0, -1.78);                    // sideboard back-centre
place(CDN(38799), -0.55, 0.84, -1.78, 0, .9);          // lamp on sideboard
place(CDN(38810), -2.55, 0, -1.55, Math.PI/2, .92);    // bookcase left-back corner
place(CDN(38780), -2.15, 0, 1.15, Math.PI*0.78).then(o=>o&&o.traverse(m=>{if(m.isMesh&&m.material.color)m.material.color.multiplyScalar(.78);})); // armchair

/* ================================================================
   ORIGAMI FIGURES — folded-paper facets, two homes per vertex
   ================================================================ */
function noteTexture() {
  const c=document.createElement('canvas'); c.width=c.height=1024;
  const g=c.getContext('2d');
  g.fillStyle='#fdf6e3'; g.fillRect(0,0,1024,1024);
  for(let i=0;i<9000;i++){ g.fillStyle=`rgba(180,140,90,${Math.random()*.06})`;
    g.fillRect(Math.random()*1024,Math.random()*1024,2,2); }
  g.strokeStyle='rgba(160,110,70,.4)'; g.lineWidth=2;
  for(let i=0;i<=4;i++){ g.beginPath();g.moveTo(i*256,0);g.lineTo(i*256,1024);g.stroke();
    g.beginPath();g.moveTo(0,i*256);g.lineTo(1024,i*256);g.stroke(); }
  g.beginPath();g.moveTo(0,0);g.lineTo(1024,1024);g.stroke();
  g.beginPath();g.moveTo(1024,0);g.lineTo(0,1024);g.stroke();
  g.fillStyle='#a4133c'; g.textAlign='center';
  g.font='italic 600 124px "Segoe Script","Brush Script MT",cursive';
  g.save(); g.translate(512,505); g.rotate(-.06); g.fillText('i love you',0,0); g.restore();
  g.font='66px Georgia'; g.fillText('♥',512,650);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}
const noteTex = noteTexture();

/* paper shader: front = coloured side, back = inside note; simple warm lambert */
function paperMaterial(color) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent:true, depthWrite:false, uniforms: { uColor:{value:new THREE.Color(color)}, uNote:{value:noteTex}, uOpacity:{value:1},
      uLightDir:{value:new THREE.Vector3(.4,.8,.55).normalize()} },
    vertexShader: `attribute float shade; attribute float side; varying vec2 vUv; varying vec3 vN; varying float vShade; varying float vSide;
      void main(){ vUv=uv; vShade=shade; vSide=side; vN=normalize(normalMatrix*normal);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform sampler2D uNote; uniform vec3 uLightDir; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying float vShade; varying float vSide;
      void main(){
        vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
        float diff=0.82+0.30*max(dot(n,uLightDir),0.0);
        vec3 base = uColor*vShade;
        gl_FragColor=vec4(base*diff*1.05,uOpacity); }`
  });
}

/* Build a figure from facet polygons.
   facet: { pts:[[x,y,z],...], shade:0..1 (paper tone), stage:0..3 }
   Sheet home: each vertex mapped onto the flat square by its (x,y)
   profile rotated 45°, normalised — unfolding opens to a square sheet. */
function buildFigure(def) {
  const positions=[], sheet=[], stages=[], shades=[], uvs=[], sides=[];
  // bounds for sheet mapping
  let mn=[1e9,1e9], mx=[-1e9,-1e9];
  def.facets.forEach(f=>f.pts.forEach(p=>{
    const u=(p[0]+p[1]), v=(p[1]-p[0]);
    mn[0]=Math.min(mn[0],u); mx[0]=Math.max(mx[0],u);
    mn[1]=Math.min(mn[1],v); mx[1]=Math.max(mx[1],v);
  }));
  const S=def.sheetSize||0.62;
  def.facets.forEach(f=>{
    const contour=f.pts.map(p=>new THREE.Vector2(p[0],p[1]));
    const tris=f.pts.length>3?THREE.ShapeUtils.triangulateShape(contour,[]):[[0,1,2]];
    tris.forEach(t=>{
      t.map(i=>f.pts[i]).forEach(p=>{
        positions.push(p[0],p[1],p[2]);
        const u=((p[0]+p[1])-mn[0])/((mx[0]-mn[0])||1), v=((p[1]-p[0])-mn[1])/((mx[1]-mn[1])||1);
        sheet.push((u-.5)*S,(v-.5)*S,0);
        uvs.push(u,v); stages.push(f.stage||0); shades.push(f.shade??1); sides.push(f.side?1:0);
      });
    });
  });
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.setAttribute('shade',new THREE.Float32BufferAttribute(shades,1));
  geo.setAttribute('side',new THREE.Float32BufferAttribute(sides,1));
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,paperMaterial(def.color));
  mesh.castShadow=true;
  // crease edges
  const edges=new THREE.LineSegments(new THREE.EdgesGeometry(geo,12),
    new THREE.LineBasicMaterial({ color:0x000000, transparent:true, opacity:.10 }));
  mesh.add(edges);
  mesh.userData.figure={ def, folded:Float32Array.from(positions),
    sheet:Float32Array.from(sheet), stages, maxStage:Math.max(...stages,1) };
  return mesh;
}
/* prism from a side profile (x,y) extruded in z — sitting animals */
function prism(profile, depth, shade=1, stage=0) {
  const facets=[], hz=depth/2;
  facets.push({ pts:profile.map(p=>[p[0],p[1],hz]), shade, stage });
  facets.push({ pts:profile.map(p=>[p[0],p[1],-hz]).reverse(), shade:shade*.92, stage });
  for(let i=0;i<profile.length;i++){
    const a=profile[i], b=profile[(i+1)%profile.length];
    facets.push({ pts:[[a[0],a[1],hz],[b[0],b[1],hz],[b[0],b[1],-hz],[a[0],a[1],-hz]],
      shade:shade*.8, stage, side:1 });
  }
  return facets;
}
const tri=(a,b,c,shade=1,stage=1)=>({pts:[[a[0],a[1],.032],[b[0],b[1],.032],[c[0],c[1],.032]],shade,stage});


/* Single-silhouette sitting animals, thin like folded paper (depth ~5cm),
   ears/tail/snout part of the profile so nothing looks detached. */
const dogDef={ color:0xfffaf0, sheetSize:.6, facets:[
  ...prism([[-.30,.02],[-.18,.05],[-.17,.16],[-.11,.32],[-.03,.42],[.0,.60],[.07,.47],[.13,.52],[.25,.46],[.27,.40],[.17,.37],[.11,.34],[.10,.18],[.14,0],[.05,0],[.03,.13],[-.05,.13],[-.07,0],[-.16,0]],.055,1,0),
  tri([.02,.40],[.10,.34],[.03,.20],.88,2),           // ear fold shading
  tri([-.11,.32],[-.03,.42],[-.02,.18],.93,1),        // shoulder crease
  tri([.13,.46],[.17,.37],[.10,.36],.9,2),            // cheek fold
]};
const foxDef={ color:0xff7b1c, sheetSize:.6, facets:[
  ...prism([[-.36,0],[-.20,.04],[-.17,.15],[-.09,.32],[-.02,.42],[-.03,.64],[.06,.50],[.11,.64],[.15,.50],[.26,.44],[.27,.39],[.16,.36],[.10,.32],[.09,.16],[.13,0],[.04,0],[.02,.12],[-.05,.12],[-.07,0],[-.17,0]],.055,1,0),
  tri([-.36,0],[-.24,.10],[-.18,.02],1.12,1),         // pale tail tip
  tri([.0,.42],[.09,.34],[.02,.2],.86,2),
  tri([.14,.46],[.17,.36],[.09,.35],.9,2),
]};
const craneDef={ color:0xfdf6e3, sheetSize:.58, facets:[
  tri([-.2,.06],[.18,.06],[0,.2],1,0),
  tri([-.2,.06],[0,.2],[-.05,.02],.88,0),
  tri([.18,.06],[.05,.02],[0,.2],.93,0),
  tri([0,.2],[-.36,.36],[-.05,.1],1,2),
  tri([0,.2],[.36,.36],[.05,.1],.95,2),
  tri([.16,.08],[.34,.32],[.24,.12],.98,3),
  tri([.34,.32],[.44,.27],[.3,.25],.9,3),
  tri([-.18,.08],[-.38,.24],[-.24,.1],.92,3),
]};
const duckDef={ color:0xf2c230, sheetSize:.5, facets:[
  ...prism([[-.24,.14],[-.15,.06],[-.12,.12],[.02,.14],[.06,.24],[.14,.26],[.24,.20],[.25,.16],[.15,.14],[.12,.05],[.08,0],[-.09,0],[-.14,.03]],.05,1,0),
  tri([.02,.14],[.10,.05],[.0,.04],.9,1),
]};
const frogDef={ color:0x3f9142, sheetSize:.52, facets:[
  ...prism([[-.26,0],[-.16,.03],[-.14,.10],[-.08,.13],[-.06,.21],[-.01,.14],[.03,.21],[.07,.13],[.14,.10],[.16,.03],[.26,0],[.08,0],[.05,.05],[-.05,.05],[-.08,0]],.06,1,0),
  tri([-.1,.1],[0,.05],[.1,.1],.9,1),
]};


/* Hinge-panel origami: rigid paper panels, each rotating around its crease
   pivot sequentially when unfolding (no vertex morphing/melting). */
function makePanels(earH, tailL, snout) {
  const hy=.38; // neck height; all profiles in absolute figure coords
  // win:[start,end] in t-space (1=folded,0=flat): panels open one at a
  // time — ear, then head, then tail, then leg — and refold in reverse.
  return [
    { name:'body', pivot:[0,0], unfold:0, win:[0,0], shade:.96, z:0,
      profile:[[-.18,.02],[-.16,.16],[-.09,.32],[-.02,hy],[.08,hy],[.11,.34],[.10,.16],[.14,0],[.05,0],[.03,.13],[-.05,.13],[-.07,0],[-.16,0]] },
    { name:'tail', pivot:[-.17,.06], unfold:1.25, win:[.58,.34], shade:.90, z:-.014,
      profile:[[-.17,.08],[-.17-tailL,.16],[-.17-tailL+.03,.02],[-.17,.02]] },
    { name:'head', pivot:[.03,hy], unfold:-1.35, win:[.86,.60], shade:1.05, z:.014,
      profile:[[-.02,hy],[0,hy+earH],[.06,hy+.10],[.12,hy+earH-.02],[.15,hy+.09],[.15+snout,hy+.04],[.15+snout,hy-.02],[.08,hy-.03],[.10,hy-.06],[.01,hy-.04]] },
    { name:'ear', pivot:[.06,hy+.08], unfold:1.5, win:[1,.88], shade:.80, z:.032,
      profile:[[.03,hy+.08],[.10,hy+.10],[.05,hy-.05]] },
    { name:'leg', pivot:[.09,.14], unfold:-1.0, win:[.32,.10], shade:.87, z:.022,
      profile:[[.09,.14],[.14,.12],[.14,0],[.09,0]] },
  ];
}
dogDef.panels = makePanels(.22,.16,.13);
foxDef.panels = makePanels(.27,.22,.15);
craneDef.panels = [
  { name:'body', pivot:[0,.08], unfold:0, win:[0,0], shade:.96, z:0,
    profile:[[-.2,.06],[.18,.06],[0,.2]] },
  { name:'wingL', pivot:[-.02,.14], unfold:1.15, win:[.86,.60], shade:1.04, z:.014,
    profile:[[0,.2],[-.36,.36],[-.05,.1]] },
  { name:'wingR', pivot:[.02,.14], unfold:-1.15, win:[.58,.34], shade:.90, z:-.014,
    profile:[[0,.2],[.36,.36],[.05,.1]] },
  { name:'neck', pivot:[.16,.08], unfold:-1.3, win:[1,.88], shade:1.0, z:.02,
    profile:[[.16,.08],[.34,.32],[.44,.27],[.3,.25],[.24,.12]] },
  { name:'tail', pivot:[-.18,.08], unfold:1.2, win:[.32,.10], shade:.87, z:.01,
    profile:[[-.18,.08],[-.38,.24],[-.24,.1]] },
];
duckDef.panels = [
  { name:'body', pivot:[0,0], unfold:0, win:[0,0], shade:.96, z:0,
    profile:[[-.15,.06],[-.12,.12],[.02,.14],[.12,.05],[.08,0],[-.09,0],[-.14,.03]] },
  { name:'tail', pivot:[-.14,.08], unfold:1.2, win:[.58,.34], shade:.90, z:-.012,
    profile:[[-.24,.14],[-.15,.06],[-.12,.12]] },
  { name:'head', pivot:[.04,.14], unfold:-1.3, win:[.86,.60], shade:1.05, z:.014,
    profile:[[.02,.14],[.06,.24],[.14,.26],[.24,.20],[.25,.16],[.15,.14],[.12,.05]] },
  { name:'wing', pivot:[-.02,.1], unfold:1.4, win:[1,.88], shade:.82, z:.03,
    profile:[[0,.13],[.1,.05],[0,.03]] },
];
frogDef.panels = [
  { name:'body', pivot:[0,0], unfold:0, win:[0,0], shade:.96, z:0,
    profile:[[-.16,.03],[-.14,.10],[-.08,.13],[.07,.13],[.14,.10],[.16,.03],[.08,0],[-.08,0]] },
  { name:'eyes', pivot:[0,.12], unfold:-1.2, win:[1,.88], shade:1.06, z:.016,
    profile:[[-.08,.13],[-.06,.21],[-.01,.14],[.03,.21],[.07,.13]] },
  { name:'legL', pivot:[-.14,.04], unfold:1.15, win:[.86,.60], shade:.88, z:.01,
    profile:[[-.26,0],[-.16,.03],[-.08,0]] },
  { name:'legR', pivot:[.14,.04], unfold:-1.15, win:[.58,.34], shade:.88, z:.01,
    profile:[[.26,0],[.16,.03],[.08,0]] },
];
function buildPanelFigure(def) {
  const group = new THREE.Group(); group.userData.panels = [];
  def.panels.forEach(p => {
    const local = { color:def.color, sheetSize:def.sheetSize,
      facets: prism(p.profile, .045, p.shade??1, 0) };
    const mesh = buildFigure(local);
    const hinge = new THREE.Group();
    hinge.position.set(p.pivot[0], p.pivot[1], p.z||0);
    mesh.position.set(-p.pivot[0], -p.pivot[1], 0);
    hinge.add(mesh); group.add(hinge);
    group.userData.panels.push({ hinge, unfold:p.unfold, win:p.win });
  });
  group.userData.isPanels = true;
  return group;
}
function setPanelFold(group, t) {  // t:1 folded, 0 unfolded; panels open in sequence
  const ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
  group.userData.panels.forEach(p => {
    const [a,b] = p.win;
    const local = a===b ? 1 : THREE.MathUtils.clamp((t-b)/(a-b), 0, 1);
    p.hinge.rotation.z = (p.baseZ||0) + p.unfold * (1 - ease(local));
  });
}

const DESK_Y=0.775;
const ANIMALS=[
  { id:'dog', def:dogDef, x:0.18, z:-0.28, ry:-.25, s:.62,
    title:'🐶 Origami Dog', body:'A white sitting dog, folded from one square — ears up, tail curled, waiting by the firelight.', meta:'Folded paper · double-click to unfold' },
  { id:'fox', def:foxDef, x:-0.42, z:-0.42, ry:.25, s:.58,
    title:'🦊 Origami Fox', body:'Orange paper, pointy ears, big tail. The clever one of the table.', meta:'Folded paper · double-click to unfold' },
  { id:'crane', def:craneDef, x:-0.85, z:-0.05, ry:.7, s:.55,
    title:'🕊️ Origami Crane', body:'The classic. Legend says 1,000 cranes grant a wish — this one wishes you a warm Christmas.', meta:'Folded paper · double-click to unfold' },
  { id:'duck', def:duckDef, x:-0.18, z:0.08, ry:-.3, s:.5,
    title:'🦆 Origami Duck', body:'A small yellow duck who wandered in from the snow.', meta:'Folded paper · double-click to unfold' },
  { id:'frog', def:frogDef, x:0.55, z:0.02, ry:-.35, s:.52,
    title:'🐸 Origami Frog', body:'Press its back and it jumps — every beginner folds this second.', meta:'Folded paper · double-click to unfold' },
];
const animalMeshes=[];
ANIMALS.forEach(a=>{
  const m=a.def.panels?buildPanelFigure(a.def):buildFigure(a.def);
  m.position.set(a.x,DESK_Y,a.z); m.rotation.y=a.ry; m.scale.setScalar(a.s);
  m.userData.animal=a.id; a.obj=m; scene.add(m); animalMeshes.push(m);
});

/* Blender-authored origami dog (GLB, hinge-panel rig from Blender):
   nodes Paper_Head/Ear_L/Ear_R/Tail/FrontLeg rotate on crease pivots. */
let blenderDog=null;
const DOG_HINGES={ Paper_Ear_L:{unfold:1.5,win:[1,.88]}, Paper_Ear_R:{unfold:1.5,win:[1,.88]},
  Paper_Head:{unfold:-1.35,win:[.86,.60]}, Paper_Tail:{unfold:1.25,win:[.58,.34]},
  Paper_FrontLeg:{unfold:-1.0,win:[.32,.10]} };
function dogFromGLB(){
  const g=blenderDog.clone(true); g.userData.panels=[]; g.userData.isPanels=true;
  g.traverse(o=>{ if(o.isMesh){ o.castShadow=true;
      const fix=m=>{ const c=m.clone();
        if(m.name==='Paper_Inner_Note'){ c.map=null; c.color=new THREE.Color(0xf3e5c8); }
        if(m.name==='Paper_Outer'){ c.map=null; c.color=new THREE.Color(0xfffaf0); }
        c.roughness=.85; return c; };
      o.material=Array.isArray(o.material)?o.material.map(fix):fix(o.material); }
    const h=DOG_HINGES[o.name];
    if(h) g.userData.panels.push({hinge:o,unfold:h.unfold,win:h.win,baseZ:o.rotation.z}); });
  return g;
}
new GLTFLoader().load('models/origami-dog.glb', gltf=>{
  blenderDog=gltf.scene;
  const a=ANIMALS.find(x=>x.id==='dog');
  if(a&&a.obj){ const g=dogFromGLB();
    g.position.copy(a.obj.position); g.rotation.y=a.ry; g.scale.setScalar(a.s);
    g.userData.animal='dog'; scene.remove(a.obj);
    animalMeshes[animalMeshes.indexOf(a.obj)]=g; a.obj=g; scene.add(g); }
}, undefined, ()=>{ /* GLB missing: coded panels remain as fallback */ });

/* cocoa mug + candle */
const mug=new THREE.Group(); mug.position.set(-0.62,DESK_Y,0.14);
const cup=new THREE.Mesh(new THREE.CylinderGeometry(.045,.04,.09,20),
  new THREE.MeshStandardMaterial({ color:0xc1272d, roughness:.35 }));
cup.position.y=.045; cup.castShadow=true; mug.add(cup);
const handle=new THREE.Mesh(new THREE.TorusGeometry(.032,.008,10,20,Math.PI),
  cup.material); handle.position.set(.048,.05,0); handle.rotation.z=-Math.PI/2; mug.add(handle);
const cocoa=new THREE.Mesh(new THREE.CircleGeometry(.04,20),
  new THREE.MeshStandardMaterial({ color:0x3d2010, roughness:.25 }));
cocoa.rotation.x=-Math.PI/2; cocoa.position.y=.088; mug.add(cocoa); scene.add(mug);
const candle=new THREE.Group(); candle.position.set(0.42,DESK_Y,-0.55);
const wax=new THREE.Mesh(new THREE.CylinderGeometry(.028,.03,.11,16),
  new THREE.MeshStandardMaterial({ color:0xfdf6e3, roughness:.6 }));
wax.position.y=.055; candle.add(wax);
const flame=new THREE.Mesh(new THREE.ConeGeometry(.014,.05,10),
  new THREE.MeshBasicMaterial({ color:0xffc94d }));
flame.position.y=.135; candle.add(flame);
const candleLight=new THREE.PointLight(0xffb45e,1.6,1.6,2);
candleLight.position.y=.18; candle.add(candleLight); scene.add(candle);

/* ---------- inspect card (scroll) + click inspect ---------- */
const card=document.getElementById('card');
function inspect(id){ const a=ANIMALS.find(x=>x.id===id); if(!a) return;
  document.getElementById('card-title').textContent=a.title;
  document.getElementById('card-body').textContent=a.body;
  document.getElementById('card-meta').textContent=a.meta; card.hidden=false; }
document.getElementById('card-close').onclick=()=>card.hidden=true;
const ray=new THREE.Raycaster(), mouse=new THREE.Vector2();
let downAt=0;
canvas.addEventListener('pointerdown',e=>downAt=performance.now());
canvas.addEventListener('pointerup',e=>{
  if(performance.now()-downAt>350) return;
  mouse.set((e.clientX/innerWidth)*2-1,-(e.clientY/innerHeight)*2+1);
  ray.setFromCamera(mouse,camera);
  const hit=ray.intersectObjects(animalMeshes,true).find(h=>h.object.isMesh);
  if(hit){ let o=hit.object; while(o&&!o.userData.animal) o=o.parent;
    if(o) openInspect(o.userData.animal); }
});

/* ---------- camera path: front -> dolly -> pan over desk -> back ---------- */
const shots=[
  { pos:[0,2.35,4.9],     look:[-0.2,0.85,-0.9] },
  { pos:[0.35,1.95,3.3],  look:[-0.35,0.85,-0.5] },
  { pos:[0.55,1.5,1.55],  look:[-0.45,0.85,-0.3] },
  { pos:[-0.35,1.22,0.72],look:[-0.85,0.9,-0.05], animal:'crane' },
  { pos:[-0.75,1.2,0.5],  look:[-0.42,0.95,-0.42],animal:'fox' },
  { pos:[-0.1,1.16,0.85], look:[-0.18,0.86,0.08], animal:'duck' },
  { pos:[-0.28,1.24,0.62],look:[0.18,0.98,-0.28], animal:'dog' },
  { pos:[0.15,1.18,0.8],  look:[0.55,0.85,0.02],  animal:'frog' },
  { pos:[1.15,1.9,2.3],   look:[-0.2,0.85,-0.5] },
  { pos:[0,2.45,5.0],     look:[-0.2,0.9,-0.9] },
];
const tl=gsap.timeline({ scrollTrigger:{ trigger:'#scroll-space', start:'top top', end:'bottom bottom', scrub:.7,
  onUpdate:self=>{ // card = animal of nearest shot to current progress
    const idx=Math.round(self.progress*(shots.length-1)), a=shots[idx].animal;
    if(a) inspect(a); else card.hidden=true; } } });
shots.slice(1).forEach((s,i)=>{
  tl.to(camera.position,{x:s.pos[0],y:s.pos[1],z:s.pos[2],duration:1,ease:'power1.inOut'},i)
    .to(lookTarget,{x:s.look[0],y:s.look[1],z:s.look[2],duration:1,ease:'power1.inOut'},i);
});
gsap.to('#hint',{opacity:0,scrollTrigger:{trigger:'#scroll-space',start:'top top',end:'12% top',scrub:true}});

/* ---------- render loop ---------- */
const clock=new THREE.Clock();
renderer.setAnimationLoop(()=>{
  const t=clock.getElapsedTime();
  fireLight.intensity=12+Math.sin(t*11)*2+Math.sin(t*23+1)*1.4;
  flames.forEach((f,i)=>{ f.scale.y=(f.userData.baseY||1)*(1+Math.sin(t*9+i*1.7)*.16); f.rotation.z=Math.sin(t*7+i)*.08; });
  flame.scale.y=1+Math.sin(t*13)*.18;
  candleLight.intensity=1.5+Math.sin(t*13)*.25;
  treeBulbs.forEach((b,i)=>b.material.emissiveIntensity=1.25+Math.sin(t*2.4+i*1.3)*.9);
  garlandBulbs.forEach((b,i)=>b.material.emissiveIntensity=1.7+Math.sin(t*3+i)*.6);
  star.rotation.y=t*.6;
  const p=snowGeo.attributes.position;
  for(let i=0;i<p.count;i++){ let y=p.getY(i)-.0035; if(y<-.9)y=.9; p.setY(i,y); }
  p.needsUpdate=true;
  camera.lookAt(lookTarget);
  composer.render();
});

/* ================================================================
   INSPECT MODE — fly up, blurred room, drag rotate, double-click
   unfolds to the flat sheet (note inside), double-click refolds.
   ================================================================ */
const inspectEl=document.getElementById('inspect');
const iCanvas=document.getElementById('inspect3d');
const iRenderer=new THREE.WebGLRenderer({ canvas:iCanvas, antialias:true, alpha:true });
iRenderer.setPixelRatio(Math.min(devicePixelRatio,2));
const iScene=new THREE.Scene();
iScene.add(new THREE.AmbientLight(0xfff2e0,1.6));
const iKey=new THREE.DirectionalLight(0xffd9a8,2.2); iKey.position.set(1.2,1.6,2); iScene.add(iKey);
const iFill=new THREE.DirectionalLight(0xcfe0ff,.7); iFill.position.set(-1.5,.5,1.5); iScene.add(iFill);
const iCamera=new THREE.PerspectiveCamera(38,1,.01,20);
let iGroup=null, iMesh=null, unfoldT=0, unfoldTarget=0;
let rot={x:.12,y:-.45}, zoom=1, dragging=false, lastPX=0, lastPY=0;

function setFold(mesh,t){  // t: 1 = folded animal, 0 = flat sheet
  const f=mesh.userData.figure, arr=mesh.geometry.attributes.position.array;
  const ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
  for(let v=0;v<f.stages.length;v++){
    const stage=f.stages[v]/(f.maxStage+1);
    const local=THREE.MathUtils.clamp((t-stage*.45)/.55,0,1);
    const e=ease(local), arc=Math.sin(Math.PI*e)*.14*(1-t+.3);
    const i=v*3;
    arr[i]  =f.sheet[i]  +(f.folded[i]  -f.sheet[i])  *e;
    arr[i+1]=f.sheet[i+1]+(f.folded[i+1]-f.sheet[i+1])*e;
    arr[i+2]=f.sheet[i+2]+(f.folded[i+2]-f.sheet[i+2])*e+arc*(t<1?1:0);
  }
  mesh.geometry.attributes.position.needsUpdate=true;
  mesh.geometry.computeVertexNormals();
  mesh.children.forEach(c=>{ c.geometry.dispose();
    c.geometry=new THREE.EdgesGeometry(mesh.geometry,12); });
}
function openInspect(id){
  const a=ANIMALS.find(x=>x.id===id); if(!a) return;
  unfoldT=1; unfoldTarget=1; rot={x:.12,y:-.45}; zoom=1;
  if(iGroup) iScene.remove(iGroup);
  iGroup=new THREE.Group();
  iMesh=(a.id==='dog'&&blenderDog)?dogFromGLB():(a.def.panels?buildPanelFigure(a.def):buildFigure(a.def));
  iMesh.scale.setScalar(.66);
  iMesh.position.y=-.30;
  iGroup.add(iMesh); iGroup.position.y=-1.1;
  sheetPlane=new THREE.Mesh(new THREE.PlaneGeometry(.64,.64),
    new THREE.MeshBasicMaterial({map:noteTex,transparent:true,opacity:0}));
  sheetPlane.position.set(0,-.30,-.01); sheetPlane.scale.setScalar(1.05); iGroup.add(sheetPlane);
  iScene.add(iGroup);
  document.getElementById('inspect-title').textContent=a.title;
  document.getElementById('inspect-body').textContent=a.body;
  document.querySelector('.inspect-hint').innerHTML=
    'drag to rotate · scroll to zoom · <b>double-click to unfold</b>';
  inspectEl.hidden=false; document.body.style.overflow='hidden';
  const ub=document.getElementById('inspect-unfold'); if(ub) ub.textContent='✉ unfold it';
  gsap.to(iGroup.position,{y:.30,duration:1.05,ease:'power3.out'});
  iGroup.rotation.set(rot.x,rot.y,0); // start in profile, no spin through back/edge-on
  resizeInspect();
}
function closeInspect(){
  gsap.to(iGroup.position,{y:-1.1,duration:.5,ease:'power2.in',
    onComplete:()=>{ inspectEl.hidden=true; document.body.style.overflow=''; }});
}
document.getElementById('inspect-close').onclick=closeInspect;
addEventListener('keydown',e=>{ if(e.key==='Escape'&&!inspectEl.hidden) closeInspect(); });
function resizeInspect(){ iRenderer.setSize(innerWidth,innerHeight);
  iCamera.aspect=innerWidth/innerHeight; iCamera.updateProjectionMatrix(); }
addEventListener('resize',resizeInspect);
iCanvas.addEventListener('pointerdown',e=>{dragging=true;lastPX=e.clientX;lastPY=e.clientY;});
addEventListener('pointerup',()=>dragging=false);
addEventListener('pointermove',e=>{
  if(!dragging||inspectEl.hidden) return;
  rot.y=THREE.MathUtils.clamp(rot.y+(e.clientX-lastPX)*.008,-1.15,.75);
  rot.x=THREE.MathUtils.clamp(rot.x+(e.clientY-lastPY)*.008,-1.4,1.4);
  lastPX=e.clientX; lastPY=e.clientY;
});
iCanvas.addEventListener('wheel',e=>{ e.preventDefault();
  zoom=THREE.MathUtils.clamp(zoom*(e.deltaY>0?1.1:.9),.45,2.6); },{passive:false});
let sheetPlane=null;
const unfoldBtn=document.getElementById('inspect-unfold');
function toggleUnfold(){
  unfoldTarget=unfoldTarget?0:1;
  if(!unfoldTarget) gsap.to(rot,{x:.1,y:0,duration:1.6,ease:'power2.inOut'});
  document.querySelector('.inspect-hint').innerHTML=unfoldTarget
    ? 'drag to rotate · scroll to zoom · <b>double-click to unfold</b>'
    : 'unfolding…';
  if(unfoldBtn) unfoldBtn.textContent=unfoldTarget?'✉ unfold it':'🐾 refold it';
  if(!unfoldTarget) setTimeout(()=>{ if(!unfoldTarget)
    document.querySelector('.inspect-hint').innerHTML='double-click again to refold it'; },3200);
}
iCanvas.addEventListener('dblclick',toggleUnfold);
if(unfoldBtn) unfoldBtn.onclick=toggleUnfold;
setInterval(()=>{
  if(inspectEl.hidden||!iGroup) return;
  unfoldT+=(unfoldTarget-unfoldT)*.0075;
  if(Math.abs(unfoldTarget-unfoldT)<.001) unfoldT=unfoldTarget;
  if(iMesh.userData.isPanels) setPanelFold(iMesh,unfoldT); else setFold(iMesh,unfoldT);
  const flat=1-unfoldT;
  iGroup.rotation.x=rot.x*(1-flat*.88);
  iGroup.rotation.y+=((rot.y)-iGroup.rotation.y)*.12; // flip to inside of paper when flat
  if(unfoldTarget===1&&!dragging) rot.y=THREE.MathUtils.clamp(-.45+Math.sin(performance.now()*.00045)*.18,-.68,-.22); // sway around profile, never edge-on
  if(sheetPlane) sheetPlane.material.opacity=THREE.MathUtils.clamp((flat-.42)/.38,0,1);
  if(iMesh&&iMesh.material) iMesh.material.uniforms.uOpacity.value=1-THREE.MathUtils.clamp((flat-.45)/.35,0,1);
  if(iMesh) iMesh.traverse(m=>{const o=1-THREE.MathUtils.clamp((flat-.45)/.35,0,1); if(m.material&&m.material.uniforms)m.material.uniforms.uOpacity.value=o; if(m.isMesh&&m.material&&!m.material.uniforms){(Array.isArray(m.material)?m.material:[m.material]).forEach(mm=>{mm.transparent=true;mm.opacity=o;mm.depthWrite=o>.5;});} if(m.isLineSegments)m.material.opacity=.10*o;});
  if(unfoldTarget===0&&unfoldT<.02) document.querySelector('.inspect-hint').innerHTML='double-click again to refold it';
  iCamera.position.set(0,.18,1.5*zoom);
  iCamera.lookAt(0,0,0);
  iRenderer.render(iScene,iCamera);
},1000/60);
