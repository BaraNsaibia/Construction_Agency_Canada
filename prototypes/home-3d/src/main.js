import { createScene } from './scene.js';
import { stateAt, copyOpacity, fieldEdge, TOP, COLORS } from './timeline.js';
import { floorY, LEVEL_HEIGHT, SLAB, ROOF } from './building.js';

const root = document.documentElement;
const sections = [...document.querySelectorAll('main > section')];
const copies = sections.map((s) => s.querySelector('.copy'));
const links = [...document.querySelectorAll('nav [data-chapter]')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const last = sections.length - 1;

let view = null;
try { view = createScene(document.getElementById('stage')); } catch (error) { root.classList.add('no-3d'); console.warn('3D view unavailable:', error.message); }

const LEVELS = ['Ground', 'Level 1', 'Level 2', 'Level 3', 'Roof'];
const USES = ['Shops and lobby', 'Offices', 'Homes', 'Homes', 'Garden and solar panels'];
const labelBox = document.getElementById('labels');
const labels = [-1, 0, 1, 2, 3, 4].map((level) => {
  const el = document.createElement('div');
  labelBox.append(el);
  return { level, el, mode: '' };
});

/** Scroll position in chapters: 0 is the top of the first section, 1 the top of the second. */
function chapterAt() {
  const y = scrollY;
  for (let i = last; i >= 0; i--) {
    const top = sections[i].offsetTop;
    if (y >= top - 1) return i === last ? last : i + (y - top) / (sections[i + 1].offsetTop - top);
  }
  return 0;
}

let p = chapterAt(), yaw = 0, yawTarget = 0, floor = ROOF, cutChoice = TOP, dirty = true, previous = 0;

const buttons = [...document.querySelectorAll('[data-floor]')];
buttons.forEach((b) => b.addEventListener('click', () => {
  floor = Number(b.dataset.floor);
  buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  dirty = true;
}));

// Drag sideways to turn the building; vertical movement still scrolls the page.
let drag = null;
addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.target.closest('a, button, .copy > *')) drag = { x: e.clientX, yaw: yawTarget }; });
addEventListener('pointermove', (e) => { if (drag) { yawTarget = drag.yaw - (e.clientX - drag.x) * 0.006; dirty = true; root.classList.add('dragging'); } });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { drag = null; root.classList.remove('dragging'); });

function resize() { view?.resize(innerWidth, innerHeight); dirty = true; }
addEventListener('resize', resize);
addEventListener('scroll', () => { dirty = true; }, { passive: true });
resize();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - previous) / 1000 || 0.016);
  previous = now;
  if (!dirty) return;
  const goal = chapterAt(), follow = calm.matches ? 1 : 1 - Math.exp(-dt * 7);
  // With reduced motion the building changes between settled chapters instead of moving.
  p += (goal - p) * follow;
  const shown = calm.matches ? Math.round(p - 0.2) : p;

  const exploring = shown > 3.9 && shown < 4.5;
  if (!exploring && !drag) yawTarget *= shown === p ? 1 - follow * 0.4 : 0;
  yaw += (yawTarget - yaw) * follow;
  const cutGoal = exploring && floor < ROOF ? floorY(floor) + LEVEL_HEIGHT - SLAB - 0.02 : TOP;
  if (cutGoal === TOP && cutChoice > 20) cutChoice = TOP;
  if (cutGoal < TOP && cutChoice > 20) cutChoice = 20;
  cutChoice += (cutGoal - cutChoice) * (calm.matches ? 1 : 1 - Math.exp(-dt * 5));

  const s = stateAt(shown), wide = innerWidth > 900;
  const cut = Math.min(s.cut, cutChoice);
  s.drawing = s.cut < TOP - 0.01;
  copies.forEach((c, i) => {
    const o = copyOpacity(goal, i, last);
    c.style.opacity = o.toFixed(3);
    c.inert = o < 0.4;
  });
  const active = Math.min(last, Math.max(0, Math.round(goal - 0.2)));
  links.forEach((a) => { if (Number(a.dataset.chapter) === active) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });

  if (view) {
    view.render(s, { yaw, cut, wide });
    placeLabels(shown, s, wide);
  }
  // Paint the field in two flat colours, split along the line that is building or unbuilding.
  const edge = fieldEdge(s.cut, view ? view.heightOnScreen : (y) => innerHeight * (0.8 - y / 40), innerHeight);
  root.style.setProperty('--above', s.above);
  root.style.setProperty('--below', s.below);
  root.style.setProperty('--edge', `${edge.toFixed(1)}px`);
  root.classList.toggle('on-dark', s.dark || (edge > 40 ? s.above : s.below) === COLORS.cobalt);
  dirty = Math.abs(goal - p) > 0.0004 || Math.abs(yawTarget - yaw) > 0.0005 || Math.abs(cutGoal - cutChoice) > 0.01 || (!exploring && !drag && Math.abs(yawTarget) > 0.001);
}

function placeLabels(at, s, wide) {
  const heights = Math.max(0, 1 - Math.abs(at - 1.2) / 0.3), layers = Math.max(0, 1 - Math.abs(at - 3.25) / 0.24);
  const mode = heights > 0 ? 'heights' : layers > 0 ? 'layers' : '';
  labelBox.style.opacity = Math.min(1, Math.max(heights, layers) * 2.2);
  for (const l of labels) {
    const hidden = !mode || (mode === 'heights' && l.level < 0);
    l.el.hidden = hidden;
    if (hidden) continue;
    if (l.mode !== mode) {
      l.mode = mode;
      l.el.className = mode;
      const height = (l.level * LEVEL_HEIGHT).toFixed(2);
      if (mode === 'heights') l.el.textContent = l.level === 0 ? '±0.00' : `+${height}`;
      else l.el.innerHTML = l.level < 0 ? '<b>Foundations</b>' : `<b>${LEVELS[l.level]}</b><span>${USES[l.level]}</span>`;
    }
    const [x, y] = view.levelEdge(l.level, s.explode, mode === 'heights' ? 17.5 : 16);
    l.el.style.transform = `translate(${Math.round(x + (wide ? 14 : 4))}px, ${Math.round(y)}px)`;
  }
}
requestAnimationFrame(frame);
