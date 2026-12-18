/**
 * ui.js — DOM layer: cover tear, loader, hint, animal card, inspect overlay,
 * animal list, sound (WebAudio piano carols + paper rustle), music directory,
 * fallback. No three.js here; the coordinator owns the scene.
 *
 * createUI(handlers) with handlers:
 *   onSelect(id) · onUnfoldToggle() · onCloseInspect() · onCoverTorn()
 *   onRetry?()   (fallback retry; defaults to location.reload())
 * Returns controls documented in the report / below. Sound is OFF by default
 * and an AudioContext is only created inside a user gesture.
 */

export const reducedMotion =
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Public-domain carol melodies: [midiNote, beats] + bass root per bar. */
export const TRACKS = {
  'silent-night': {
    title: 'Silent Night', bpm: 72, beatsPerBar: 3,
    bass: [48, 48, 43, 48, 53, 48, 43, 48],
    notes: [[67,1.5],[69,.5],[67,1],[64,3],[67,1.5],[69,.5],[67,1],[64,3],
            [74,2],[74,1],[71,3],[72,2],[72,1],[67,3],
            [69,2],[72,1],[71,1.5],[69,.5],[67,1],[69,1.5],[67,.5],[64,3]],
  },
  'o-christmas-tree': {
    title: 'O Christmas Tree', bpm: 84, beatsPerBar: 3,
    bass: [41, 48, 41, 43, 41, 48, 43, 41],
    notes: [[60,1],[65,1],[65,.5],[67,.5],[69,1],[71,1],[72,1],[72,1],
            [71,1],[69,1],[67,1],[69,1],[71,1],[67,1],[64,2],[0,1],
            [60,1],[65,1],[65,.5],[67,.5],[69,1],[71,1],[72,1],[72,1],
            [71,1],[69,1],[67,1],[64,1],[65,3]],
  },
  'jingle-bells': {
    title: 'Jingle Bells', bpm: 112, beatsPerBar: 4,
    bass: [48, 48, 53, 48, 50, 43, 48, 43],
    notes: [[64,1],[64,1],[64,2],[64,1],[64,1],[64,2],
            [64,1],[67,1],[60,1.5],[62,.5],[64,4],
            [65,1],[65,1],[65,1.5],[65,.5],[65,1],[64,1],[64,.5],[64,.5],
            [64,1],[62,1],[62,1],[64,1],[62,2],[67,2]],
  },
  'we-wish-you': {
    title: 'We Wish You a Merry Christmas', bpm: 96, beatsPerBar: 3,
    bass: [43, 48, 43, 45, 50, 43, 48, 43],
    notes: [[67,1],[72,1],[72,.5],[74,.5],[72,.5],[71,.5],[69,1],[69,1],
            [69,1],[74,1],[74,.5],[76,.5],[74,.5],[72,.5],[71,1],[67,1],
            [67,1],[64,1],[69,1],[69,.5],[71,.5],[69,.5],[67,.5],[66,1],[62,1],
            [67,1],[71,1],[72,2],[0,1]],
  },
};

const $ = (id) => document.getElementById(id);

/**
 * Reading-zone layout: the unfolded sheet now fills ~58% of viewport
 * height with its near edge at ~82%, so the bottom-centre controls bar
 * must stay a slim strip (top edge ≳86% of a typical viewport) instead
 * of a tall card over the signature. style.css is owned elsewhere in
 * this pass, so the scoped overrides are injected here; fold them into
 * style.css when convenient and delete this. Title/hint shrink to one
 * quiet line, buttons/progress compact, hint drops on small screens.
 */
function injectReadingZoneStyles() {
  if (typeof document === 'undefined' || document.getElementById('reading-zone-styles')) return;
  const style = document.createElement('style');
  style.id = 'reading-zone-styles';
  style.textContent = `
    #stage-controls{bottom:.65rem;padding:7px 14px 9px;max-width:min(96vw,720px)}
    #stage-controls h2{display:inline-block;margin:0 .6rem 0 0;font-size:.98rem;vertical-align:middle}
    #ctl-hint{display:inline-block;margin:0;font-size:.78rem;vertical-align:middle}
    #stage-controls .inspect-actions{margin-top:5px;gap:7px}
    #stage-controls .inspect-actions button{padding:6px 13px;font-size:.92rem;border-radius:999px}
    #ctl-progress{height:6px;margin-top:6px}
    @media (max-width:640px){
      #ctl-hint{display:none}
      #stage-controls{bottom:.5rem;padding:6px 10px 8px}
      #stage-controls .inspect-actions button{padding:5px 10px;font-size:.85rem}
    }`;
  (document.head || document.documentElement).appendChild(style);
}

export function createUI(handlers = {}) {
  injectReadingZoneStyles();
  const {
    onSelect = () => {}, onUnfoldToggle = () => {},
    onCloseInspect = () => {}, onCoverTorn = () => {},
    onRetry = () => location.reload(),
  } = handlers;

  const cover = $('cover'), loader = $('loader'), loaderBar = $('loader-bar'),
    loaderLabel = $('loader-label'), hint = $('hint'), card = $('animal-card'),
    inspect = $('inspect'), live = $('live-region'), soundBtn = $('sound-toggle');

  let torn = !!window.__coverTorn, cardAnimalId = null, lastFocus = null;

  /* ---------- announcements ---------- */
  function announce(msg) {
    if (!live) return;
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = msg; });
  }

  /* ---------- cover tear ---------- */
  function tearCover() {
    if (torn || !cover) return;
    torn = true;
    window.__coverTorn = true;
    cover.classList.add('torn');
    announce('The cover tears open. A warm Christmas room, with paper animals on the table.');
    onCoverTorn();
    setTimeout(() => { cover.hidden = true; }, reducedMotion ? 80 : 1150);
  }
  cover?.addEventListener('click', tearCover);

  /* ---------- loader ---------- */
  function setLoader(progress, label) {
    const p = progress > 1 ? progress / 100 : progress;
    if (loaderBar) loaderBar.style.width = `${Math.round(Math.min(1, Math.max(0, p)) * 100)}%`;
    if (label && loaderLabel) loaderLabel.textContent = label;
  }
  function hideLoader() {
    if (!loader || loader.hidden) return;
    setLoader(1);
    loader.classList.add('done');
    setTimeout(() => { loader.hidden = true; }, reducedMotion ? 30 : 650);
  }
  function showLoader(label) {
    if (!loader) return;
    loader.hidden = false; loader.classList.remove('done');
    if (label) setLoader(0, label);
  }

  /* ---------- hint + animal card ---------- */
  function setHint(text) { if (hint) { hint.textContent = text; hint.hidden = !text; } }
  function showCard({ id, title, body, meta } = {}) {
    if (!card) return;
    cardAnimalId = id || null;
    if (title !== undefined) $('card-title').textContent = title;
    if (body !== undefined) $('card-body').textContent = body;
    if (meta !== undefined) $('card-meta').textContent = meta;
    card.hidden = false;
  }
  function hideCard() { if (card) card.hidden = true; cardAnimalId = null; }
  $('card-inspect')?.addEventListener('click', () => {
    if (cardAnimalId) onSelect(cardAnimalId);
  });

  /* ---------- animal list (keyboard accessible) ---------- */
  const animalButtons = [...document.querySelectorAll('#animal-list [data-animal]')];
  animalButtons.forEach((btn) =>
    btn.addEventListener('click', () => onSelect(btn.dataset.animal)));
  function setActiveAnimal(id) {
    animalButtons.forEach((b) => {
      if (b.dataset.animal === id) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
  }

  /* ---------- inspect overlay ---------- */
  function showInspect({ title, body, hint: hintText, unfoldLabel } = {}) {
    if (!inspect) return;
    if (title !== undefined) $('inspect-title').textContent = title;
    if (body !== undefined) $('inspect-body').textContent = body;
    if (hintText !== undefined) $('inspect-hint').textContent = hintText;
    if (unfoldLabel !== undefined) $('inspect-unfold').textContent = unfoldLabel;
    if (inspect.hidden) {
      lastFocus = document.activeElement;
      inspect.hidden = false;
      $('inspect-unfold')?.focus({ preventScroll: true });
    }
  }
  function hideInspect() {
    if (!inspect || inspect.hidden) return;
    inspect.hidden = true;
    const back = animalButtons.find((b) => b.getAttribute('aria-current') === 'true');
    (back || (lastFocus?.isConnected ? lastFocus : null))?.focus({ preventScroll: true });
  }
  function setUnfoldLabel(label) { const b = $('inspect-unfold'); if (b) b.textContent = label; }
  function setInspectHint(text) { const h = $('inspect-hint'); if (h) h.textContent = text; }
  function setInspectBody(text) { const b = $('inspect-body'); if (b) b.textContent = text; }
  $('inspect-unfold')?.addEventListener('click', () => onUnfoldToggle());
  $('inspect-close')?.addEventListener('click', () => onCloseInspect());

  function onKeydown(e) {
    if (e.key === 'Escape' && inspect && !inspect.hidden) {
      e.preventDefault();
      onCloseInspect();
    }
  }
  document.addEventListener('keydown', onKeydown);

  /* ---------- audio: muted by default, gesture-only ---------- */
  let ctx = null, master = null, soundOn = false;
  let playingTrack = null, loopTimer = null, playGeneration = 0;

  function ensureAudio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  function pianoNote(midi, at, dur, gainPeak = 0.22) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.4;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gainPeak, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(1.4, dur));
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq(midi);
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq(midi) * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o1.connect(g); o2.connect(g2).connect(g); g.connect(lp).connect(master);
    o1.start(at); o2.start(at);
    o1.stop(at + Math.max(1.5, dur) + 0.1); o2.stop(at + Math.max(1.5, dur) + 0.1);
  }

  function scheduleLoop(track, generation) {
    const spb = 60 / track.bpm;
    const start = ctx.currentTime + 0.08;
    let t = 0;
    track.notes.forEach(([midi, beats]) => {
      if (midi > 0) pianoNote(midi, start + t * spb, beats * spb);
      t += beats;
    });
    const totalBeats = t;
    track.bass.forEach((root, bar) => {
      const at = bar * track.beatsPerBar;
      if (at < totalBeats) {
        pianoNote(root, start + at * spb, track.beatsPerBar * spb, 0.13);
        pianoNote(root + 7, start + (at + track.beatsPerBar / 2) * spb, spb, 0.06);
      }
    });
    loopTimer = setTimeout(() => {
      if (generation === playGeneration && playingTrack) scheduleLoop(track, generation);
    }, totalBeats * spb * 1000);
  }

  const trackButtons = [...document.querySelectorAll('.track-play[data-track]')];
  function refreshTrackButtons() {
    trackButtons.forEach((b) => {
      const active = b.dataset.track === playingTrack;
      b.setAttribute('aria-pressed', String(active));
      b.textContent = active ? '■ Stop' : '▶ Play';
      b.closest('[data-track-card]')?.classList.toggle('playing', active);
    });
  }

  function stopMusic() {
    playGeneration += 1;
    playingTrack = null;
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
    refreshTrackButtons();
  }

  function playTrack(id) {
    const track = TRACKS[id];
    if (!track) return false;
    if (playingTrack === id) { stopMusic(); announce(`${track.title} stopped.`); return true; }
    if (!ensureAudio()) { announce('Audio is not available in this browser.'); return false; }
    setSound(true, { silent: true }); // pressing play is the gesture that unmutes
    stopMusic();
    playingTrack = id;
    scheduleLoop(track, ++playGeneration);
    refreshTrackButtons();
    announce(`Now playing ${track.title}, a soft piano loop. Press stop any time.`);
    return true;
  }
  trackButtons.forEach((b) => b.addEventListener('click', () => playTrack(b.dataset.track)));

  function setSound(on, { silent = false } = {}) {
    if (on && !ensureAudio()) { announce('Audio is not available in this browser.'); return false; }
    soundOn = !!on;
    if (master) master.gain.value = soundOn ? 0.9 : 0;
    if (!soundOn) stopMusic();
    if (soundBtn) {
      soundBtn.setAttribute('aria-pressed', String(soundOn));
      soundBtn.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
      soundBtn.textContent = soundOn ? '🔊 Sound on' : '🔇 Sound off';
    }
    if (!silent) announce(soundOn ? 'Sound on.' : 'Sound off.');
    return soundOn;
  }
  soundBtn?.addEventListener('click', () => setSound(!soundOn));

  /** Short paper-rustle noise burst; no-op unless sound is on. */
  function rustle(intensity = 1) {
    if (!soundOn || !ctx || !master) return;
    const dur = 0.38;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    const now = ctx.currentTime;
    bp.frequency.setValueAtTime(500, now);
    bp.frequency.exponentialRampToValueAtTime(2600, now + dur * 0.45);
    bp.frequency.exponentialRampToValueAtTime(700, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.16 * Math.min(1.5, intensity), now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(bp).connect(g).connect(master);
    src.start(now);
  }

  /* ---------- fallback ---------- */
  function showFallback(message) {
    const fb = $('fallback');
    if (fb) fb.hidden = false;
    hideLoader(); hideCard(); hideInspect(); setHint('');
    if (message) announce(message);
    fb?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  }
  $('fallback-retry')?.addEventListener('click', () => onRetry());

  return {
    reducedMotion,
    announce, tearCover, get coverTorn() { return torn; },
    setLoader, hideLoader, showLoader,
    setHint, showCard, hideCard,
    showInspect, hideInspect, setUnfoldLabel, setInspectHint, setInspectBody,
    get inspectOpen() { return !!inspect && !inspect.hidden; },
    setActiveAnimal,
    setSound, get soundOn() { return soundOn; },
    rustle, playTrack, stopMusic, get playingTrack() { return playingTrack; },
    showFallback,
    destroy() { document.removeEventListener('keydown', onKeydown); stopMusic(); },
  };
}
