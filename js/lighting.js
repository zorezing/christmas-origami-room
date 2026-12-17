/**
 * lighting.js — renderer, post-processing and practical lighting for the
 * Christmas origami room (workstream 2: LIGHTING / RENDERING).
 *
 * Art direction (blueprint §5.3): warm night interior, pendant ~2700 K,
 * fire orange (~1900 K visual), practical lamps warm white, cool blue
 * window fill. Exposure protects the paper whites; bloom touches only
 * emissives (flames, bulbs) — never the room at large.
 *
 * Hard-won values from the previous version, do not "improve" casually:
 *   - UnrealBloomPass strength 0.5 washed the whole room white.
 *     0.22 / radius 0.5 / threshold 0.88 worked. Keep them.
 *   - scene.environmentIntensity 0.16 (RoomEnvironment IBL) worked.
 *     Higher values flatten the night mood into grey haze.
 *   - ACESFilmic at exposure ~1.0. Tone mapping happens exactly once:
 *     renderer.toneMapping is set, the RenderPass renders linear HDR
 *     into the composer's half-float target (three suppresses material
 *     tone mapping when rendering to a target), and OutputPass applies
 *     the single ACES + sRGB output transform at the end of the chain.
 *     Do NOT add another tone-mapping / colour-space pass.
 *
 * GTAO is deliberately NOT included: a static import cannot be wrapped
 * in try/catch (a missing path would kill the whole module), a dynamic
 * import would break the synchronous createRenderer() contract, and
 * screen-space AO on top of the room module's contact shadows / baked
 * occlusion double-darkens corners (blueprint §5.1/§5.2). Contact
 * grounding is the room module's job; revisit GTAO only after profiling.
 *
 * Coordinate defaults follow the blueprint (§4): room 5.5 x 4 x 2.7 m,
 * table centre (0, 0, 0.2) with top y=0.75, fireplace back-left
 * x=-1.8 / z=-1.9, tree back-right (1.85, -1.35), sofa on the right
 * wall, pendant above the table at y~2.1. Every light is returned so
 * the integrator can reposition if the room module's layout differs,
 * and setupLighting(scene, { positions }) can override up front.
 *
 * Usage:
 *   const { renderer, composer, resize, render, setQuality } =
 *     createRenderer(canvas);
 *   const lights = setupLighting(scene);        // after createRenderer
 *   // per frame: lights.update(tSeconds, dtSeconds, room);
 *   //            render(scene, camera);
 *   addEventListener('resize', () =>
 *     resize(innerWidth, innerHeight));
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Quality tiers: DPR clamp, shadow resolution, bloom strength (§10). */
export const QUALITY_TIERS = Object.freeze({
  low:      { dpr: 1.0,  spotShadow: 512,  pendantShadow: 0,    bloomStrength: 0.18 },
  standard: { dpr: 1.25, spotShadow: 1024, pendantShadow: 1024, bloomStrength: 0.22 },
  high:     { dpr: 1.5,  spotShadow: 2048, pendantShadow: 1024, bloomStrength: 0.22 },
});

/** Single source of truth for the tuned values (also handy for QA). */
export const LIGHTING_TUNING = Object.freeze({
  exposure: 1.0,
  environmentIntensity: 0.16,
  bloom: { strength: 0.22, radius: 0.5, threshold: 0.88 },
  pendant:   { color: 0xffb877, intensity: 8,    distance: 10, decay: 1.7 }, // ~2700 K
  tableSpot: { color: 0xffc38a, intensity: 7,    distance: 6,  decay: 1.6 },
  fire:      { color: 0xff6a22, intensity: 11,   distance: 7,  decay: 1.8 }, // ~1900 K
  sofaLamp:  { color: 0xffc38a, intensity: 5.5,  distance: 6,  decay: 1.8 },
  treeGlow:  { color: 0xffd9a0, intensity: 6,    distance: 5,  decay: 1.8 },
  windowFill:{ color: 0x7fa8e0, intensity: 0.35 },                            // cool night blue
  hemisphere:{ sky: 0xffe2c4, ground: 0x3a2114, intensity: 0.35 },
  ambient:   { color: 0xffd9b0, intensity: 0.18 },
});

/**
 * Conservative capability guess (§10: start low, adapt later; the caller
 * can always override with setQuality). UA is only one signal among
 * cores / memory / DPR, and 'high' must be earned, not assumed.
 *
 * @returns {'low'|'standard'|'high'}
 */
export function detectQuality() {
  if (typeof navigator === 'undefined') return 'standard';

  const ua = navigator.userAgent || '';
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua)); // iPad desktop UA
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory; // Chrome-only, GiB, capped at 8
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  const saveData = !!(navigator.connection && navigator.connection.saveData);

  if (saveData || cores <= 2) return 'low';
  if (mobile) return cores >= 8 && memory >= 8 ? 'standard' : 'low';
  if (cores <= 4 || (memory !== undefined && memory <= 2)) return 'low';
  // High needs real headroom: many cores, a hi-dpi display worth feeding,
  // and (where reported) plenty of memory. A 1080p desktop lands on
  // 'standard' — deliberate; setQuality('high') is one call away.
  if (cores >= 8 && dpr >= 1.25 && (memory === undefined || memory >= 8)) {
    return 'high';
  }
  return 'standard';
}

// Module-level registries so setQuality() can retune shadow maps on the
// lights setupLighting() created, and setupLighting() can find the
// renderer for PMREM without changing its (scene) signature.
let activeRenderer = null;
let activeLights = null;
let activeTier = 'standard';

function applyShadowTier(tier) {
  if (!activeLights) return;
  const cfg = QUALITY_TIERS[tier];
  const setShadow = (light, size) => {
    if (!light) return;
    if (size === 0) {
      light.castShadow = false;
      return;
    }
    light.castShadow = true;
    if (light.shadow.mapSize.x !== size) {
      light.shadow.mapSize.set(size, size);
      if (light.shadow.map) { // force realloc at the new resolution
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }
  };
  // The table spot is the paper-anchoring shadow (§5.2) — it keeps its
  // shadow at every tier. The pendant's room-wide cube shadow is the
  // expensive one, so it is the first to go on 'low'.
  setShadow(activeLights.tableSpot, cfg.spotShadow);
  setShadow(activeLights.pendant, cfg.pendantShadow);
}

/**
 * Create the WebGL2 renderer + EffectComposer chain:
 *   RenderPass -> UnrealBloomPass (emissives only) -> OutputPass (ACES)
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{ quality?: 'low'|'standard'|'high' }} [options]
 * @returns {{ renderer: THREE.WebGLRenderer, composer: EffectComposer,
 *             bloomPass: UnrealBloomPass, tier: string,
 *             resize: (w:number,h:number)=>void,
 *             render: (scene:THREE.Scene,camera:THREE.Camera)=>void,
 *             setQuality: (tier:string)=>void }}
 */
export function createRenderer(canvas, options = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true, // helps if anything renders outside the composer
    powerPreference: 'high-performance',
    stencil: false,
  });
  activeRenderer = renderer;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHTING_TUNING.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Scene/camera are bound per render() call, so placeholders are fine.
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(1, 1),
    LIGHTING_TUNING.bloom.strength,
    LIGHTING_TUNING.bloom.radius,
    LIGHTING_TUNING.bloom.threshold,
  );
  const composer = new EffectComposer(renderer);
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  let width = Math.max(1, canvas.clientWidth || innerWidth || 1);
  let height = Math.max(1, canvas.clientHeight || innerHeight || 1);
  let tier = QUALITY_TIERS[options.quality] ? options.quality : detectQuality();

  function applySize() {
    const dpr = Math.min(devicePixelRatio || 1, QUALITY_TIERS[tier].dpr);
    renderer.setPixelRatio(dpr);
    // updateStyle=false: page CSS owns the canvas box (fullscreen).
    renderer.setSize(width, height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
  }

  function setQuality(next) {
    if (!QUALITY_TIERS[next]) return;
    tier = next;
    activeTier = next;
    bloomPass.strength = QUALITY_TIERS[next].bloomStrength;
    applyShadowTier(next);
    applySize();
  }

  function resize(w, h) {
    width = Math.max(1, Math.floor(w) || 1);
    height = Math.max(1, Math.floor(h) || 1);
    applySize();
  }

  function render(scene, camera) {
    renderPass.scene = scene;
    renderPass.camera = camera;
    composer.render();
  }

  setQuality(tier); // applies DPR clamp, bloom strength, initial size
  activeTier = tier;

  return {
    renderer,
    composer,
    bloomPass,
    get tier() { return tier; },
    resize,
    render,
    setQuality,
  };
}

// Base emissiveIntensity / rotation per object, captured on first sight
// so update() modulates around the room module's authored values
// instead of stomping them. WeakMap: no leaks, no userData pollution.
const baseValues = new WeakMap();
function baseOf(obj, key, fallback) {
  let entry = baseValues.get(obj);
  if (!entry) { entry = {}; baseValues.set(obj, entry); }
  if (entry[key] === undefined) entry[key] = fallback;
  return entry[key];
}

/**
 * Build all practical lights + IBL and add them to the scene.
 * Call after createRenderer() (PMREM needs the renderer), or pass
 * { renderer } explicitly. Without a renderer the IBL step is skipped
 * with a warning and the direct lights still carry the scene.
 *
 * Pendant + tableSpot intensities are tuned as a pair: their combined
 * illuminance on the tabletop matches the single 13-intensity pendant
 * that previously kept paper whites intact, split so the spot can cast
 * the soft anchoring shadow (§5.2) without blowing out the paper.
 * Note: the room module should leave the pendant shade castShadow=false,
 * or the pendant's cube shadow will ring the table with shade geometry.
 *
 * @param {THREE.Scene} scene
 * @param {{ renderer?: THREE.WebGLRenderer,
 *           positions?: Object<string, [number,number,number]> }} [options]
 * @returns {{ pendant, fire, sofaLamp, treeGlow, tableSpot, windowFill,
 *             update: (t:number, dt:number, room?:object)=>void }}
 */
export function setupLighting(scene, options = {}) {
  const T = LIGHTING_TUNING;
  const pos = {
    pendant:   [0, 2.08, 0.2],
    tableSpot: [0.18, 2.02, 0.55],
    tableTarget: [0, 0.75, 0.2],
    fire:      [-1.8, 0.6, -1.5],
    sofaLamp:  [2.35, 1.3, 0.9],
    treeGlow:  [1.85, 1.45, -1.25],
    windowFill: [2.4, 1.9, -1.7],
    ...(options.positions || {}),
  };

  // --- Image-based lighting: faint warm room bounce, not a wash. ---
  const renderer = options.renderer || activeRenderer;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = T.environmentIntensity;
    envScene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    pmrem.dispose();
  } else {
    console.warn('[lighting] setupLighting before createRenderer: IBL skipped');
  }
  // No scene.background / fog here: background is the room's business
  // and whole-room haze is exactly what washed out the last version.

  // --- Low ambient floor so shadowed corners read as night, not void.
  // Kept small because IBL already contributes; stacking full ambient +
  // hemisphere + environment is the double-counting trap of §5.2. ---
  scene.add(new THREE.AmbientLight(T.ambient.color, T.ambient.intensity));
  scene.add(new THREE.HemisphereLight(
    T.hemisphere.sky, T.hemisphere.ground, T.hemisphere.intensity));

  // --- Pendant over the table: main warm key, room-wide soft shadow. ---
  const pendant = new THREE.PointLight(
    T.pendant.color, T.pendant.intensity, T.pendant.distance, T.pendant.decay);
  pendant.position.set(...pos.pendant);
  pendant.castShadow = true;
  pendant.shadow.mapSize.set(1024, 1024);
  pendant.shadow.camera.near = 0.1;
  pendant.shadow.camera.far = 8;
  pendant.shadow.bias = -0.004;
  pendant.shadow.normalBias = 0.02;
  scene.add(pendant);

  // --- Table spot: slightly off-axis so paper shadows fall visibly
  // across the wood and anchor each animal to the surface. ---
  const tableSpot = new THREE.SpotLight(
    T.tableSpot.color, T.tableSpot.intensity, T.tableSpot.distance,
    0.6, 1.0, T.tableSpot.decay); // angle, penumbra (fully soft edge)
  tableSpot.position.set(...pos.tableSpot);
  tableSpot.target.position.set(...pos.tableTarget);
  tableSpot.castShadow = true;
  tableSpot.shadow.mapSize.set(1024, 1024);
  tableSpot.shadow.camera.near = 0.2;
  tableSpot.shadow.camera.far = 4;
  tableSpot.shadow.bias = -0.0002;
  tableSpot.shadow.normalBias = 0.015;
  scene.add(tableSpot, tableSpot.target);

  // --- Fireplace: orange, no shadow (flicker + shadow map = shimmer;
  // the pendant/spot already ground the furniture). ---
  const fire = new THREE.PointLight(
    T.fire.color, T.fire.intensity, T.fire.distance, T.fire.decay);
  fire.position.set(...pos.fire);
  scene.add(fire);
  const fireBasePos = fire.position.clone();

  // --- Practicals: sofa lamp and tree glow, warm pools, no shadows. ---
  const sofaLamp = new THREE.PointLight(
    T.sofaLamp.color, T.sofaLamp.intensity, T.sofaLamp.distance, T.sofaLamp.decay);
  sofaLamp.position.set(...pos.sofaLamp);
  scene.add(sofaLamp);

  const treeGlow = new THREE.PointLight(
    T.treeGlow.color, T.treeGlow.intensity, T.treeGlow.distance, T.treeGlow.decay);
  treeGlow.position.set(...pos.treeGlow);
  scene.add(treeGlow);

  // --- Cool blue spill from the snowy window: the one cold note that
  // makes the warm interior read warm by contrast. Directional so it
  // rakes across the room instead of pooling like another lamp. ---
  const windowFill = new THREE.DirectionalLight(
    T.windowFill.color, T.windowFill.intensity);
  windowFill.position.set(...pos.windowFill);
  windowFill.target.position.set(0, 0.9, 0);
  scene.add(windowFill, windowFill.target);

  // --- Fire flicker state: smoothed noise, never raw per-frame random
  // (raw random strobes; layered sines + a low-passed random walk
  // breathe like a real fire). ---
  let flicker = 0;       // smoothed noise value, roughly [-1, 1]
  let flickerTarget = 0;
  let flickerTimer = 0;

  /**
   * Per-frame animation. All room fields are optional:
   *   room.flames       Mesh[] with userData.baseY = authored scale.y
   *   room.treeBulbs    Mesh[] (or Material[]) with emissiveIntensity
   *   room.garlandBulbs same
   *   room.snow         { update(t, dt) }
   *   room.candleLight / room.candleFlame  optional extra practical
   */
  function update(t, dt, room) {
    const step = Math.min(Math.max(dt || 0, 0), 0.05); // tab-switch guard

    // Retarget the random walk ~7x/sec, then low-pass toward it.
    flickerTimer -= step;
    if (flickerTimer <= 0) {
      flickerTimer = 0.12 + Math.random() * 0.08;
      flickerTarget = Math.random() * 2 - 1;
    }
    const k = 1 - Math.exp(-step * 9);
    flicker += (flickerTarget - flicker) * k;

    const wave = Math.sin(t * 11) * 0.45 + Math.sin(t * 23 + 1.3) * 0.3 +
      Math.sin(t * 5.1 + 0.7) * 0.25;
    const fireLevel = 1 + wave * 0.07 + flicker * 0.13; // ~±20% total
    fire.intensity = T.fire.intensity * fireLevel;
    // Tiny positional dance so highlights crawl on stone and wood.
    fire.position.set(
      fireBasePos.x + Math.sin(t * 7.3) * 0.02,
      fireBasePos.y + flicker * 0.025,
      fireBasePos.z + Math.cos(t * 6.1) * 0.015,
    );

    if (!room) return;

    if (Array.isArray(room.flames)) {
      room.flames.forEach((flame, i) => {
        if (!flame || !flame.scale) return;
        const baseY = (flame.userData && flame.userData.baseY) || flame.scale.y || 1;
        flame.scale.y = baseY *
          (1 + Math.sin(t * 9 + i * 1.7) * 0.13 + flicker * 0.08);
        const baseRotZ = baseOf(flame, 'rotZ', flame.rotation.z || 0);
        flame.rotation.z = baseRotZ + Math.sin(t * 7 + i * 1.3) * 0.07;
        const mat = flame.material;
        if (mat && mat.emissiveIntensity !== undefined) {
          const base = baseOf(mat, 'emissive', mat.emissiveIntensity);
          mat.emissiveIntensity = base * (0.9 + fireLevel * 0.18);
        }
      });
    }

    // Bulb twinkle around authored emissiveIntensity. Peak is 1.2x base
    // so bulbs authored >= ~1.5 cross the 0.88 bloom threshold and glow,
    // while dimmer ornaments stay un-bloomed. Room should author lit
    // bulbs at emissiveIntensity 1.6-2.4 for the intended halo.
    const twinkle = (list, speed, depth) => {
      if (!Array.isArray(list)) return;
      list.forEach((item, i) => {
        const mat = item && (item.material || item);
        if (!mat || mat.emissiveIntensity === undefined) return;
        const base = baseOf(mat, 'emissive', mat.emissiveIntensity);
        mat.emissiveIntensity =
          base * (1 - depth + depth * 2 * (0.5 + 0.5 * Math.sin(t * speed + i * 1.3)));
      });
    };
    twinkle(room.treeBulbs, 2.4, 0.2);
    twinkle(room.garlandBulbs, 3.0, 0.17);
    twinkle(room.bulbs, 2.7, 0.18);

    if (room.candleLight) {
      const base = baseOf(room.candleLight, 'intensity', room.candleLight.intensity);
      room.candleLight.intensity = base * (1 + Math.sin(t * 13) * 0.14 + flicker * 0.06);
    }
    if (room.candleFlame && room.candleFlame.scale) {
      const f = room.candleFlame;
      const baseY = (f.userData && f.userData.baseY) || f.scale.y || 1;
      f.scale.y = baseY * (1 + Math.sin(t * 13) * 0.16);
    }

    if (room.snow && typeof room.snow.update === 'function') {
      room.snow.update(t, step);
    }
  }

  const lights = { pendant, fire, sofaLamp, treeGlow, tableSpot, windowFill, update };
  activeLights = lights;
  applyShadowTier(activeTier); // honour a setQuality() that ran earlier
  return lights;
}
