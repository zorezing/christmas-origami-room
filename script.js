// Christmas Origami Room v4 — layout from zore's reference board (5.5m x 4.0m)
// Origami: hand-authored folded-paper facet figures (PAPERFOLD two-homes method).
// Every vertex has a SHEET home (flat square, note texture inside) and a FOLD
// home (3D animal). Unfolding = staged interpolation sheet<->fold with arc lift,
// so it opens like real paper, never shatters. Front = coloured paper,
// back = cream inside with "i love you" (custom shader, gl_FrontFacing).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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
  cover.classList.add('torn'); document.body.style.overflow = '';
  setTimeout(() => cover.classList.add('gone'), 1500);
}, { once: true });

/* ---------- renderer / scene / camera (front, slightly down) ---------- */
const canvas = document.getElementById('scene3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a0e06);
const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 60);
camera.position.set(0, 2.35, 4.9);
const lookTarget = new THREE.Vector3(-0.2, 0.85, -0.9);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------- warm lighting like the reference ---------- */
scene.add(new THREE.AmbientLight(0xffd9b0, 0.5));
scene.add(new THREE.HemisphereLight(0xffe6c8, 0x4a2a18, 0.55));
const pendantLight = new THREE.PointLight(0xffc37a, 22, 10, 1.7);
pendantLight.position.set(-0.55, 2.05, -0.15); pendantLight.castShadow = true;
pendantLight.shadow.mapSize.set(1024, 1024); scene.add(pendantLight);
const fireLight = new THREE.PointLight(0xff7a2c, 13, 8, 1.7);
fireLight.position.set(-1.85, 0.75, -1.45); scene.add(fireLight);
const sofaLamp = new THREE.PointLight(0xffb45e, 9, 6, 1.8);
sofaLamp.position.set(2.35, 1.25, 0.95); scene.add(sofaLamp);
const treeGlow = new THREE.PointLight(0xffd9a0, 6, 5, 1.8);
treeGlow.position.set(1.75, 1.5, -1.35); scene.add(treeGlow);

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
for (let i = 0; i < 8; i++) {
  const f = new THREE.Mesh(new THREE.ConeGeometry(.08+Math.random()*.07, .48+Math.random()*.4, 7),
    new THREE.MeshBasicMaterial({ color: i%2 ? 0xf4842c : 0xffd75e, transparent:true, opacity:.94 }));
  f.position.set(-.28+i*.08, .44, .29); fire.add(f); flames.push(f);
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
const wreath = new THREE.Mesh(new THREE.TorusGeometry(.21,.07,10,26),
  new THREE.MeshStandardMaterial({ color:0x256b44, roughness:1, flatShading:true }));
wreath.position.set(-2.68, 2.0, -0.7); wreath.rotation.y = Math.PI/2; scene.add(wreath);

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
for (let i=0;i<500;i++){ snowPos[i*3]=1.25+Math.random()*1.4; snowPos[i*3+1]=Math.random()*2.9;
  snowPos[i*3+2]=-ROOM.d/2-.3-Math.random()*.7; }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos,3));
scene.add(new THREE.Points(snowGeo,
  new THREE.PointsMaterial({ color:0xffffff, size:.02, transparent:true, opacity:.9 })));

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
  const t=i/110, ang=t*Math.PI*10, r=.76*(1-t*.74), y=.5+t*2.0;
  const b=new THREE.Mesh(new THREE.SphereGeometry(i%4===0?.042:.024,10,10),
    new THREE.MeshStandardMaterial({ color:bulbColors[i%4], emissive:bulbColors[i%4],
      emissiveIntensity:i%4===0?.3:1.7, roughness:.3 }));
  b.position.set(Math.cos(ang)*r,y,Math.sin(ang)*r); tree.add(b);
  if (i%4!==0) treeBulbs.push(b);
}
[[.45,.3,0xc1272d],[-.42,.26,0x256b44],[.05,.55,0xf4a261],[-.15,-.45,0x7a2e35]].forEach(([x,z,c])=>{
  const g=new THREE.Mesh(new THREE.BoxGeometry(.34,.24,.34),
    new THREE.MeshStandardMaterial({ color:c, roughness:.6 }));
  g.position.set(x,.12,z); g.rotation.y=Math.random(); g.castShadow=true; tree.add(g);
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
place(CDN(38778),  2.18, 0, 0.15, -Math.PI/2);         // sofa right wall, facing fireplace/table
place(CDN(38793),  2.35, 0, 1.35);                     // side table by sofa
place(CDN(38799),  2.35, 0.6, 1.35);                   // lamp on side table
place(CDN(38800), -0.05, 0, -1.78);                    // sideboard back-centre
place(CDN(38799), -0.55, 0.84, -1.78, 0, .9);          // lamp on sideboard
place(CDN(38810), -2.55, 0, -1.55, Math.PI/2, .92);    // bookcase left-back corner
place(CDN(38780), -2.15, 0, 1.15, Math.PI*0.78);       // armchair front-left, angled to fire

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
    uniforms: { uColor:{value:new THREE.Color(color)}, uNote:{value:noteTex},
      uLightDir:{value:new THREE.Vector3(.4,.8,.55).normalize()} },
    vertexShader: `varying vec2 vUv; varying vec3 vN;
      void main(){ vUv=uv; vN=normalize(normalMatrix*normal);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform sampler2D uNote; uniform vec3 uLightDir;
      varying vec2 vUv; varying vec3 vN;
      void main(){
        vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
        float diff=0.45+0.55*max(dot(n,uLightDir),0.0);
        vec3 base = gl_FrontFacing ? uColor : texture2D(uNote,vUv).rgb;
        gl_FragColor=vec4(base*diff*1.12,1.0); }`
  });
}

/* Build a figure from facet polygons.
   facet: { pts:[[x,y,z],...], shade:0..1 (paper tone), stage:0..3 }
   Sheet home: each vertex mapped onto the flat square by its (x,y)
   profile rotated 45°, normalised — unfolding opens to a square sheet. */
function buildFigure(def) {
  const positions=[], sheet=[], stages=[], shades=[], uvs=[];
  // bounds for sheet mapping
  let mn=[1e9,1e9], mx=[-1e9,-1e9];
  def.facets.forEach(f=>f.pts.forEach(p=>{
    const u=(p[0]+p[1]), v=(p[1]-p[0]);
    mn[0]=Math.min(mn[0],u); mx[0]=Math.max(mx[0],u);
    mn[1]=Math.min(mn[1],v); mx[1]=Math.max(mx[1],v);
  }));
  const span=Math.max(mx[0]-mn[0],mx[1]-mn[1])||1, S=def.sheetSize||0.62;
  def.facets.forEach(f=>{
    for(let k=1;k<f.pts.length-1;k++){
      [f.pts[0],f.pts[k],f.pts[k+1]].forEach(p=>{
        positions.push(p[0],p[1],p[2]);
        const u=((p[0]+p[1])-mn[0])/span, v=((p[1]-p[0])-mn[1])/span;
        sheet.push((u-.5)*S,(v-.5)*S,0);
        uvs.push(u,v); stages.push(f.stage||0); shades.push(f.shade??1);
      });
    }
  });
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,paperMaterial(def.color));
  mesh.castShadow=true;
  // crease edges
  const edges=new THREE.LineSegments(new THREE.EdgesGeometry(geo,12),
    new THREE.LineBasicMaterial({ color:0x000000, transparent:true, opacity:.18 }));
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
      shade:shade*.8, stage });
  }
  return facets;
}
const tri=(a,b,c,shade=1,stage=1)=>({pts:[a,b,c],shade,stage});

/* --- white sitting DOG (reference hero) --- */
const dogDef={ color:0xf6efe2, sheetSize:.66, facets:[
  ...prism([[-.16,0],[-.17,.14],[-.10,.30],[.02,.38],[.10,.40],[.13,.30],[.10,.16],[.13,0],[.05,0],[.03,.12],[-.04,.12],[-.06,0]],.15,1,0),
  // head + snout
  ...prism([[.02,.38],[.05,.52],[.13,.56],[.24,.50],[.26,.44],[.16,.40],[.10,.40]],.13,.98,2),
  tri([.05,.52],[.02,.66],[.12,.55],.9,3),            // ear up
  tri([.05,.52],[.02,.66],[.12,.55],.85,3),
  tri([-.16,.06],[-.30,.02],[-.17,.16],.94,1),        // tail
  tri([.10,.16],[.16,0],[.13,0],.9,1),                // front leg fold
]};
/* --- orange FOX sitting --- */
const foxDef={ color:0xe8730c, sheetSize:.62, facets:[
  ...prism([[-.15,0],[-.16,.16],[-.07,.32],[.04,.38],[.11,.30],[.09,.14],[.12,0],[.04,0],[.02,.12],[-.05,.12],[-.07,0]],.14,1,0),
  ...prism([[.0,.38],[.03,.50],[.10,.54],[.22,.47],[.23,.42],[.13,.38],[.08,.38]],.12,.97,2),
  tri([.03,.50],[.0,.68],[.10,.53],.92,3),            // pointy ears
  tri([.08,.52],[.10,.68],[.14,.52],.88,3),
  tri([-.15,.05],[-.34,.0],[-.30,.14],.95,1),         // big tail
  tri([-.30,.14],[-.34,0],[-.22,.02],1.05,1),         // tail tip lighter
]};
/* --- crane --- */
const craneDef={ color:0xfdf6e3, sheetSize:.6, facets:[
  tri([-.2,.06],[.18,.06],[0,.2],1,0),
  tri([-.2,.06],[0,.2],[-.05,.02],.9,0),
  tri([.18,.06],[.05,.02],[0,.2],.94,0),
  tri([0,.2],[-.34,.34],[-.05,.1],1,2),               // wings up
  tri([0,.2],[.34,.34],[.05,.1],.96,2),
  tri([.16,.08],[.34,.3],[.24,.12],.98,3),            // neck
  tri([.34,.3],[.42,.26],[.3,.24],.9,3),              // head/beak
  tri([-.18,.08],[-.36,.22],[-.24,.1],.94,3),         // tail
]};
/* --- little duck --- */
const duckDef={ color:0xf2c230, sheetSize:.5, facets:[
  ...prism([[-.14,.02],[-.1,.1],[.06,.12],[.12,.05],[.08,.0],[-.08,0]],.09,1,0),
  ...prism([[.06,.1],[.09,.2],[.16,.2],[.2,.15],[.12,.11]],.08,.98,2),
  tri([.16,.17],[.26,.14],[.16,.12],1.1,3),           // beak
  tri([-.12,.08],[-.22,.16],[-.1,.12],.92,1),         // tail up
]};
/* --- frog --- */
const frogDef={ color:0x4a9e4d, sheetSize:.52, facets:[
  ...prism([[-.15,0],[-.13,.09],[0,.14],[.13,.09],[.15,0],[.06,0],[.04,.05],[-.04,.05],[-.06,0]],.13,1,0),
  tri([-.07,.12],[-.05,.2],[-.01,.13],1.05,2),
  tri([.01,.13],[.05,.2],[.07,.12],1.05,2),
  tri([-.15,.02],[-.26,0],[-.16,.08],.9,1),
  tri([.15,.02],[.26,0],[.16,.08],.9,1),
]};

const DESK_Y=0.775;
const ANIMALS=[
  { id:'dog', def:dogDef, x:0.18, z:-0.28, ry:-.55, s:.62,
    title:'🐶 Origami Dog', body:'A white sitting dog, folded from one square — ears up, tail curled, waiting by the firelight.', meta:'Folded paper · double-click to unfold' },
  { id:'fox', def:foxDef, x:-0.42, z:-0.42, ry:.35, s:.58,
    title:'🦊 Origami Fox', body:'Orange paper, pointy ears, big tail. The clever one of the table.', meta:'Folded paper · double-click to unfold' },
  { id:'crane', def:craneDef, x:-0.85, z:-0.05, ry:.7, s:.55,
    title:'🕊️ Origami Crane', body:'The classic. Legend says 1,000 cranes grant a wish — this one wishes you a warm Christmas.', meta:'Folded paper · double-click to unfold' },
  { id:'duck', def:duckDef, x:-0.18, z:0.08, ry:-.3, s:.5,
    title:'🦆 Origami Duck', body:'A small yellow duck who wandered in from the snow.', meta:'Folded paper · double-click to unfold' },
  { id:'frog', def:frogDef, x:0.55, z:0.02, ry:-.9, s:.52,
    title:'🐸 Origami Frog', body:'Press its back and it jumps — every beginner folds this second.', meta:'Folded paper · double-click to unfold' },
];
const animalMeshes=[];
ANIMALS.forEach(a=>{
  const m=buildFigure(a.def);
  m.position.set(a.x,DESK_Y,a.z); m.rotation.y=a.ry; m.scale.setScalar(a.s);
  m.userData.animal=a.id; a.obj=m; scene.add(m); animalMeshes.push(m);
});
/* cocoa mug + candle */
const mug=new THREE.Group(); mug.position.set(-0.62,DESK_Y,0.14);
const cup=new THREE.Mesh(new THREE.CylinderGeometry(.045,.04,.09,20),
  new THREE.MeshStandardMaterial({ color:0xc1272d, roughness:.35 }));
cup.position.y=.045; cup.castShadow=true; mug.add(cup); scene.add(mug);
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
  const hit=ray.intersectObjects(animalMeshes,false)[0];
  if(hit) openInspect(hit.object.userData.animal);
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
const tl=gsap.timeline({ scrollTrigger:{ trigger:'#scroll-space', start:'top top', end:'bottom bottom', scrub:.7 } });
shots.slice(1).forEach((s,i)=>{
  tl.to(camera.position,{x:s.pos[0],y:s.pos[1],z:s.pos[2],duration:1,ease:'power1.inOut'},i)
    .to(lookTarget,{x:s.look[0],y:s.look[1],z:s.look[2],duration:1,ease:'power1.inOut',
      onComplete:()=>{ if(s.animal) inspect(s.animal); }},i);
});
gsap.to('#hint',{opacity:0,scrollTrigger:{trigger:'#scroll-space',start:'top top',end:'12% top',scrub:true}});

/* ---------- render loop ---------- */
const clock=new THREE.Clock();
renderer.setAnimationLoop(()=>{
  const t=clock.getElapsedTime();
  fireLight.intensity=12+Math.sin(t*11)*2+Math.sin(t*23+1)*1.4;
  flames.forEach((f,i)=>{ f.scale.y=1+Math.sin(t*9+i*1.7)*.22; f.rotation.z=Math.sin(t*7+i)*.08; });
  flame.scale.y=1+Math.sin(t*13)*.18;
  candleLight.intensity=1.5+Math.sin(t*13)*.25;
  treeBulbs.forEach((b,i)=>b.material.emissiveIntensity=1.25+Math.sin(t*2.4+i*1.3)*.9);
  garlandBulbs.forEach((b,i)=>b.material.emissiveIntensity=1.7+Math.sin(t*3+i)*.6);
  star.rotation.y=t*.6;
  const p=snowGeo.attributes.position;
  for(let i=0;i<p.count;i++){ let y=p.getY(i)-.0035; if(y<0)y=2.9; p.setY(i,y); }
  p.needsUpdate=true;
  camera.lookAt(lookTarget);
  renderer.render(scene,camera);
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
const iCamera=new THREE.PerspectiveCamera(38,1,.01,20);
let iGroup=null, iMesh=null, unfoldT=0, unfoldTarget=0;
let rot={x:.3,y:-.5}, zoom=1, dragging=false, lastPX=0, lastPY=0;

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
  unfoldT=1; unfoldTarget=1; rot={x:.3,y:-.5}; zoom=1;
  if(iGroup) iScene.remove(iGroup);
  iGroup=new THREE.Group();
  iMesh=buildFigure(a.def);
  iMesh.scale.setScalar(1.55);
  iMesh.position.y=-.42;
  iGroup.add(iMesh); iGroup.position.y=-1.1;
  iScene.add(iGroup);
  document.getElementById('inspect-title').textContent=a.title;
  document.getElementById('inspect-body').textContent=a.body;
  document.querySelector('.inspect-hint').innerHTML=
    'drag to rotate · scroll to zoom · <b>double-click to unfold</b>';
  inspectEl.hidden=false; document.body.style.overflow='hidden';
  gsap.to(iGroup.position,{y:.08,duration:1.05,ease:'power3.out'});
  gsap.fromTo(iGroup.rotation,{y:-2.0},{y:0,duration:1.05,ease:'power3.out'});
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
  rot.y+=(e.clientX-lastPX)*.008;
  rot.x=THREE.MathUtils.clamp(rot.x+(e.clientY-lastPY)*.008,-1.4,1.4);
  lastPX=e.clientX; lastPY=e.clientY;
});
iCanvas.addEventListener('wheel',e=>{ e.preventDefault();
  zoom=THREE.MathUtils.clamp(zoom*(e.deltaY>0?1.1:.9),.45,2.6); },{passive:false});
iCanvas.addEventListener('dblclick',()=>{
  unfoldTarget=unfoldTarget?0:1;
  document.querySelector('.inspect-hint').innerHTML=unfoldTarget
    ? 'drag to rotate · scroll to zoom · <b>double-click to unfold</b>'
    : 'unfolding… double-click again to refold it';
});
setInterval(()=>{
  if(inspectEl.hidden||!iGroup) return;
  unfoldT+=(unfoldTarget-unfoldT)*.028;
  if(Math.abs(unfoldTarget-unfoldT)<.001) unfoldT=unfoldTarget;
  setFold(iMesh,unfoldT);
  const flat=1-unfoldT;
  iGroup.rotation.x=rot.x*(1-flat*.88);
  iGroup.rotation.y+=((rot.y+flat*Math.PI)-iGroup.rotation.y)*.12; // flip to inside of paper when flat
  if(unfoldTarget===1&&!dragging) rot.y+=.0035;   // gentle idle spin
  iCamera.position.set(0,.18,1.5*zoom);
  iCamera.lookAt(0,0,0);
  iRenderer.render(iScene,iCamera);
},1000/60);
