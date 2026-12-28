/* Persistent combo counter, back-to-back badge and clear particles. */
window.createEffects = function () {
'use strict';
// back-to-back tiers: the fire burns hotter and more stars join as the chain grows
const TIERS = [
  { from: 60, outer: '#6a5cff', mid: '#4fd8ff', core: '#ffffff', size: 29, stars: 7 }, // starfire
  { from: 30, outer: '#c0156e', mid: '#ff4fc3', core: '#ffe3f6', size: 27, stars: 5 },
  { from: 15, outer: '#0b63d6', mid: '#22c3ff', core: '#e0f8ff', size: 25, stars: 4 },
  { from: 7, outer: '#e0231a', mid: '#ff7a00', core: '#ffe27a', size: 23, stars: 3 },
  { from: 3, outer: '#d9480f', mid: '#ff9d1c', core: '#fff0a8', size: 19, stars: 2 },
  { from: 1, outer: '#b8741a', mid: '#ffc53d', core: '#fff6cf', size: 16, stars: 1 }, // just a spark
];
const HEAT = [[11, '#ff2d7a'], [7, '#ff6a00'], [4, '#ffd400'], [1, null]];
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let combo = -1, b2b = -1, comboAge = 0, b2bAge = 0, lost = null, broke = null, sparks = [], clock = 0;

const tier = (n) => TIERS.find((t) => n >= t.from);
const heat = (n, text) => (HEAT.find(([from]) => n >= from) || HEAT[HEAT.length - 1])[1] || text;
const pop = (age, from = 1.7) => (age < 220 && !calm.matches ? 1 + (from - 1) * Math.pow(1 - age / 220, 3) : 1);

function reset() { combo = -1; b2b = -1; lost = broke = null; sparks = []; }

/* Called every frame with the game's own counters, so undo and restart stay right. */
function update(stats, dt) {
  clock += dt; comboAge += dt; b2bAge += dt;
  if (stats.combo !== combo) {
    if (stats.combo < 1 && combo >= 1) lost = { n: combo, age: 0 };
    combo = stats.combo; comboAge = 0;
  }
  if (stats.b2b !== b2b) {
    if (stats.b2b < 0 && b2b >= 1) broke = { n: b2b, age: 0 };
    b2b = stats.b2b; b2bAge = 0;
  }
  if (lost && (lost.age += dt) > 500) lost = null;
  if (broke && (broke.age += dt) > 800) broke = null;
  sparks = sparks.filter((p) => (p.age += dt) < p.life);
  for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.0011 * dt; }
}

/* A burst from each cleared row; busier for longer combos and spins. */
function clear(rows, view, { width, height, combo: n, spin, b2b: chain }) {
  if (calm.matches) return;
  const { s, bx, by } = view;
  const color = chain >= 3 ? tier(chain).mid : spin ? '#d98cff' : heat(n, '#35d7ff');
  const count = Math.min(26, 8 + Math.max(0, n) * 2 + (spin ? 6 : 0));
  for (const row of rows)
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      sparks.push({
        x: bx + Math.random() * width * s, y: by + (height - 1 - row) * s + s / 2,
        vx: side * (0.05 + Math.random() * 0.35), vy: -0.45 + Math.random() * 0.4,
        size: s * (0.12 + Math.random() * 0.22), color: i % 3 ? color : '#ffffff', star: chain >= 1 && i % 2 === 0, age: 0, life: 380 + Math.random() * 420,
      });
    }
}

function label(ctx, str, x, y, size, font, color, align = 'right', edge = '#000', weight = 900) {
  ctx.font = `italic ${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size * 0.14);
  ctx.strokeStyle = edge; ctx.strokeText(str, x, y);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

/* A five-pointed star. */
function star(ctx, x, y, r, turn, color) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const d = i % 2 ? r * 0.45 : r, a = turn - Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/* One layer of fire: a round base with licking tongues, each swaying on its own beat. */
function flame(ctx, x, y, w, h, t, seed, color) {
  const sway = (i) => Math.sin(t / 130 + i * 2.1 + seed) * w * 0.14;
  const lift = (i) => 1 + Math.sin(t / 95 + i * 1.7 + seed) * 0.13;
  const tips = [[-0.78, 0.55], [-0.34, 0.84], [0.04, 1.18], [0.42, 0.78], [0.8, 0.5]];
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  let px = x - w, py = y;
  tips.forEach(([dx, dh], i) => {
    const tx = x + dx * w + sway(i), ty = y - h * dh * lift(i);
    ctx.quadraticCurveTo(px - w * 0.06, (py + ty) / 2, tx, ty);
    px = x + (i < 4 ? (dx + tips[i + 1][0]) / 2 : 1) * w;
    py = i < 4 ? y - h * 0.3 : y;
    ctx.quadraticCurveTo(tx + w * 0.04, (ty + py) / 2 + h * 0.1, px, py);
  });
  ctx.bezierCurveTo(x + w, y + w * 0.9, x - w, y + w * 0.9, x - w, y);
  ctx.fillStyle = color;
  ctx.fill();
}

/* The whole badge: fire, orbiting stars and rising embers, centered on (x, y). */
function blaze(ctx, x, y, r, tier, t, n) {
  const orbit = (front) => {
    for (let i = 0; i < tier.stars; i++) {
      const a = t / 620 + (i / tier.stars) * Math.PI * 2, depth = Math.sin(a);
      if (depth > 0 !== front) continue;
      star(ctx, x + Math.cos(a) * r * 1.5, y + depth * r * 0.55, r * (0.24 + 0.07 * depth), t / 300 + i, i % 2 ? tier.core : tier.mid);
    }
  };
  orbit(false);
  if (n >= 3) {
    ctx.save();
    ctx.shadowColor = tier.mid; ctx.shadowBlur = r;
    flame(ctx, x, y + r * 0.1, r, r * 1.9, t, 0, tier.outer);
    ctx.shadowBlur = 0;
    flame(ctx, x, y + r * 0.22, r * 0.72, r * 1.35, t, 2.4, tier.mid);
    flame(ctx, x, y + r * 0.34, r * 0.44, r * 0.8, t, 4.9, tier.core);
    ctx.restore();
    for (let i = 0; i < 3 + tier.stars * 2; i++) {
      const life = (t / 850 + i * 0.381) % 1;
      ctx.globalAlpha = 1 - life;
      star(ctx, x + Math.sin(i * 12.9 + life * 3) * r * (0.5 + life), y - life * r * 2.8, r * 0.13 * (1 - life * 0.5), life * 4, i % 2 ? tier.mid : tier.core);
    }
    ctx.globalAlpha = 1;
  } else star(ctx, x, y, r * (1.15 + Math.sin(t / 180) * 0.08), Math.sin(t / 700) * 0.25, tier.outer);
  orbit(true);
}

/* right: the edge next to the board. top/bottom: the free space under the hold box. */
/* Low detail: the same two counts as plain text, nothing moving. */
function drawPlain(ctx, right, top, k, font, color) {
  ctx.fillStyle = color; ctx.textAlign = 'right'; ctx.font = `800 ${20 * k}px ${font}`;
  if (combo >= 1) ctx.fillText(`${combo} COMBO`, right, top + 94 * k);
  if (b2b >= 1) ctx.fillText(`B2B × ${b2b}`, right, top + 130 * k);
}

function draw(ctx, { right, top, bottom, width, font, text, light, shake, plain }) {
  const k = Math.max(0.55, Math.min(1.3, (bottom - top) / 185, width / 140));
  const still = calm.matches || !shake;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  if (plain) { sparks = []; lost = broke = null; drawPlain(ctx, right, top, k, font, text); ctx.restore(); return; }

  // back-to-back: the number sits in the fire
  const n = broke ? broke.n : b2b;
  if (n >= 1) {
    const t = tier(n), r = t.size * k;
    const x = right - r * 1.75, y = top + 154 * k;
    ctx.save();
    if (broke) {
      // the fire goes out: stars drop and smoke drifts up
      const age = broke.age / 800;
      ctx.globalAlpha = 1 - age;
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * r * (0.3 + age), y - Math.abs(Math.sin(a)) * r * (0.4 + age * 1.6), r * (0.22 + age * 0.4), 0, Math.PI * 2);
        ctx.fillStyle = '#77737f'; ctx.fill();
        star(ctx, x + Math.cos(a * 2) * r * (1 + age), y + age * age * r * 3, r * 0.2, age * 6 + i, t.mid);
      }
    } else blaze(ctx, x, y, r, t, still ? 0 : clock, n);
    const size = Math.max(22 * k, r * 1.15) * (broke ? 1 : pop(b2bAge));
    label(ctx, String(n), x, y + size * 0.42, size, font, broke ? '#cfcbd6' : '#ffffff', 'center', '#1a0500');
    label(ctx, broke ? 'B2B lost' : 'B2B', x - r * 1.75 - 4 * k, y + size * 0.36, 18 * k, font,
      broke ? '#ff5c5c' : light ? t.outer : t.mid, 'right', light ? '#fff' : '#000', 800);
    ctx.restore();
  }
  // drawn last, so it stays readable in front of tall flames
  // combo
  const cy = top + 94 * k;
  const showCombo = (n, alpha, scale, drop) => {
    const color = heat(n, text), wobble = !still && n >= 7 ? Math.min(4, (n - 6) * 0.5) : 0;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(right + (Math.random() - 0.5) * wobble, cy + drop + (Math.random() - 0.5) * wobble);
    ctx.scale(scale, scale);
    ctx.font = `italic 900 ${19 * k}px ${font}`;
    const word = ctx.measureText('COMBO').width;
    const edge = light ? '#fff' : '#000';
    label(ctx, 'COMBO', 0, 0, 19 * k, font, color, 'right', edge);
    label(ctx, String(n), -word - 8 * k, 0, (44 + Math.min(n, 14)) * k, font, color, 'right', edge);
    ctx.restore();
  };
  if (combo >= 1) showCombo(combo, 1, pop(comboAge, 1.45), 0);
  else if (lost) showCombo(lost.n, 1 - lost.age / 500, 1, lost.age * 0.08);

  ctx.restore();
}

function drawSparks(ctx) {
  ctx.save();
  for (const p of sparks) {
    ctx.globalAlpha = 1 - p.age / p.life;
    ctx.fillStyle = p.color;
    if (p.star) star(ctx, p.x, p.y, p.size, p.age / 90, p.color);
    else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.restore();
}

return { reset, update, clear, draw, drawSparks };
};
