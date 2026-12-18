// main.js — integration: room + single-sheet origami engine (blueprint).
// Selection focuses the camera and slides the animal to the tabletop pad;
// the SAME sheet unfolds on the table (no overlay clone, no fade).
import * as THREE from 'three';
import { buildRoom } from './room.js?v=8';
import { createRenderer, setupLighting, detectQuality } from './lighting.js?v=8';
import { loadAnimals, TABLE } from './origami.js?v=8';
import { createMachine } from './state.js?v=8';
import { createCameraDirector } from './camera.js?v=8';
import { createUI } from './ui.js?v=8';

const $ = id => document.getElementById(id);
let ui, machine, director, rendererKit, scene, camera, lighting, room, animals;
let selected = null, dragging = false, downPos = null, lastClick = { id: null, time: 0 };
let orbit = { yaw: 0.35, pitch: 0.62, dist: 0.95 };
const clock = new THREE.Clock();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAD = TABLE.pad.clone();

function announceFor(state) {
  const name = selected?.def?.label || '';
  const msgs = { Inspecting: `Inspecting the ${name}. Drag to orbit, unfold when ready.`,
    Unfolding: `Unfolding the ${name}, crease by crease.`,
    Reading: `The ${name} is a flat sheet on the table. The note is readable.`,
    Refolding: `Refolding the ${name}.`, RoomIdle: 'Back in the room.' };
  if (msgs[state]) ui?.announce(msgs[state]);
}

async function boot() {
  ui = createUI({ onSelect: id => selectAnimal(id), onCoverTorn: () => ui.hideLoader() });
  machine = createMachine(({ to }) => { announceFor(to); syncControls(); });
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
        if (a) ui.showCard({ id: a.def.id, title: a.def.label, body: a.def.content.title, meta: 'Click it — it unfolds into a note' });
      } else if (machine.state === 'RoomIdle') ui.hideCard();
    });
    bindPointer(canvas); bindControls();
    addEventListener('resize', onResize); onResize();
    machine.dispatch({ type: 'ASSETS_READY' }); ui.hideLoader(); ui.setLoader(1, 'ready');
    rendererKit.renderer.setAnimationLoop(tick);
  } catch (err) {
    console.error(err);
    machine.dispatch({ type: 'ERROR' });
    ui.showFallback('The 3D room could not start here — the letters are below.');
  }
}

function syncControls() {
  const s = machine.state, bar = $('stage-controls');
  if (!bar) return;
  document.body.classList.toggle('inspecting', !!(selected && ['Focusing','Inspecting','Unfolding','FoldPaused','Reading','Refolding'].includes(s)));
  bar.hidden = !(selected && ['Focusing','Inspecting','Unfolding','FoldPaused','Reading','Refolding'].includes(s));
  $('ctl-title').textContent = selected ? selected.def.label : '';
  $('ctl-unfold').textContent =
    (s === 'Reading' || s === 'Unfolding') ? '🐾 Refold' : '✉ Unfold';
  $('ctl-pause').textContent = s === 'FoldPaused' ? '▶ Resume' : '⏸ Pause';
  $('ctl-pause').disabled = !['Unfolding','Refolding','FoldPaused'].includes(s);
  $('ctl-reverse').disabled = !['Unfolding','Refolding','FoldPaused','Reading'].includes(s);
  $('ctl-skip').disabled = !['Inspecting','Unfolding','Refolding','FoldPaused'].includes(s);
}

function selectAnimal(id, queueUnfold = false) {
  const a = animals?.get(id); if (!a) return;
  if (machine.state === 'Focusing' && selected === a) { machine.dispatch({ type: 'QUEUE_UNFOLD' }); return; }
  if (!machine.dispatch({ type: 'SELECT', id })) return;
  selected = a; director?.setScrollEnabled(false); ui.hideCard();
  orbit = { yaw: 0.35, pitch: 0.62, dist: a.def.paperSizeM > 0.25 ? 1.0 : 0.75 };
  // slide to pad (shallow arc), turn to face viewer; camera to inspect pose
  const dur = reduced ? 0 : 0.9;
  window.gsap.to(a.placement.position, { x: PAD.x, z: PAD.z, duration: dur, ease: 'power2.inOut',
    onUpdate: () => { a.placement.position.y = TABLE.topY + Math.sin(Math.min(1, this?.progress?.() || 0) * Math.PI) * 0.02; },
    onComplete: () => { a.placement.position.y = TABLE.topY; } });
  window.gsap.to(a.placement.rotation, { y: 0, duration: dur, ease: 'power2.inOut' });
  applyOrbit(true);
  setTimeout(() => {
    window.gsap.killTweensOf(a.placement.position); window.gsap.killTweensOf(a.placement.rotation);
    window.gsap.killTweensOf(camera.position); window.gsap.killTweensOf(director.lookTarget);
    a.placement.position.set(PAD.x, TABLE.topY, PAD.z); a.placement.rotation.y = 0;
    applyOrbit(false);
    machine.dispatch({ type: 'FOCUS_COMPLETE' });
    if (machine.state === 'Unfolding' || queueUnfold) startFold(0);
    syncControls();
  }, reduced ? 0 : 920);
  syncControls();
}

function applyOrbit(animate = false) {
  if (!selected) return;
  const target = new THREE.Vector3(PAD.x, TABLE.topY + 0.09, PAD.z);
  const pos = new THREE.Vector3(
    PAD.x + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist,
    TABLE.topY + 0.09 + Math.sin(orbit.pitch) * orbit.dist,
    PAD.z + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist);
  if (animate && !reduced) {
    window.gsap.to(camera.position, { x: pos.x, y: pos.y, z: pos.z, duration: 0.9, ease: 'power2.inOut', overwrite: 'auto' });
    window.gsap.to(director.lookTarget, { x: target.x, y: target.y, z: target.z, duration: 0.9, ease: 'power2.inOut', overwrite: 'auto' });
  }
  else { camera.position.copy(pos); director.lookTarget.copy(target); }
}

function startFold(target) {
  if (!selected) return;
  selected.player.speed = reduced ? 8 : 1.6;
  selected.player.playTo(target);
  ui.rustle?.();
}

function toggleUnfold() {
  const s = machine.state;
  if (s === 'Inspecting' || s === 'FoldPaused') {
    if (machine.dispatch({ type: 'UNFOLD' })) startFold(0);
  } else if (s === 'Reading' || s === 'Unfolding') {
    if (machine.dispatch({ type: 'REFOLD' })) startFold(selected.def.durationSec);
  }
  syncControls();
}

function closeInspect() {
  const s = machine.state;
  if (['Reading','Unfolding','FoldPaused'].includes(s)) {
    machine.dispatch({ type: 'BACK' }); startFold(selected.def.durationSec); syncControls(); return;
  }
  if (machine.dispatch({ type: 'BACK' })) finishReturn();
}
function finishReturn() {
  const a = selected;
  if (a) {
    const dur = reduced ? 0 : 0.9;
    window.gsap.to(a.placement.position, { x: a.home.x, y: TABLE.topY, z: a.home.z, duration: dur, ease: 'power2.inOut' });
    window.gsap.to(a.placement.rotation, { y: a.homeYaw, duration: dur, ease: 'power2.inOut' });
  }
  director?.setScrollEnabled(true); director?.returnHome(reduced ? 0 : 0.9);
  machine.dispatch({ type: 'RETURN_COMPLETE' });
  selected = null; syncControls();
  if (machine.state === 'Focusing') { /* pending selection handled by machine */ }
}

function bindControls() {
  $('ctl-unfold').addEventListener('click', toggleUnfold);
  $('ctl-back').addEventListener('click', closeInspect);
  $('ctl-pause').addEventListener('click', () => {
    if (machine.state === 'FoldPaused') {
      const dir = selected.player.target === 0 ? 'flat' : 'folded';
      if (machine.dispatch({ type: 'RESUME', direction: dir })) selected.player.resume();
    } else if (machine.dispatch({ type: 'PAUSE' })) selected.player.pause();
    syncControls();
  });
  $('ctl-reverse').addEventListener('click', () => {
    if (machine.dispatch({ type: 'REVERSE' }))
      startFold(selected.player.target === 0 ? selected.def.durationSec : 0);
    syncControls();
  });
  $('ctl-skip').addEventListener('click', () => {
    const s = machine.state;
    if (s === 'Inspecting') { machine.dispatch({ type: 'UNFOLD' }); }
    selected.player.seek(selected.player.target === 0 || s === 'Inspecting' ? 0 : selected.def.durationSec);
    machine.dispatch({ type: 'FOLD_COMPLETE' });
    const bar=$('ctl-progress'); if(bar) bar.value=selected.player.time===0?100:0;
    if (machine.state === 'Returning') finishReturn();
    syncControls();
  });
  $('ctl-read').addEventListener('click', () => {
    const r = $('letter-reader'); if (!selected) return;
    $('reader-title').textContent = selected.def.content.title;
    $('reader-body').innerHTML = selected.def.content.paragraphs.map(p => `<p>${p}</p>`).join('') +
      (selected.def.content.signature ? `<p class="sig">${selected.def.content.signature}</p>` : '');
    r.hidden = !r.hidden;
  });
  $('reader-close').addEventListener('click', () => { $('letter-reader').hidden = true; });
  addEventListener('keydown', e => {
    if (!selected) return;
    if (e.key === 'Escape') { if (!$('letter-reader').hidden) $('letter-reader').hidden = true; else closeInspect(); }
    else if (e.key === 'u' || e.key === 'U') toggleUnfold();
    else if (e.key === 'p' || e.key === 'P') $('ctl-pause').click();
    else if (e.key === 'r' || e.key === 'R') $('ctl-reverse').click();
  });
}

function bindPointer(canvas) {
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let last = null;
  canvas.addEventListener('pointerdown', e => { downPos = [e.clientX, e.clientY]; last = [e.clientX, e.clientY]; dragging = false; });
  canvas.addEventListener('pointermove', e => {
    if (!downPos || !selected || machine.state === 'RoomIdle') return;
    if (Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) > 8) dragging = true;
    if (!dragging) return;
    orbit.yaw = THREE.MathUtils.clamp(orbit.yaw - (e.clientX - last[0]) * 0.006, -1.1, 1.1);
    orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + (e.clientY - last[1]) * 0.005, 0.18, 1.35);
    last = [e.clientX, e.clientY]; applyOrbit();
  });
  canvas.addEventListener('pointerup', e => {
    const wasDrag = dragging; dragging = false; downPos = null;
    if (wasDrag) return;
    if (machine.state !== 'RoomIdle') {
      const now = performance.now();
      if (selected && now - lastClick.time < 350 && lastClick.id === selected.def.id) toggleUnfold();
      lastClick = { id: selected?.def.id, time: now };
      return;
    }
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects([...animals.values()].map(a => a.pickProxy), false)[0];
    if (!hit) return;
    const id = hit.object.userData.animalId, now = performance.now();
    const isDouble = lastClick.id === id && now - lastClick.time < 350;
    lastClick = { id, time: now };
    selectAnimal(id, isDouble);
  });
  canvas.addEventListener('wheel', e => {
    if (!selected || machine.state === 'RoomIdle') return;
    e.preventDefault();
    orbit.dist = THREE.MathUtils.clamp(orbit.dist * (e.deltaY > 0 ? 1.09 : 0.92), 0.45, 1.6);
    applyOrbit();
  }, { passive: false });
}

function onResize() {
  rendererKit?.resize(innerWidth, innerHeight);
  if (camera) { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  if (document.hidden) return;
  director?.tick();
  lighting?.update(t, dt, room);
  if (selected && ['Unfolding','Refolding'].includes(machine.state)) {
    const done = selected.player.tick(dt);
    const D = selected.def.durationSec, frac = 1 - selected.player.time / D;
    const bar = $('ctl-progress'); if (bar) bar.value = Math.round(frac * 100);
    // reading camera: widen + steepen as sheet flattens
    if (machine.state === 'Unfolding') {
      orbit.pitch += ((0.35 + frac * 0.85) - orbit.pitch) * Math.min(1, dt * 1.6);
      orbit.yaw += (0 - orbit.yaw) * Math.min(1, dt * 1.6);
      applyOrbit();
    }
    if (done) {
      machine.dispatch({ type: 'FOLD_COMPLETE' });
      if (machine.state === 'Returning') finishReturn();
      syncControls();
    }
  }
  camera.lookAt(director.lookTarget);
  rendererKit.render(scene, camera);
}

window.__origami={get animals(){return animals},get selected(){return selected},selectAnimal,toggleUnfold,closeInspect,get camera(){return camera},get machine(){return machine}};
boot();
