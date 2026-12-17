// Christmas Origami Room — tear cover, scroll zoom, animal inspect
gsap.registerPlugin(ScrollTrigger);

/* ---------- snow on the cover ---------- */
const snow = document.getElementById('snow');
for (let i = 0; i < 90; i++) {
  const flake = document.createElement('i');
  const size = 2 + Math.random() * 5;
  flake.style.cssText =
    `left:${Math.random() * 100}%;width:${size}px;height:${size}px;` +
    `animation-duration:${5 + Math.random() * 7}s;animation-delay:${-Math.random() * 8}s`;
  snow.appendChild(flake);
}

/* ---------- string-light bulbs along the wire ---------- */
const bulbs = document.getElementById('bulbs');
const bulbColors = ['#ffd75e', '#e63946', '#7bd88f', '#f4a261'];
for (let i = 0; i < 24; i++) {
  const x = 25 + i * 50;
  const y = 60 + Math.sin((x / 1200) * Math.PI * 2) * -28 + 26; // follow the sag
  const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('cx', x); c.setAttribute('cy', y + 8); c.setAttribute('r', 6);
  c.setAttribute('fill', bulbColors[i % bulbColors.length]);
  bulbs.appendChild(c);
}

/* ---------- tear the cover open on click ---------- */
const cover = document.getElementById('cover');
document.body.style.overflow = 'hidden'; // no scrolling until opened
cover.addEventListener('click', () => {
  cover.classList.add('torn');
  document.body.style.overflow = '';
  setTimeout(() => cover.classList.add('gone'), 1500);
}, { once: true });

/* ---------- scroll = walk closer to the table ---------- */
// The room SVG scales up toward the table (transform-origin set in CSS),
// and the hint fades once you're close.
gsap.to('#room', {
  scale: 2.6,
  ease: 'none',
  scrollTrigger: {
    trigger: '#scroll-space',
    start: 'top bottom',
    end: 'bottom bottom',
    scrub: 0.6,
  },
});
gsap.to('#hint', {
  opacity: 0,
  scrollTrigger: { trigger: '#scroll-space', start: 'top 60%', end: 'top 20%', scrub: true },
});

/* ---------- origami animal data + inspect card ---------- */
const ANIMALS = {
  crane: {
    title: '🕊️ Paper Crane',
    body: 'The classic of origami. Legend says folding 1,000 cranes grants a wish — this one is wishing everyone a warm Christmas.',
    meta: 'Difficulty: medium · Paper: cream washi',
  },
  fox: {
    title: '🦊 Paper Fox',
    body: 'A clever little fox in winter orange, sitting right in the middle of the table like it owns the cocoa.',
    meta: 'Difficulty: easy · Paper: orange kami',
  },
  rabbit: {
    title: '🐰 Paper Rabbit',
    body: 'Long ears, pink inner folds. It heard the sleigh bells first — rabbits always do.',
    meta: 'Difficulty: easy · Paper: blush pink',
  },
  deer: {
    title: '🦌 Paper Deer',
    body: 'Standing guard by the tree, antlers up, hoping to be picked for the sleigh team this year.',
    meta: 'Difficulty: hard · Paper: kraft brown',
  },
  penguin: {
    title: '🐧 Paper Penguin',
    body: 'The only guest who thinks the fireplace is too hot. It is standing as far from it as politely possible.',
    meta: 'Difficulty: easy · Paper: navy + white',
  },
};

const card = document.getElementById('card');
function inspect(name) {
  const a = ANIMALS[name];
  if (!a) return;
  document.getElementById('card-title').textContent = a.title;
  document.getElementById('card-body').textContent = a.body;
  document.getElementById('card-meta').textContent = a.meta;
  card.hidden = false;
  document.querySelectorAll('.animal').forEach(el =>
    el.classList.toggle('active', el.dataset.animal === name));
}
document.querySelectorAll('.animal').forEach(el =>
  el.addEventListener('click', () => inspect(el.dataset.animal)));
document.getElementById('card-close').addEventListener('click', () => {
  card.hidden = true;
  document.querySelectorAll('.animal').forEach(el => el.classList.remove('active'));
});

/* As you scroll closer, animals get inspected one by one automatically.
   (Clicking one yourself always overrides.) */
const order = ['crane', 'fox', 'rabbit', 'deer', 'penguin'];
order.forEach((name, i) => {
  ScrollTrigger.create({
    trigger: '#scroll-space',
    start: `${18 + i * 16}% bottom`,
    onEnter: () => inspect(name),
    onEnterBack: () => inspect(name),
  });
});
