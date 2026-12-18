/**
 * camera.js — camera director (blueprint §7/§8).
 * Scroll walk: front wide (slightly looking down) -> dolly in -> pan across
 * the tabletop pausing at crane / fox / duck / dog -> pull back wide.
 * Coordinates match the room workstream: table centre ≈ (-0.55, 0.78, -0.15),
 * room ≈ 5.5 x 4 m, fireplace back-left, tree/window back-right.
 *
 * createCameraDirector(camera, gsap, { reducedMotion }?)
 *   .shots                 [{ name, animal?, pos:[x,y,z], look:[x,y,z] }]
 *   .lookTarget            THREE.Vector3, tweened; call tick() every frame
 *   .bindScroll(ScrollTrigger, onShot)  onShot(shot, index) on nearest-shot change
 *   .focusOn(pos, look, dur?)  pos/look: [x,y,z] or Vector3; returns tween
 *   .returnHome(dur?)      back to the current scroll shot (front wide if none)
 *   .setScrollEnabled(b)   pause/resume the scrub while inspecting
 *   .tick()                camera.lookAt(lookTarget)
 *   .currentShotIndex / .dispose()
 */
import * as THREE from 'three';

export const SHOTS = [
  { name: 'front',   pos: [0, 2.1, 4.6],      look: [-0.1, 0.9, -0.8] },
  { name: 'dolly',   pos: [0.3, 1.8, 3.0],    look: [-0.15, 0.85, -0.4] },
  { name: 'approach',pos: [0.45, 1.45, 1.7],  look: [-0.1, 0.82, 0.0] },
  { name: 'duck-white', animal: 'duck-white', pos: [-0.15, 1.25, 1.05], look: [0.16, 0.85, 0.42] },
  { name: 'fox',     animal: 'fox',   pos: [0.15, 1.22, 0.85],  look: [-0.25, 0.88, 0.14] },
  { name: 'duck-yellow', animal: 'duck-yellow', pos: [0.35, 1.18, 1.15], look: [-0.10, 0.84, 0.40] },
  { name: 'dog',     animal: 'dog',   pos: [-0.05, 1.25, 0.95], look: [0.28, 0.88, 0.15] },
  { name: 'pullback',pos: [1.1, 1.85, 2.6],   look: [-0.1, 0.85, -0.5] },
  { name: 'wide',    pos: [0, 2.2, 4.8],      look: [-0.1, 0.9, -0.8] },
];

const toVec = (v) => (v && v.isVector3 ? v : new THREE.Vector3(v[0], v[1], v[2]));

export function createCameraDirector(camera, gsap, opts = {}) {
  const reduced = !!opts.reducedMotion;
  const shots = SHOTS.map((s) => ({ ...s }));
  const lookTarget = toVec(shots[0].look).clone();
  camera.position.copy(toVec(shots[0].pos));
  camera.lookAt(lookTarget);

  let scrollTween = null;
  let focusTween = null;
  let currentShotIndex = 0;

  function killFocus() {
    // Only the focus timeline — killTweensOf(camera.position) would also
    // kill the scroll-scrub timeline's tweens on the same targets.
    if (focusTween) { focusTween.kill(); focusTween = null; }
  }

  function focusOn(pos, look, dur = 0.9) {
    killFocus();
    const p = toVec(pos), l = toVec(look);
    if (reduced || dur <= 0) {
      camera.position.copy(p); lookTarget.copy(l);
      return null;
    }
    focusTween = gsap.timeline({ defaults: { duration: dur, ease: 'power2.inOut' } })
      .to(camera.position, { x: p.x, y: p.y, z: p.z }, 0)
      .to(lookTarget, { x: l.x, y: l.y, z: l.z }, 0);
    return focusTween;
  }

  function returnHome(dur = 1.0) {
    const s = shots[currentShotIndex] || shots[0];
    return focusOn(s.pos, s.look, dur);
  }

  function bindScroll(ScrollTrigger, onShot = () => {}) {
    if (ScrollTrigger && gsap.registerPlugin) gsap.registerPlugin(ScrollTrigger);
    if (scrollTween) { scrollTween.scrollTrigger?.kill(); scrollTween.kill(); }

    // Build segments; animal shots get a dwell ("pause") so the card can be read.
    const tl = gsap.timeline({ paused: true });
    const centers = [0]; // timeline time at which each shot is centred
    shots.slice(1).forEach((s, i) => {
      const prev = shots[i];
      const seg = prev.animal ? 0.85 : 1; // leave a pause a touch quicker
      tl.to(camera.position, { x: s.pos[0], y: s.pos[1], z: s.pos[2], duration: seg, ease: 'power1.inOut' })
        .to(lookTarget, { x: s.look[0], y: s.look[1], z: s.look[2], duration: seg, ease: 'power1.inOut' }, '<');
      centers.push(tl.duration());
      if (s.animal) tl.to({}, { duration: 0.55 }); // dwell on the animal
    });
    const total = tl.duration();
    const centerProgress = centers.map((t) => t / total);

    let lastIndex = -1;
    const report = (progress) => {
      let best = 0, bestDist = Infinity;
      centerProgress.forEach((cp, i) => {
        const d = Math.abs(cp - progress);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      currentShotIndex = best;
      if (best !== lastIndex) { lastIndex = best; onShot(shots[best], best); }
    };

    scrollTween = gsap.to(tl, {
      progress: 1, ease: 'none',
      scrollTrigger: {
        trigger: opts.scrollTriggerEl || '#scroll-space',
        start: 'top top', end: 'bottom bottom',
        scrub: reduced ? true : 0.7,
        onUpdate: (self) => report(self.progress),
        onRefresh: (self) => report(self.progress),
      },
    });
    report(0);
    return scrollTween;
  }

  function setScrollEnabled(enabled) {
    const st = scrollTween?.scrollTrigger;
    if (!st) return;
    if (enabled) { st.enable(); scrollTween?.play(); } else { st.disable(false); scrollTween?.pause(); }
  }

  return {
    shots,
    lookTarget,
    bindScroll,
    focusOn,
    returnHome,
    setScrollEnabled,
    tick() { camera.lookAt(lookTarget); },
    get currentShotIndex() { return currentShotIndex; },
    get currentShot() { return shots[currentShotIndex]; },
    dispose() {
      killFocus();
      if (scrollTween) { scrollTween.scrollTrigger?.kill(); scrollTween.kill(); scrollTween = null; }
    },
  };
}
