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
 * Plus pure reading/inspect-pose helpers: READING_ORBIT,
 * readingOrbitFor(), steerToReadingOrbit(), INSPECT_ORBIT,
 * inspectOrbitFor(), steerToInspectOrbit() — main.js owns the orbit
 * state and steers it (to reading while Unfolding, back to inspect
 * while Refolding, so refold never strands the camera top-down).
 */
import * as THREE from 'three';

export const SHOTS = [
  { name: 'front',   pos: [0, 2.1, 4.6],      look: [-0.1, 0.9, -0.8] },
  { name: 'dolly',   pos: [0.3, 1.8, 3.0],    look: [-0.15, 0.85, -0.4] },
  { name: 'approach',pos: [0.45, 1.45, 1.7],  look: [-0.1, 0.82, 0.0] },
  { name: 'duck-white', animal: 'duck-white', pos: [-0.15, 1.25, 1.05], look: [0.24, 0.85, 0.64] },
  { name: 'fox',     animal: 'fox',   pos: [0.15, 1.22, 0.85],  look: [-0.38, 0.88, 0.30] },
  { name: 'duck-yellow', animal: 'duck-yellow', pos: [0.35, 1.18, 1.15], look: [-0.22, 0.84, 0.64] },
  { name: 'dog',     animal: 'dog',   pos: [-0.05, 1.25, 0.95], look: [0.40, 0.88, 0.30] },
  { name: 'pullback',pos: [1.1, 1.85, 2.6],   look: [-0.1, 0.85, -0.5] },
  { name: 'wide',    pos: [0, 2.2, 4.8],      look: [-0.1, 0.9, -0.8] },
];

/**
 * Reading pose (blueprint §12: 65–85° down, sheet fills the frame).
 * The orbit state itself lives in main.js, so this is a pure helper it
 * steers with — see steerToReadingOrbit. Distances scale with sheet
 * size so every animal's note lands at the same screen size (the old
 * fixed 1.0 m / 0.75 m left the sheet at ~37% / ~28% of viewport
 * height; this puts it at ~58% at 16:9, heading at ~24% from the top
 * and the near edge at ~82%, clear of the compacted bottom controls).
 * Portrait viewports pull back so the sheet width still fits.
 */
export const READING_ORBIT = Object.freeze({
  yaw: 0, // square-on: printed up-direction aligns with screen up
  pitch: 1.3, // rad above horizon ≈ 74.5° down at the sheet
  distPerPaperM: 2.0, // dist = 2.0 × paperSizeM (dog .68 m, duck .40 m)
  targetLiftM: 0.02, // look target just above the sheet plane, not +0.09
});

export function readingOrbitFor(paperSizeM, aspect = 16 / 9) {
  const L = Number.isFinite(paperSizeM) && paperSizeM > 0 ? paperSizeM : 0.3;
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const portraitPullback = Math.min(1.6, Math.max(1, 0.72 / a));
  return {
    yaw: READING_ORBIT.yaw,
    pitch: READING_ORBIT.pitch,
    dist: READING_ORBIT.distPerPaperM * L * portraitPullback,
    targetLift: READING_ORBIT.targetLiftM,
  };
}

/**
 * Steer an orbit {yaw,pitch,dist,targetLift?} toward the reading pose
 * as the sheet flattens (frac: 0 folded → 1 flat). Early in the unfold
 * the goal stays wider/shallower so raised flaps stay in frame
 * (blueprint §12); by frac=1 it is exactly readingOrbitFor().
 * Frame-rate independent; mutates and returns `orbit`.
 */
export function steerToReadingOrbit(orbit, paperSizeM, frac, dt, aspect = 16 / 9) {
  const goal = readingOrbitFor(paperSizeM, aspect);
  const f = Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 1));
  const s = f * f * (3 - 2 * f); // smoothstep: close in late, not early
  const pitchGoal = 0.88 + (goal.pitch - 0.88) * s;
  const distGoal = goal.dist * (1.35 - 0.35 * s);
  const k = 1 - Math.exp(-Math.max(0, dt || 0) * (1.6 + 2.4 * f));
  orbit.yaw += (goal.yaw - orbit.yaw) * k;
  orbit.pitch += (pitchGoal - orbit.pitch) * k;
  orbit.dist += (distGoal - orbit.dist) * k;
  const lift = Number.isFinite(orbit.targetLift) ? orbit.targetLift : 0.09;
  orbit.targetLift = lift + (goal.targetLift - lift) * k;
  return orbit;
}

/**
 * Inspect pose: the orbit selectAnimal() starts from — three-quarter
 * view of the folded animal on the pad. Distances match the original
 * selectAnimal() values so focus-in and refold-return land identically.
 */
export const INSPECT_ORBIT = Object.freeze({
  yaw: 0.35,
  pitch: 0.62,
  distLargeM: 1.0, // paperSizeM > 0.25 (dog 0.26)
  distSmallM: 0.75, // fox 0.25, ducks 0.16
  targetLiftM: 0.09,
});

export function inspectOrbitFor(paperSizeM) {
  const L = Number.isFinite(paperSizeM) && paperSizeM > 0 ? paperSizeM : 0.3;
  return {
    yaw: INSPECT_ORBIT.yaw,
    pitch: INSPECT_ORBIT.pitch,
    dist: L > 0.25 ? INSPECT_ORBIT.distLargeM : INSPECT_ORBIT.distSmallM,
    targetLift: INSPECT_ORBIT.targetLiftM,
  };
}

/**
 * Steer an orbit back toward the inspect pose as the sheet refolds
 * (frac: 0 folded -> 1 flat, same convention as steerToReadingOrbit).
 * Mirror image of the reading steer: gentle departure from the reading
 * pose while the sheet is still flat (rate 1.6/s at frac=1), tightening
 * as it folds (4.0/s at frac=0) so the folded animal lands framed at
 * the inspect angle. Frame-rate independent; mutates and returns orbit.
 * Callers snap to inspectOrbitFor() on fold completion (skip/reduced
 * motion can outrun the exponential), unless the user is dragging.
 */
export function steerToInspectOrbit(orbit, paperSizeM, frac, dt) {
  const goal = inspectOrbitFor(paperSizeM);
  const f = Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 0));
  const k = 1 - Math.exp(-Math.max(0, dt || 0) * (1.6 + 2.4 * (1 - f)));
  orbit.yaw += (goal.yaw - orbit.yaw) * k;
  orbit.pitch += (goal.pitch - orbit.pitch) * k;
  orbit.dist += (goal.dist - orbit.dist) * k;
  const lift = Number.isFinite(orbit.targetLift) ? orbit.targetLift : 0.09;
  orbit.targetLift = lift + (goal.targetLift - lift) * k;
  return orbit;
}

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
