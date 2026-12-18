// Christmas Paper Room — integration layer (coordinator)
// Blueprint: explicit state machine owns selection/fold target; single fold
// timeline scalar t (1=folded, 0=flat); camera director owns camera; UI owns DOM.
import * as THREE from 'three';
import { buildRoom } from './room.js?v=5';
import { createRenderer, setupLighting, detectQuality } from './lighting.js?v=5';
import { ANIMALS, loadAnimals, makeInspectClone } from './origami.js?v=5';
import { createMachine } from './state.js?v=5';
import { createCameraDirector } from './camera.js?v=5';
import { createUI } from './ui.js?v=5';

const $ = id => document.getElementById(id);
let ui, machine, director, rendererKit, scene, camera, lighting, room, animals;
let selected = null;            // animal record
let foldT = 1, foldTarget = 1, foldAnim = null;  // canonical timeline, main is sole owner
let inspect = null;             // {renderer, scene, camera, group, animal, rot, zoom}
let dragging = false, downPos = null, lastClick = { id: null, time: 0 };
const clock = new THREE.Clock();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function announceFor(state) {
  const name = selected?.def?.label || '';
  const msgs = { Inspecting: `Inspecting the ${name}.`, Unfolding: `Unfolding the ${name}.`,
    Reading: `The ${name} is unfolded. The note inside is readable.`,
    Refolding: `Refolding the ${name}.`, RoomIdle: 'Back in the room.' };
  if (msgs[state]) ui?.announce(msgs[state]);
}

async function boot() {
  ui = createUI({
    onSelect: id => selectAnimal(id),
    onUnfoldToggle: () => toggleUnfold(),
    onCloseInspect: () => closeInspect(),
    onCoverTorn: () => { ui.hideLoader(); },
  });
  machine = createMachine(({ to }) => { announceFor(to); syncUI(); });
  try {
    const canvas = $('scene3d');
    rendererKit = createRenderer(canvas);
    rendererKit.setQuality(detectQuality());
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x140b06);
    camera = new THREE.PerspectiveCamera(44, innerWidth / innerHeight, 0.03, 30);
    camera.position.set(0.15, 1.9, 3.6);
    lighting = setupLighting(scene);
    ui.setLoader(0.1, 'building the room…');
    room = await buildRoom(scene, p => ui.setLoader(0.1 + p * 0.5, 'building the room…'));
    ui.setLoader(0.65, 'folding the animals…');
    animals = await loadAnimals(scene, p => ui.setLoader(0.65 + p * 0.3, 'folding the animals…'));
    director = createCameraDirector(camera, window.gsap);
    director.bindScroll(window.ScrollTrigger, shot => {
      if (machine.state === 'RoomIdle' && shot?.animal) {
        const a = animals.get(shot.animal);
        if (a) ui.showCard({ id:a.def.id, title:a.def.label, body:a.def.content.title, meta:'Click it, then unfold the note inside' });
      } else if (machine.state === 'RoomIdle') ui.hideCard();
    });
    bindPointer(canvas);
    addEventListener('resize', onResize); onResize();
    machine.dispatch({ type: 'ASSETS_READY' }); ui.hideLoader();
    ui.setLoader(1, 'ready');
    rendererKit.renderer.setAnimationLoop(tick);
  } catch (err) {
    console.error(err);
    machine.dispatch({ type: 'ERROR' });
    ui.showFallback('The 3D room could not start here — the letters are below.');
  }
}

function syncUI() {
  const s = machine.state;
  ui.setUnfoldLabel(s === 'Reading' || s === 'Unfolding' ? '🐾 refold it' : '🐾 unfold it');
}

function selectAnimal(id, queueUnfold = false) {
  const a = animals?.get(id); if (!a) return;
  if (!machine.dispatch({ type: 'SELECT', id })) return;
  selected = a; foldT = 1; foldTarget = 1; director?.setScrollEnabled(false);
  ui.hideCard();
  openInspect(a, queueUnfold);
}

function openInspect(a, queueUnfold) {
  const canvas = $('inspect3d');
  if (!inspect) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    const sc = new THREE.Scene();
    sc.add(new THREE.AmbientLight(0xfff2e0, 1.5));
    const key = new THREE.DirectionalLight(0xffd9a8, 2.2); key.position.set(1.2, 1.6, 2); sc.add(key);
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.7); fill.position.set(-1.5, 0.5, 1.5); sc.add(fill);
    inspect = { renderer: r, scene: sc, camera: new THREE.PerspectiveCamera(38, 1, 0.01, 20),
      group: null, animal: null, rot: { x: 0.12, y: -0.45 }, zoom: 1 };
    bindInspectPointer(canvas);
  }
  if (inspect.group) inspect.scene.remove(inspect.group);
  const cloneGroup = makeInspectClone(a);
  const clone = { group: cloneGroup, setFold: t => cloneGroup.setFold(t) };
  inspect.group = new THREE.Group();
  clone.group.scale.setScalar(0.82);
  clone.group.position.y = -0.28;
  inspect.group.add(clone.group);
  inspect.clone = clone; inspect.animal = a;
  inspect.rot = { x: 0.12, y: -0.45 }; inspect.zoom = 1;
  inspect.group.position.y = 0.42;
  inspect.scene.add(inspect.group);
  resizeInspect();
  ui.showInspect({ title:a.def.label, body:a.def.content.title, hint:'drag to rotate · scroll to zoom · double-click or button to unfold', unfoldLabel:'🐾 unfold it' });
  machine.dispatch({ type: 'FOCUS_COMPLETE' });
  if (!reduced) window.gsap.fromTo(inspect.group.position, { y: 0.05 }, { y: 0.42, duration: 0.9, ease: 'power3.out' });
  if (queueUnfold) toggleUnfold();
}

function toggleUnfold() {
  const s = machine.state;
  if (s === 'Inspecting' || s === 'FoldPaused') {
    if (machine.dispatch({ type: 'UNFOLD' })) { foldTarget = 0; foldAnim={from:foldT,to:0,start:performance.now(),dur:reduced?400:3200*Math.abs(foldT)}; ui.rustle?.(); }
  } else if (s === 'Reading' || s === 'Unfolding') {
    if (machine.dispatch({ type: 'REFOLD' })) { foldTarget = 1; foldAnim={from:foldT,to:1,start:performance.now(),dur:reduced?400:3200*Math.abs(1-foldT)}; ui.rustle?.(); }
  }
  syncUI();
}

function closeInspect() {
  const s = machine.state;
  if (s === 'Reading' || s === 'Unfolding' || s === 'FoldPaused') {
    machine.dispatch({ type: 'BACK' }); foldTarget = 1; foldAnim={from:foldT,to:1,start:performance.now(),dur:reduced?400:3200*Math.abs(1-foldT)};
    return;
  }
  if (machine.dispatch({ type: 'BACK' })) finishReturn();
}
function finishReturn() {
  ui.hideInspect(); director?.setScrollEnabled(true);
  machine.dispatch({ type: 'RETURN_COMPLETE' });
  selected = null;
}

function bindPointer(canvas) {
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  canvas.addEventListener('pointerdown', e => { downPos = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!downPos) return;
    const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
    downPos = null;
    if (moved > 8 || machine.state !== 'RoomIdle') return; // drag vs click threshold
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const proxies = [...animals.values()].map(a => a.pickProxy);
    const hit = ray.intersectObjects(proxies, false)[0];
    if (!hit) return;
    const id = hit.object.userData.animalId;
    const now = performance.now();
    const isDouble = lastClick.id === id && now - lastClick.time < 350;
    lastClick = { id, time: now };
    selectAnimal(id, isDouble);
  });
}

function bindInspectPointer(canvas) {
  let last = null;
  canvas.addEventListener('pointerdown', e => { dragging = true; last = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => dragging = false);
  addEventListener('pointermove', e => {
    if (!dragging || !inspect || $('inspect').hidden) return;
    inspect.rot.y = THREE.MathUtils.clamp(inspect.rot.y + (e.clientX - last[0]) * 0.008, -1.15, 0.75);
    inspect.rot.x = THREE.MathUtils.clamp(inspect.rot.x + (e.clientY - last[1]) * 0.008, -0.6, 1.1);
    last = [e.clientX, e.clientY];
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    inspect.zoom = THREE.MathUtils.clamp(inspect.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 0.5, 2.4);
  }, { passive: false });
  canvas.addEventListener('dblclick', () => toggleUnfold());
}

function onResize() {
  rendererKit?.resize(innerWidth, innerHeight);
  if (camera) { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  resizeInspect();
}
function resizeInspect() {
  if (!inspect) return;
  inspect.renderer.setSize(innerWidth, innerHeight);
  inspect.camera.aspect = innerWidth / innerHeight;
  inspect.camera.updateProjectionMatrix();
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  if (document.hidden) return;
  director?.tick();
  lighting?.update(t, dt, room);
  // canonical fold timeline: sole owner, deterministic, reversible
  const s = machine.state;
  if ((s === 'Unfolding' || s === 'Refolding') && foldAnim) {
    const k = Math.min(1, (performance.now() - foldAnim.start) / Math.max(1, foldAnim.dur));
    const e = k < .5 ? 4*k*k*k : 1 - Math.pow(-2*k+2, 3) / 2;
    foldT = foldAnim.from + (foldAnim.to - foldAnim.from) * e;
    inspect?.clone?.setFold(foldT);
    if (k >= 1) {
      foldT = foldTarget; foldAnim = null;
      machine.dispatch({ type: 'FOLD_COMPLETE' });
      if (machine.state === 'Returning') finishReturn();
      syncUI();
    }
  }
  if (inspect && !$('inspect').hidden) {
    const flat = 1 - foldT;
    if (!dragging && s === 'Inspecting' && !reduced)
      inspect.rot.y = -0.45 + Math.sin(t * 0.45) * 0.18;
    if (s === 'Unfolding' || s === 'Reading')
      inspect.rot.y += (0 - inspect.rot.y) * Math.min(1, dt * 2);
    inspect.group.rotation.x = inspect.rot.x * (1 - flat * 0.85);
    inspect.group.rotation.y = inspect.rot.y;
    inspect.camera.position.set(0, 0.15, 1.55 * inspect.zoom);
    inspect.camera.lookAt(0, 0, 0);
    inspect.renderer.render(inspect.scene, inspect.camera);
  }
  camera.lookAt(director.lookTarget);
  rendererKit.render(scene, camera);
}

boot();
