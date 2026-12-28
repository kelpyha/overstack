(function () {
'use strict';
const { Game, ROT, SHAPES, DEFAULT_RULES, DEFAULT_HANDLING } = window.Tetro;
const $ = (id) => document.getElementById(id);
const Theme = window.TetroTheme;
let C = Theme.apply(Theme.DEFAULT), sheet = null;

/* ---------- saved data ---------- */
const DEFAULT_KEYS = {
  left: ['ArrowLeft'], right: ['ArrowRight'], soft: ['ArrowDown'], hard: ['Space'],
  cw: ['ArrowUp', 'KeyX'], ccw: ['KeyZ', 'ControlLeft'], r180: ['KeyA'], hold: ['KeyC', 'ShiftLeft'],
  retry: ['KeyR'], pause: ['Escape'], undo: ['Backspace'], redo: ['Backslash'],
  garbage: ['KeyG'], wipe: ['KeyK'], editor: ['KeyE'],
  next: ['KeyN'], hint: ['KeyH'], manual: ['KeyM'], menu: ['KeyQ'],
};
const ACTION_NAMES = {
  left: 'Move left', right: 'Move right', soft: 'Soft drop', hard: 'Hard drop', cw: 'Rotate clockwise',
  ccw: 'Rotate counter-clockwise', r180: 'Rotate 180°', hold: 'Hold', retry: 'Restart', pause: 'Pause / settings',
  undo: 'Undo (practice modes)', redo: 'Redo (practice modes)', garbage: 'Add garbage (Zen)',
  wipe: 'Clear board (Zen)', editor: 'Board editor',
  next: 'New puzzle / queue', hint: 'Show answer / hint', manual: 'Open manual', menu: 'Main menu',
};
const DEFAULT_VISUAL = {
  ghost: 0.35, ghostWhite: false, grid: true, shake: true, volume: 0.4, invisible: false,
  countdown: true, ldm: false, effects: true, drop: true, showStats: true, showKeys: false, zoom: 1, manualGarbage: 4,
};
const ZEN_RULES = { topOut: 'reset' };

/* Old defaults move on to the new ones; a deliberate choice is kept. */
function upgrade(theme) {
  if (!theme || theme.version >= 3) return theme;
  const next = { ...theme, version: 3 };
  if (!(theme.version >= 2) && next.palette === 'Graphite') next.palette = 'Arcade';
  if (next.font === 'System' && next.display === 'Rounded') next.font = next.display = 'Verdana';
  return next;
}
function load() {
  let raw = window.__TETRO_SAVE__;
  try { if (!raw) raw = JSON.parse(localStorage.getItem('tetro') || 'null'); } catch (e) { raw = null; }
  raw = raw || {};
  return {
    zen: { ...DEFAULT_RULES, ...ZEN_RULES, ...raw.zen },
    handling: { ...DEFAULT_HANDLING, ...raw.handling },
    visual: { ...DEFAULT_VISUAL, ...raw.visual },
    keys: { ...structuredClone(DEFAULT_KEYS), ...raw.keys },
    records: raw.records || {}, map: raw.map || null,
    theme: { ...Theme.DEFAULT, ...upgrade(raw.theme), saved: { ...(raw.theme && raw.theme.saved) } },
    mode: raw.mode || 'zen', variants: raw.variants || {}, opener: raw.opener, tspin: raw.tspin, fourwide: raw.fourwide,
  };
}
const store = load();
let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const json = JSON.stringify(store);
    const native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.store;
    if (native) native.postMessage(json);
    else try { localStorage.setItem('tetro', json); } catch (e) { /* storage unavailable */ }
  }, 150);
}

/* ---------- modes ---------- */
const MODES = {
  zen: { name: 'Zen', practice: true },
  opener: { name: 'Opener trainer', practice: true },
  fourwide: { name: '4-wide trainer', variants: [3, 6], def: 3, unit: 'residual cells', practice: true },
  tspin: { name: 'T-spin practice', variants: [1, 2, 3], def: 1, unit: 'T-spin doubles', practice: true },
  sprint: { name: 'Sprint', variants: [20, 40, 100, 1000], def: 40, unit: 'lines', rules: (v) => ({ goal: 'lines', goalValue: v }), record: 'time' },
  blitz: { name: 'Blitz / Ultra (2 min)', rules: () => ({ goal: 'time', goalValue: 120 }), record: 'score' },
  marathon: { name: 'Marathon', rules: () => ({ goal: 'marathon', goalValue: 150 }), record: 'score' },
  master: { name: 'Master (20G)', rules: () => ({ goal: 'lines', goalValue: 200, gravity: 20 }), record: 'lines' },
  cheese: { name: 'Cheese race', variants: [10, 18, 100, 0], def: 18, unit: 'lines', rules: (v) => ({ goal: 'cheese', goalValue: v, cheeseHeight: 9 }), record: 'time' },
  survival: { name: 'Survival', variants: [2, 1.5, 1, 0.5], def: 1, unit: 's per line', rules: (v) => ({ timerInterval: v, garbageDelay: 0 }), record: 'survive' },
  tsd: { name: '20 TSD', rules: () => ({ goal: 'tsd', goalValue: 20 }), record: 'tsd' },
  pc: { name: 'Perfect clear training', practice: true, rules: () => ({ goal: 'pc' }), record: 'pc' },
  map: { name: 'Downstack map', practice: true, rules: () => ({ goal: 'map' }), record: 'time' },
  mph: { name: 'MPH (no hold, no next)', rules: () => ({ goal: 'lines', goalValue: 40, nextCount: 0, hold: false, randomizer: 'classic' }), record: 'time' },
};
let mode = MODES[store.mode] ? store.mode : 'zen';
const variant = () => store.variants[mode] ?? MODES[mode].def;
const recordKey = () => mode + (MODES[mode].variants ? ':' + variant() : '');
function rulesFor() {
  if (mode === 'zen') return { ...store.zen };
  if (practice.active()) return { ...DEFAULT_RULES, ...practice.rules() };
  return { ...DEFAULT_RULES, topOut: 'end', ...MODES[mode].rules(variant()) };
}

/* ---------- state ---------- */
const fx = window.createEffects();
const inMenu = () => !$('menu').classList.contains('hidden');
let game, last = performance.now(), countdown = 0, paused = false, editing = false, recorded = false;
let texts = [], flashes = [], shake = 0, pcCount = 0, capture = null;

function restart() {
  game = new Game(rulesFor(), store.handling, (Math.random() * 2 ** 32) >>> 0);
  if (mode === 'map') loadMap();
  if (practice.active()) practice.setup(game);
  $('side').classList.toggle('hidden', !practice.active());
  $('edit').classList.toggle('hidden', !MODES[mode].practice || practice.active());
  fx.reset();
  countdown = mode !== 'zen' && !practice.active() && store.visual.countdown ? 1200 : 0;
  recorded = false; paused = false; texts = []; flashes = []; pcCount = 0;
  trails = []; blinks = []; impact = null; danger = 0;
  last = performance.now();
  showRecord();
}

function loadMap() {
  if (store.map) applyCode(store.map);
  else {
    for (let i = 0; i < 8; i++) game.addRow(game.nextHole(100));
  }
  // lift the current piece's snapshot so undo returns to the loaded map
  game.pieceStart = game.snapshot();
}

/* ---------- board codes ---------- */
function boardCode() {
  const rows = game.board.slice(0, game.stackHeight()).map((r) => r.map((c) => c || '.').join(''));
  return rows.reverse().join('\n');
}
function applyCode(text) {
  const rows = text.trim().split(/[\n/]+/).map((s) => s.trim()).filter(Boolean).reverse();
  if (rows.some((r) => r.length !== game.rules.width || /[^.IOTSZJLG]/i.test(r))) return false;
  if (rows.length > game.rows - 4) return false;
  for (const row of game.board) row.fill(null);
  rows.forEach((s, y) => [...s.toUpperCase()].forEach((c, x) => { if (c !== '.') game.board[y][x] = c; }));
  game.link();
  unstick();
  return true;
}
function unstick() {
  const p = game.piece;
  while (p && !game.fits(p.type, p.r, p.x, p.y) && p.y < game.rows - 4) p.y++;
}

/* ---------- sound (synthesised) ---------- */
let audio = null;
function tone(freq, dur, type = 'triangle', gain = 1, delay = 0, slide = 0) {
  const vol = store.visual.volume;
  if (!vol || !audio) return;
  const t = audio.currentTime + delay;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol * gain * 0.25, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + dur);
}
const SOUNDS = {
  move: () => tone(220, 0.04, 'square', 0.3),
  rotate: () => tone(330, 0.06, 'triangle', 0.6),
  spinrotate: () => { tone(520, 0.08); tone(780, 0.1, 'triangle', 1, 0.05); },
  hold: () => tone(280, 0.1, 'sine', 0.8, 0, 200),
  lock: () => tone(130, 0.08, 'sine', 1.2, 0, -60),
  garbage: () => tone(90, 0.18, 'sawtooth', 0.8, 0, -40),
  topout: () => tone(300, 0.6, 'sawtooth', 0.8, 0, -250),
  fault: () => tone(150, 0.15, 'square', 0.6),
  finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.9, i * 0.09)),
};

function handleEvents() {
  for (const e of game.events.splice(0)) {
    if (SOUNDS[e.type]) SOUNDS[e.type]();
    if (e.type === 'lock') onLock(e);
    if (e.type === 'clear') onClear(e);
    if (practice.active()) practice.event(e);
    if (e.type === 'fault' && mode !== 'fourwide') texts.push({ main: 'Finesse', sub: `${e.faults} extra key${e.faults > 1 ? 's' : ''}`, age: 0, tone: 'bad' });
    if (e.type === 'pcfail') texts.push({ main: 'No perfect clear', sub: 'Board reset', age: 0, tone: 'bad' });
  }
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const TRAIL = { I: '#35d7ff', J: '#4d8dff', L: '#ff9a3d', O: '#ffe14d', S: '#5cf07a', T: '#d27bff', Z: '#ff5c7a' };
const DIP = 200, TRAIL_MS = 190, FLASH_MS = 140;
let trails = [], blinks = [], impact = null, danger = 0;
function onLock(e) {
  if (store.visual.ldm) return;
  const still = reducedMotion.matches;
  const dropped = e.drop > 0 && store.visual.drop && !still;
  if (dropped) {
    // one streak per column, from where the piece started down to its top cell
    for (const x of new Set(e.cells.map((c) => c[0]))) {
      const y = Math.max(...e.cells.filter((c) => c[0] === x).map((c) => c[1]));
      trails.push({ x, y, drop: e.drop, color: (C.blocks && C.blocks[e.piece]) || TRAIL[e.piece], age: 0 });
    }
    impact = { age: 0, depth: Math.min(11, 5 + e.drop * 0.35) };
  } else if (store.visual.shake) shake = 4;
  if (!still && !store.visual.invisible)
    // cells in a cleared row are gone; those above it have moved down
    for (const [x, y] of e.cells) if (!e.rows.includes(y)) blinks.push({ x, y: y - e.rows.filter((r) => r < y).length, age: 0 });
}
function onClear(e) {
  const names = ['', 'Single', 'Double', 'Triple', 'Quad', 'Penta'];
  const spin = e.spin ? (e.spin === 'mini' ? 'Mini ' : '') + e.piece + '-spin ' : '';
  const sub = [];
  if (e.attack) sub.push('+' + e.attack + ' attack');
  if (e.surge) sub.push('Surge ' + e.surge);
  texts.push({ main: spin + names[Math.min(e.lines, 5)], sub: sub.join(', '), age: 0, tone: e.spin ? 'accent' : 'text' });
  if (e.perfect) {
    const cleared = texts.pop(); // keep its name under the headline
    texts.push({ main: 'All clear', sub: [cleared.main, cleared.sub].filter(Boolean).join(', '), age: 0, tone: 'warn' });
    pcCount++;
    if (mode === 'pc') noteRecord();
  }
  if (!store.visual.ldm) for (const y of e.rows || []) flashes.push({ y, age: 0 });
  if (store.visual.effects && !store.visual.ldm) fx.clear(e.rows || [], view, { width: game.rules.width, height: game.rules.height, combo: e.combo, spin: e.spin, b2b: e.b2b });
  if (!e.lines) return;
  const base = 330 * Math.pow(2, Math.min(e.combo, 12) / 12);
  tone(base, 0.18); tone(base * 1.5, 0.22, 'triangle', 0.7, 0.05);
  if (e.lines >= 4 || e.spin) tone(base * 2, 0.3, 'square', 0.5, 0.1);
  if (e.perfect) SOUNDS.finish();
}

/* ---------- records ---------- */
const fmtTime = (ms) => {
  const m = Math.floor(ms / 60000);
  return `${m}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}`;
};
function resultValue() {
  const kind = MODES[mode].record, s = game.stats;
  if (!kind) return null;
  if (kind === 'time') return game.won ? game.time : null;
  if (kind === 'score') return mode === 'blitz' && !game.won ? null : s.score;
  if (kind === 'survive') return game.time;
  if (kind === 'tsd') return s.tsd;
  if (kind === 'pc') return pcCount;
  return s.lines;
}
const fmtRecord = (v) => ['time', 'survive'].includes(MODES[mode].record) ? fmtTime(v) : String(Math.floor(v));
function noteRecord() {
  const v = resultValue();
  if (v === null) return;
  const key = recordKey(), best = store.records[key];
  const lower = MODES[mode].record === 'time';
  if (best === undefined || (lower ? v < best : v > best)) { store.records[key] = v; save(); showRecord(); }
}
function showRecord() {
  const best = store.records[recordKey()];
  $('record').textContent = best === undefined ? '' : 'Best: ' + fmtRecord(best);
}

/* ---------- rendering ---------- */
const canvas = $('game'), ctx = canvas.getContext('2d');
const skin = new Image();
const TILE = { Z: 0, L: 1, O: 2, S: 3, I: 4, J: 5, T: 6, white: 7, light: 8, G: 9, warn: 11 };
skin.onload = () => applyTheme();
skin.src = window.__TETRO_SKIN__ || '../assets/skin.png';
let view = { s: 30, bx: 0, by: 0 };

function tile(c, x, y, s, alpha = 1, target = ctx, capped = true) {
  target.globalAlpha = alpha;
  Theme.drawTile(target, sheet || skin, TILE[c], x, y, s, capped);
  target.globalAlpha = 1;
}
function miniPiece(type, cx, cy, s, dim, alpha = 1) {
  const cells = ROT[type][0];
  const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
  const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
  for (const [x, y] of cells)
    tile(dim ? 'G' : type, cx - (w * s) / 2 + (x - Math.min(...xs)) * s, cy - (h * s) / 2 + (Math.max(...ys) - y) * s, s, alpha, ctx, !covered(cells, x, y));
}
const tones = {};
/* The screen takes the color of the menu group the mode belongs to. */
function paintMode() {
  const group = GROUPS.find(([, keys]) => keys.includes(mode));
  const piece = group ? CATEGORY[group[0]].piece : 'I';
  C.mode = tones[piece] || C.accent;
  document.documentElement.style.setProperty('--mode', C.mode);
}
const covered = (cells, x, y) => cells.some(([cx, cy]) => cx === x && cy === y + 1);
function applyTheme() {
  C = Theme.apply(store.theme);
  sheet = skin.complete && skin.naturalWidth ? Theme.sheet(skin, C.blocks, TILE) : null;
  if (sheet) { buildPalette(); paintArt(); }
  const vivid = { I: '#0a84ff', T: '#b517ff', L: '#ff5e00', S: '#00b86b', O: '#f29d00' };
  for (const [piece, color] of Object.entries(vivid)) {
    tones[piece] = C.blocks ? Theme.mix(C.blocks[piece], '#000000', 0.2) : color;
    document.documentElement.style.setProperty('--tone-' + piece, tones[piece]);
  }
  paintMode();
  const native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app;
  if (native) native.postMessage({ cmd: 'theme', theme: store.theme, window: C.window, light: C.light });
}
function panel(x, y, w, h, radius) { ctx.beginPath(); ctx.roundRect(x, y, w, h, C.sharp ? 0 : radius); ctx.fill(); }
function box(title, x, y, width, height) {
  ctx.fillStyle = C.surface; panel(x, y + 22, width, height, [0, 0, 10, 10]);
  ctx.fillStyle = C.mode; panel(x, y, width, 22, [10, 10, 0, 0]);
  text(title, x + 10, y + 16, 13, '#ffffff', 'left', 800, true);
}
function text(str, x, y, size, color = C.text, align = 'left', weight = 600, round = false) {
  ctx.font = `${weight} ${size}px ${round ? C.display : C.font}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y);
}

function draw(dt) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!skin.complete) return;
  const { width: cols, height: rows } = game.rules;
  const wall = practice.walls(); // decorative side stacks around a narrow well
  const s = Math.max(6, Math.floor(Math.min((H - 20) / (rows + 2.6), (W - 32) / (cols + 2 * wall + 13)) * store.visual.zoom));
  const bw = cols * s, bh = rows * s;
  let bx = Math.round((W - bw) / 2), by = Math.round((H - bh + 1.8 * s) / 2);
  view = { s, bx, by };
  if (shake > 0) { by += shake * 0.6; shake = Math.max(0, shake - dt * 0.04); }
  if (impact) {
    impact.age += dt;
    const t = impact.age / DIP;
    if (t >= 1) impact = null;
    else by += impact.depth * Math.sin(t * Math.PI * 1.5) * (1 - t); // down, then a small rebound
  }
  // how close the stack is to the top: 0 is safe, 1 is about to end
  const risk = store.visual.ldm || editing || game.over || practice.active() ? 0 : Math.max(0, Math.min(1, (game.stackHeight() - (rows - 7)) / 4));
  danger += (risk - danger) * Math.min(1, dt / 220);
  if (danger < 0.01 || store.visual.ldm) danger = 0;
  if (store.visual.ldm) { shake = 0; impact = null; trails = []; blinks = []; flashes = []; }
  const pulse = reducedMotion.matches ? 0.7 : 0.5 + 0.5 * Math.sin(performance.now() / (240 - 110 * danger));
  if (danger) {
    ctx.fillStyle = `rgba(0,0,0,${0.55 * danger})`; ctx.fillRect(0, 0, W, H);
    const edge = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, Math.max(W, H) * 0.65);
    edge.addColorStop(0, 'rgba(255,20,50,0)'); edge.addColorStop(1, `rgba(255,20,50,${danger * (0.18 + 0.3 * pulse)})`);
    ctx.fillStyle = edge; ctx.fillRect(0, 0, W, H);
  }
  const cellY = (y) => by + (rows - 1 - y) * s;
  const left = bx - wall * s, right = bx + bw + wall * s;
  const side = Math.min(5 * s, 164), lx = left - 16 - side, rx = right + 16;

  // raised frame around the playfield
  ctx.save();
  ctx.shadowColor = C.mode; ctx.shadowBlur = store.visual.ldm ? 0 : 38;
  ctx.fillStyle = C.mode; panel(bx - 6, by, bw + 12, bh + 6, [0, 0, 12, 12]);
  if (danger) {
    ctx.globalAlpha = danger * (0.45 + 0.55 * pulse);
    ctx.shadowColor = ctx.fillStyle = '#ff1432'; ctx.shadowBlur = 30 + 40 * pulse;
    panel(bx - 6, by, bw + 12, bh + 6, [0, 0, 12, 12]);
  }
  ctx.restore();
  ctx.fillStyle = C.well; panel(bx - 2, by, bw + 4, bh + 2, [0, 0, 8, 8]);
  if (store.visual.grid) {
    ctx.strokeStyle = C.onWell + '12'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 1; x < cols; x++) { ctx.moveTo(bx + x * s + 0.5, by); ctx.lineTo(bx + x * s + 0.5, by + bh); }
    for (let y = 1; y < rows; y++) { ctx.moveTo(bx, by + y * s + 0.5); ctx.lineTo(bx + bw, by + y * s + 0.5); }
    ctx.stroke();
  }
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < wall; x++) for (const px of [left + x * s, bx + bw + x * s]) tile('G', px, cellY(y), s, 0.45, ctx, y === rows - 1);

  trails = trails.filter((t) => (t.age += dt) < TRAIL_MS);
  for (const t of trails) {
    const left = 1 - t.age / TRAIL_MS, foot = cellY(t.y), head = foot - t.drop * s * left; // the tail catches up
    const shade = ctx.createLinearGradient(0, head, 0, foot);
    shade.addColorStop(0, t.color + '00'); shade.addColorStop(1, t.color);
    ctx.fillStyle = shade; ctx.globalAlpha = 0.85 * left;
    ctx.fillRect(bx + t.x * s + 1, head, s - 2, foot - head);
    ctx.globalAlpha = 1;
  }

  const hidden = store.visual.invisible && !editing && !game.over;
  const top = rows + 3;
  for (let y = 0; y < top; y++)
    for (let x = 0; x < cols; x++) {
      const c = game.board[y][x];
      if (c && !hidden) tile(c, bx + x * s, cellY(y), s, 1, ctx, !game.joined(x, y));
    }

  if (practice.active())
    practice.draw(ctx, (x, y) => [bx + x * s, cellY(y), s], tile);

  const p = game.piece;
  if (p && !editing) {
    const d = game.dropDistance();
    if (store.visual.ghost > 0)
      for (const [x, y] of game.cellsOf()) tile(store.visual.ghostWhite ? 'white' : p.type, bx + x * s, cellY(y - d), s, store.visual.ghost, ctx, !covered(game.cellsOf(), x, y));
    const fade = game.rules.lockDelay ? 1 - 0.45 * Math.min(1, p.lockTime / game.rules.lockDelay) : 1;
    for (const [x, y] of game.cellsOf()) tile(p.type, bx + x * s, cellY(y), s, fade, ctx, !covered(game.cellsOf(), x, y));
  }
  // danger: show where the next piece will appear
  if (game.stackHeight() > rows - 4 && game.queue.length && !editing && !practice.active()) {
    const next = game.spawnPosition(game.queue[0]);
    for (const [x, y] of game.cellsOf(next)) tile('warn', bx + x * s, cellY(y - 1), s);
  }

  blinks = blinks.filter((b) => (b.age += dt) < FLASH_MS);
  for (const b of blinks) {
    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.95 * (1 - b.age / FLASH_MS);
    ctx.fillRect(bx + b.x * s, cellY(b.y), s, s);
    ctx.globalAlpha = 1;
  }

  flashes = flashes.filter((f) => (f.age += dt) < 180);
  for (const f of flashes) {
    ctx.fillStyle = C.onWell; ctx.globalAlpha = 0.5 * (1 - f.age / 180);
    ctx.fillRect(bx, cellY(f.y), bw, s);
    ctx.globalAlpha = 1;
  }

  // incoming garbage meter
  let mh = 0;
  for (const g of game.pending) {
    const h = Math.min(g.lines, rows - mh) * s;
    if (h <= 0) break;
    ctx.fillStyle = g.at <= game.time ? C.bad : C.warn;
    ctx.fillRect(bx - 11, by + bh - mh * s - h + 1, 6, h - 2);
    mh += Math.min(g.lines, rows - mh);
  }

  // hold
  const ms = Math.max(5, Math.floor(side / 5.5));
  const holdBottom = by + 22 + ms * 3.4;
  if (game.rules.hold) {
    box('HOLD', lx, by, side, ms * 3.4);
    if (game.holdType) miniPiece(game.holdType, lx + side / 2, by + 22 + ms * 1.7, ms, game.holdUsed);
  }
  // next
  const count = Math.min(game.rules.nextCount, 12);
  // long preview lists are squeezed to fit the board height
  const ns = count ? Math.min(ms, Math.floor((bh - 24) / (2.9 * count + 0.5))) : ms;
  if (count) {
    box('NEXT', rx, by, side, ns * 2.9 * count + ns * 0.5);
    for (let i = 0; i < Math.min(count, game.queue.length); i++) miniPiece(game.queue[i], rx + side / 2, by + 22 + ns * (1.7 + 2.9 * i), ns, false, i ? 0.82 : 1);
  }

  // left column, top to bottom: clear name, combo, back-to-back, then the stats
  const statsTop = store.visual.showStats ? drawStats(lx, side, by + bh, holdBottom + 150) : by + bh;
  fx.update(game.stats, dt);
  fx.draw(ctx, { right: lx + side, top: holdBottom + 6, bottom: statsTop - 6, width: side, font: C.display, text: C.text, light: C.light, shake: store.visual.shake, plain: store.visual.ldm });
  texts = texts.filter((t) => (t.age += dt) < 1600).slice(-1);
  for (const t of texts) {
    const k = Math.max(0.65, Math.min(1.25, (statsTop - holdBottom - 12) / 185, side / 140));
    ctx.globalAlpha = Math.min(1, (1600 - t.age) / 500);
    fit(t.main, lx + side, holdBottom + 6 + 22 * k, 22 * k, side + 6, t.tone === 'accent' ? (C.light ? C.accent : '#e59bff') : C[t.tone || 'text']);
    text(t.sub, lx + side, holdBottom + 6 + 39 * k, 12, C.dim, 'right', 600);
    ctx.globalAlpha = 1;
  }
  fx.drawSparks(ctx);
  drawGoal(rx, by + bh);

  if (store.visual.showKeys) {
    ['left', 'right', 'soft', 'hard', 'ccw', 'cw', 'r180', 'hold'].forEach((a, i) => {
      const x = rx + (i % 4) * 36, y = by + bh - 130 + Math.floor(i / 4) * 28;
      ctx.fillStyle = game.held.has(a) ? C.accent : C.surface;
      panel(x, y, 32, 24, 5);
      text(['←', '→', '↓', '⤓', '↺', '↻', '180', 'H'][i], x + 16, y + 16, 11, game.held.has(a) ? C.onAccent : C.text, 'center');
    });
  }

  const cx = bx + bw / 2, cy = by + bh / 2;
  const card = (height) => {
    const w = Math.max(bw - 16, 220);
    ctx.fillStyle = C.surface + 'f2'; panel(cx - w / 2, cy - height / 2, w, height, 14);
  };
  if (countdown > 0) text(countdown > 600 ? 'Ready' : 'Go', cx, cy, s * 1.8, C.warn, 'center', 800, true);
  else if (game.over && !(practice.active() && !game.won)) {
    card(132);
    const v = resultValue();
    text(game.won ? 'Finished' : 'Game over', cx, cy - 30, 17, C.text, 'center', 700);
    if (v !== null) text(fmtRecord(v), cx, cy + 10, 30, game.won ? C.good : C.warn, 'center', 800, true);
    text('Press ' + keyName(store.keys.retry[0]) + ' to restart', cx, cy + 46, 12, C.dim, 'center', 500);
  } else if (paused) {
    card(72);
    text('Paused', cx, cy + 6, 18, C.text, 'center', 700);
  }
}

/* Heavy right-aligned text, shrunk if it would overrun its column. */
function fit(str, right, y, size, width, color) {
  ctx.font = `italic 900 ${size}px ${C.display}`;
  const w = ctx.measureText(str).width;
  if (w > width) ctx.font = `italic 900 ${size * width / w}px ${C.display}`;
  ctx.fillStyle = color; ctx.textAlign = 'right';
  ctx.fillText(str, right, y);
  return Math.min(w, width);
}

/* The figures that matter are large blocks against the board; the rest is small print.
   Returns the top of the panel so the effects above can fit around it. */
function drawStats(x, width, bottom, minTop) {
  const st = game.stats, sec = game.time / 1000, right = x + width;
  const per = (n, d) => (d > 0 ? (n / d).toFixed(2) : '0.00');
  const record = MODES[mode].record;
  const time = ['TIME', fmtTime(game.time), '', C.accent2];
  const score = ['SCORE', st.score.toLocaleString('en-US'), '', C.accent2];
  // the hero is whatever this mode is judged on
  const hero = record === 'score' ? score : time;
  const lead = [
    ['PIECES', String(st.pieces), per(st.pieces, sec) + '/s', '#00d8ff'],
    ['ATTACK', String(st.attack), per(st.attack * 60, sec) + '/m', '#ff4d9a'],
    ['LINES', String(st.lines), '', '#7dff3c'],
    ...(record === 'score' ? [time] : []),
  ];
  const minor = [['VS', per((st.attack + st.garbageCleared) * 100, sec)], ['KPP', per(st.keys, st.pieces)],
    ['FAULTS', String(st.finesse)], record === 'score' ? ['LEVEL', String(game.level())] : ['SCORE', String(st.score)]];
  const need = 36 + 58 + lead.length * 42;
  const u = Math.max(0.62, Math.min(1.2, (bottom - minTop) / need, width / 150));
  ctx.textBaseline = 'alphabetic';

  // small print, two by two
  minor.forEach(([k, v], i) => {
    const cx = x + (i % 2) * (width / 2 + 3), y = bottom - (i < 2 ? 16 * u : 0) - 2;
    text(k, cx, y, 9 * u, C.dim, 'left', 700);
    const room = width / 2 - 3 - ctx.measureText(k).width - 3; // measured in the label's font
    ctx.font = `700 ${11 * u}px ${C.display}`;
    text(v, cx + width / 2 - 3, y, Math.min(11 * u, (11 * u * room) / ctx.measureText(v).width), C.text, 'right', 700, true);
  });

  let y = bottom - 38 * u;
  // hero: a colored plate with the biggest number on screen beside the board
  const size = (record === 'time' ? 36 : 32) * u;
  ctx.fillStyle = C.mode; ctx.globalAlpha = 0.32; ctx.fillRect(x - 6, y - size - 17 * u, width + 10, size + 24 * u); ctx.globalAlpha = 1;
  ctx.fillStyle = C.mode; ctx.fillRect(right + 1, y - size - 17 * u, 4, size + 24 * u);
  fit(hero[1], right - 4, y, size, width - 4, C.light ? C.text : '#ffffff');
  text(hero[0], right - 4, y - size - 4 * u, 11 * u, hero[3], 'right', 900, true);
  y -= size + 28 * u;

  for (const [name, value, rate, color] of [...lead].reverse()) {
    let edge = right;
    if (rate) { text(rate, right, y, 12 * u, C.dim, 'right', 700, true); edge -= ctx.measureText(rate).width + 6; }
    fit(value, edge, y, 27 * u, width - (right - edge), C.text);
    text(name, right, y - 26 * u, 10 * u, C.light ? C.text : color, 'right', 900, true);
    ctx.fillStyle = color; ctx.fillRect(right + 1, y - 34 * u, 4, 36 * u);
    y -= 42 * u;
  }
  return y - 2;
}

function drawGoal(x, bottom) {
  const r = game.rules, st = game.stats;
  let label = '', value = '';
  if (r.goal === 'lines') { label = 'Lines left'; value = Math.max(0, r.goalValue - st.lines); }
  if (r.goal === 'marathon') { label = `Level ${game.level()}, lines left`; value = Math.max(0, r.goalValue - st.lines); }
  if (r.goal === 'cheese') { label = r.goalValue ? 'Cheese left' : 'Cheese cleared'; value = r.goalValue ? r.goalValue - game.garbageCreated + game.garbageRows() : st.garbageCleared; }
  if (r.goal === 'time') { label = 'Time left'; value = fmtTime(Math.max(0, r.goalValue * 1000 - game.time)); }
  if (r.goal === 'tsd') { label = 'T-spin doubles'; value = `${st.tsd} / ${r.goalValue}`; }
  if (r.goal === 'pc') { label = 'Perfect clears'; value = pcCount; }
  if (r.goal === 'map') { label = 'Garbage rows'; value = game.garbageRows(); }
  if (mode === 'zen' && r.backfire > 0) { label = 'Sent / received'; value = `${st.sent} / ${st.received}`; }
  if (label === '') return;
  const big = r.goal === 'lines' || r.goal === 'cheese' ? 48 : 32;
  text(label, x + 2, bottom - big - 8, 12, C.accent2, 'left', 700);
  text(String(value), x, bottom - 4, big, C.light ? C.accent : C.warn, 'left', 800, true);
}

/* ---------- loop ---------- */
const frozen = () => launching || inMenu() || paused || editing || !$('modal').classList.contains('hidden') || practice.pickerOpen();
function sync() {
  const now = performance.now();
  const dt = Math.min(100, now - last);
  last = now;
  if (frozen()) return dt;
  if (countdown > 0) {
    countdown -= dt;
    if (game.dir) game.dasTime += dt; // DAS charges during the countdown
  } else game.update(dt);
  handleEvents();
  if (game.over && !recorded) { recorded = true; noteRecord(); }
  return dt;
}
let prevFrame = performance.now();
function frame(now) {
  document.documentElement.toggleAttribute('data-ldm', !!store.visual.ldm);
  sync();
  draw(Math.min(50, now - prevFrame));
  prevFrame = now;
  requestAnimationFrame(frame);
}

/* ---------- input ---------- */
const actionFor = (code) => Object.keys(store.keys).find((a) => store.keys[a].includes(code));
const PLAY = ['left', 'right', 'soft', 'hard', 'cw', 'ccw', 'r180', 'hold'];

window.addEventListener('keydown', (e) => {
  if (!audio) audio = new AudioContext();
  if (audio.state === 'suspended') audio.resume();
  if (capture) { e.preventDefault(); finishCapture(e.code); return; }
  if (launching) { e.preventDefault(); return; }
  if (e.metaKey) return;
  if (/^(TEXTAREA|INPUT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') {
    if (e.code === 'Escape') e.target.blur();
    return;
  }
  const open = !$('modal').classList.contains('hidden');
  const action = actionFor(e.code);
  if (open) { if (e.code === 'Escape' || action === 'pause') { e.preventDefault(); closeSettings(); } return; }
  if (practice.pickerOpen()) { if (e.code === 'Escape') { e.preventDefault(); practice.closePicker(); } return; }
  if (inMenu()) {
    if (action === 'manual') openManual();
    else menuKey(e);
    return; // Tab, Return and Space work the menu buttons natively
  }
  if (!action) return;
  e.preventDefault();
  if (e.repeat) return;
  sync();
  const canUndo = MODES[mode].practice;
  if (action === 'retry') restart();
  else if (action === 'menu') showMenu();
  else if (action === 'manual') openManual();
  else if (action === 'next' && practice.active()) practice.next();
  else if (action === 'hint' && practice.active()) practice.hint();
  else if (action === 'pause') { if (editing) setEditing(false); else openSettings(); }
  else if (action === 'editor') { if (!practice.active()) setEditing(!editing); }
  else if (editing) return;
  else if (action === 'undo' && practice.active()) practice.undo();
  else if (action === 'redo' && practice.active()) practice.redo();
  else if (action === 'undo' && canUndo) game.undo();
  else if (action === 'redo' && canUndo) game.redo();
  else if (action === 'garbage' && mode === 'zen') game.queueGarbage(store.visual.manualGarbage, 0);
  else if (action === 'wipe' && mode === 'zen') { for (const row of game.board) row.fill(null); game.pending = []; }
  else if (PLAY.includes(action)) {
    if (paused) { paused = false; return; }
    if (countdown > 0) {
      game.held.add(action);
      if (action === 'left' || action === 'right') { game.dir = action === 'left' ? -1 : 1; game.dasTime = 0; }
    } else game.press(action);
    handleEvents();
    if (practice.active()) practice.render();
  }
});
window.addEventListener('keyup', (e) => {
  const action = actionFor(e.code);
  if (action && game) { sync(); game.release(action); }
});
window.addEventListener('blur', () => {
  if (!game) return;
  game.releaseAll();
  if (!MODES[mode].practice && !game.over) paused = true;
});

/* ---------- board editor ---------- */
let paint = 'G';
function buildPalette() {
  const box = $('palette');
  box.innerHTML = '';
  for (const c of ['G', 'I', 'O', 'T', 'S', 'Z', 'J', 'L']) {
    const el = document.createElement('canvas');
    el.width = el.height = 30;
    tile(c, 0, 0, 30, 1, el.getContext('2d'));
    el.className = c === paint ? 'on' : '';
    el.onclick = () => { paint = c; buildPalette(); };
    box.appendChild(el);
  }
}
function setEditing(on) {
  if (on && !MODES[mode].practice) { texts.push({ main: 'No editor here', sub: 'Zen, PC and map modes', age: 0 }); return; }
  editing = on;
  game.releaseAll();
  $('editor').classList.toggle('hidden', !on);
  $('editorMsg').textContent = '';
  if (on) $('code').value = boardCode();
  else { unstick(); game.pieceStart = game.snapshot(); last = performance.now(); }
}
let painting = null;
function paintAt(e) {
  if (!editing || painting === null) return;
  const box = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - box.left - view.bx) / view.s);
  const y = game.rules.height - 1 - Math.floor((e.clientY - box.top - view.by) / view.s);
  if (x < 0 || x >= game.rules.width || y < 0 || y >= game.rules.height + 3) return;
  game.board[y][x] = painting || null;
  game.link();
}
canvas.addEventListener('mousedown', (e) => { painting = e.button === 2 ? false : paint; paintAt(e); });
canvas.addEventListener('mousemove', paintAt);
window.addEventListener('mouseup', () => { painting = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
$('exportBtn').onclick = () => { $('code').value = boardCode(); $('code').select(); $('editorMsg').textContent = 'Selected. Press ⌘C to copy.'; };
$('importBtn').onclick = () => { $('editorMsg').textContent = applyCode($('code').value) ? 'Loaded.' : `Each row needs ${game.rules.width} of . G I O T S Z J L`; };
$('clearBtn').onclick = () => { for (const row of game.board) row.fill(null); };
$('saveMap').onclick = () => { store.map = boardCode() || null; save(); $('editorMsg').textContent = 'Saved. Play it in Downstack map mode (use G cells for garbage).'; };
$('doneEdit').onclick = () => setEditing(false);

/* ---------- settings ---------- */
const range = (key, label, min, max, step, hint, fmt) => ({ type: 'range', key, label, min, max, step, hint, fmt });
const check = (key, label, hint) => ({ type: 'check', key, label, hint });
const select = (key, label, options, hint) => ({ type: 'select', key, label, options, hint });
const ms = (v) => v + ' ms';
const TABS = {
  Gameplay: { scope: 'zen', items: [
    range('gravity', 'Gravity', 0, 20, 0.01, 'Cells per frame at 60 fps. 0 = none, 20 = 20G', (v) => v + ' G'),
    range('gravityIncrease', 'Gravity increase', 0, 0.1, 0.001, 'Added every second', (v) => v + ' G/s'),
    range('gravityMargin', 'Increase starts after', 0, 600, 5, '', (v) => v + ' s'),
    range('lockDelay', 'Lock delay', 0, 5000, 50, '0 = pieces never lock by themselves', ms),
    range('lockResets', 'Lock reset limit', 0, 100, 1, 'Moves/rotations that restart the lock delay'),
    check('infiniteLock', 'Infinite movement', 'Ignore the reset limit'),
    range('are', 'Entry delay (ARE)', 0, 1000, 10, 'IRS/IHS "tap" buffers during this', ms),
    range('lineAre', 'Line clear delay', 0, 1000, 10, '', ms),
    select('rotation', 'Rotation system', [['srs+', 'SRS+'], ['srs', 'SRS'], ['none', 'No kicks']]),
    check('allow180', 'Allow 180° rotation'),
    select('spins', 'Spin detection', [['allmini+', 'All-Mini+'], ['allmini', 'All-Mini'], ['tspin', 'T-spins only'], ['allspin', 'All-Spin (full)'], ['none', 'Off']]),
    select('randomizer', 'Randomizer', [['7bag', '7-bag'], ['14bag', '14-bag'], ['classic', 'Classic (1 reroll)'], ['random', 'Pure random']]),
    { type: 'text', key: 'customQueue', label: 'Starting queue', hint: 'e.g. TSZLJIO, dealt before the randomizer' },
    range('nextCount', 'Next pieces shown', 0, 6, 1),
    check('hold', 'Hold'),
    check('infiniteHold', 'Infinite hold'),
    range('width', 'Board width', 4, 20, 1),
    range('height', 'Board height', 8, 30, 1),
  ] },
  Garbage: { scope: 'zen', items: [
    range('backfire', 'Backfire', 0, 5, 0.25, 'Share of your sent lines that returns to you. 0 = off', (v) => v + '×'),
    range('cheeseHeight', 'Cheese layer height', 0, 18, 1, 'Keeps this many garbage rows. 0 = off'),
    range('timerInterval', 'Garbage timer', 0, 30, 0.5, 'Send garbage every N seconds. 0 = off', (v) => v + ' s'),
    range('timerLines', 'Lines per timer tick', 1, 10, 1),
    check('timerDirect', 'Timer adds rows instantly', 'Otherwise it waits in the incoming queue'),
    range('messyChange', 'Messiness between attacks', 0, 100, 5, 'Chance the hole moves for each new attack', (v) => v + '%'),
    range('messyWithin', 'Messiness within an attack', 0, 100, 5, 'Chance the hole moves on each extra row', (v) => v + '%'),
    range('garbageHoles', 'Holes per row', 1, 4, 1),
    range('garbageDelay', 'Garbage delay', 0, 5000, 100, 'Time before queued garbage can enter', ms),
    range('garbageCap', 'Garbage cap', 0, 20, 1, 'Most rows entering at once. 0 = no cap'),
    check('garbageBlocking', 'Combo blocking', 'Line clears hold back incoming garbage'),
    check('countering', 'Garbage countering', 'Your attack cancels incoming lines first'),
    check('openerPhase', 'Opener phase', 'Double cancelling for the first 14 pieces'),
    select('attackTable', 'Attack table', [['tetrio', 'Multiplier (TETR.IO style)'], ['jstris', 'Jstris']]),
    select('b2bMode', 'Back-to-back', [['charging', 'Charging + surge'], ['chaining', 'Chaining']]),
    range('allClearGarbage', 'All-clear attack', 0, 20, 1),
  ] },
  Handling: { scope: 'handling', items: [
    range('das', 'DAS', 0, 333, 1, 'Delay before auto-repeat', (v) => `${v} ms (${(v / 16.67).toFixed(1)}f)`),
    range('arr', 'ARR', 0, 83, 1, '0 = instant', (v) => `${v} ms (${(v / 16.67).toFixed(1)}f)`),
    range('dcd', 'DCD (DAS cut)', 0, 333, 1, 'Pause auto-shift after spawn or rotate', ms),
    range('sdf', 'SDF (soft drop factor)', 2, 41, 1, 'Multiplies gravity', (v) => (v > 40 ? '∞' : v + '×')),
    check('cancelDas', 'Cancel DAS on direction change'),
    check('preferSoftDrop', 'Soft drop before movement', 'Applies soft drop first within each tick'),
    check('safeLock', 'Prevent accidental hard drop', 'Ignore hard drop for 100 ms after a piece locks by itself'),
    select('irs', 'Initial rotation (IRS)', [['off', 'Off'], ['hold', 'Hold key'], ['tap', 'Tap during delay']]),
    select('ihs', 'Initial hold (IHS)', [['off', 'Off'], ['hold', 'Hold key'], ['tap', 'Tap during delay']]),
    check('finesseRetry', 'Finesse practice', 'A piece with extra key presses must be placed again'),
  ] },
  Controls: { scope: 'keys', items: [] },
  Appearance: { scope: 'theme', items: [] },
  'Visual & audio': { scope: 'visual', items: [
    range('volume', 'Sound volume', 0, 1, 0.05, '', (v) => Math.round(v * 100) + '%'),
    range('zoom', 'Board zoom', 0.6, 1.2, 0.05, '', (v) => Math.round(v * 100) + '%'),
    range('ghost', 'Ghost piece opacity', 0, 1, 0.05, '', (v) => Math.round(v * 100) + '%'),
    check('ghostWhite', 'White ghost'),
    check('grid', 'Grid'),
    check('ldm', 'Low detail mode', 'Plain board and solid background, with no effects or board movement'),
    check('shake', 'Board shake'),
    check('effects', 'Clear particles'),
    check('drop', 'Hard drop trail and impact'),
    check('invisible', 'Invisible stack', 'Locked pieces are hidden'),
    check('countdown', 'Ready / go countdown'),
    check('showStats', 'Show stats'),
    check('showKeys', 'Show pressed keys'),
    range('manualGarbage', '"Add garbage" key sends', 1, 20, 1, '', (v) => v + ' lines'),
  ] },
};
let tab = 'Gameplay';
const keyName = (code) => !code ? '—' : code.replace(/^Key|^Digit/, '').replace('Arrow', '').replace(/(Left|Right)$/, (m, side, i) => (i ? ' ' + side : m));

function renderSettings() {
  $('tabs').innerHTML = '';
  for (const name of Object.keys(TABS)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.className = name === tab ? 'on' : '';
    b.onclick = () => { tab = name; capture = null; renderSettings(); };
    $('tabs').appendChild(b);
  }
  const box = $('settings');
  box.innerHTML = '';
  const { scope, items } = TABS[tab];
  if (scope === 'zen' && mode !== 'zen') box.insertAdjacentHTML('beforeend', '<p class="note">These rules apply to Zen mode. Other modes use fixed rules so records stay comparable.</p>');
  if (scope === 'keys') return renderKeys(box);
  if (scope === 'theme') return renderAppearance(box);
  const target = store[scope];
  for (const it of items) {
    const row = document.createElement('div');
    row.className = 'set';
    row.innerHTML = `<label>${it.label}<small>${it.hint || ''}</small></label>`;
    let input;
    const out = document.createElement('span');
    const show = () => { if (it.type === 'range') out.textContent = it.fmt ? it.fmt(target[it.key]) : target[it.key]; };
    if (it.type === 'select') {
      input = document.createElement('select');
      for (const [v, n] of it.options) input.add(new Option(n, v));
      input.value = target[it.key];
      input.onchange = () => { target[it.key] = input.value; save(); input.blur(); };
    } else {
      input = document.createElement('input');
      input.type = it.type === 'check' ? 'checkbox' : it.type;
      if (it.type === 'range') Object.assign(input, { min: it.min, max: it.max, step: it.step });
      if (it.type === 'check') input.checked = target[it.key];
      else input.value = target[it.key];
      input.oninput = () => {
        target[it.key] = it.type === 'check' ? input.checked : it.type === 'range' ? Number(input.value) : input.value;
        show(); save();
      };
    }
    show();
    row.append(input, out);
    box.appendChild(row);
  }
}
function renderKeys(box) {
  box.insertAdjacentHTML('beforeend', '<p class="note">Click a slot, then press a key. Right-click a slot to clear it. A key can only do one thing.</p>');
  for (const [action, name] of Object.entries(ACTION_NAMES)) {
    const row = document.createElement('div');
    row.className = 'bind';
    row.innerHTML = `<span>${name}</span>`;
    for (let slot = 0; slot < 2; slot++) {
      const b = document.createElement('button');
      const waiting = capture && capture.action === action && capture.slot === slot;
      b.textContent = waiting ? 'press a key…' : keyName(store.keys[action][slot]);
      b.className = waiting ? 'wait' : '';
      b.onclick = () => { capture = { action, slot }; b.blur(); renderSettings(); };
      b.oncontextmenu = (e) => { e.preventDefault(); store.keys[action].splice(slot, 1); save(); renderSettings(); };
      row.appendChild(b);
    }
    box.appendChild(row);
  }
}
function finishCapture(code) {
  const { action, slot } = capture;
  capture = null;
  // Escape cancels, except when binding the pause key itself
  if (code !== 'Escape' || action === 'pause') {
    for (const list of Object.values(store.keys)) { const i = list.indexOf(code); if (i >= 0) list.splice(i, 1); }
    const list = store.keys[action];
    if (slot < list.length) list[slot] = code; else list.push(code);
    save();
  }
  renderSettings();
}
let structure = '';
const structureOf = () => JSON.stringify([store.zen.width, store.zen.height, store.zen.randomizer, store.zen.customQueue]);
function openSettings(byPointer) {
  $('modal').classList.toggle('animate', byPointer === true);
  game.releaseAll();
  structure = structureOf();
  renderSettings();
  $('modal').classList.remove('hidden');
  $('toMenu').classList.toggle('hidden', inMenu());
}
function closeSettings() {
  capture = null;
  if (draft) { draft = null; applyTheme(); }
  $('modal').classList.add('hidden');
  document.activeElement.blur();
  game.handling = { ...store.handling };
  if (mode === 'zen') {
    if (structureOf() !== structure) restart();
    else {
      Object.assign(game.rules, store.zen);
      if (game.rules.cheeseHeight > 0) { game.refillCheese(); unstick(); }
    }
  }
  last = performance.now();
}
$('settingsBtn').onclick = (e) => { e.target.blur(); openSettings(true); };
$('closeSettings').onclick = closeSettings;
$('resetTab').onclick = () => {
  const { scope, items } = TABS[tab];
  if (scope === 'keys') store.keys = structuredClone(DEFAULT_KEYS);
  else if (scope === 'theme') { Object.assign(store.theme, { palette: 'Arcade', font: 'Verdana', display: 'Verdana', sharp: true }); applyTheme(); }
  else {
    const defaults = scope === 'zen' ? DEFAULT_RULES : scope === 'handling' ? DEFAULT_HANDLING : DEFAULT_VISUAL;
    for (const it of items) store[scope][it.key] = defaults[it.key];
  }
  save(); renderSettings();
};

/* ---------- appearance ---------- */
let draft = null; // the palette being edited: {name, colors}
function setTheme(change) { Object.assign(store.theme, change); applyTheme(); save(); }
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function swatches(p) {
  const strip = el('span', { className: 'swatches' });
  for (const k of ['window', 'control', 'accent', 'accent2', 'text']) strip.append(el('i', { style: `background:${p[k]}` }));
  return strip;
}
function renderAppearance(box) {
  const theme = store.theme;
  box.append(el('h3', { textContent: 'Palette' }));
  const grid = el('div', { className: 'palettes' });
  for (const [name, p] of [...Object.entries(Theme.PALETTES), ...Object.entries(theme.saved)]) {
    const card = el('button', { onclick: () => { draft = null; setTheme({ palette: name }); renderSettings(); } }, swatches(p), el('span', { textContent: name }));
    card.setAttribute('aria-pressed', String(theme.palette === name));
    grid.append(card);
  }
  box.append(grid);

  const row = el('div', { className: 'row start' });
  const own = !!theme.saved[theme.palette];
  if (!draft) {
    row.append(el('button', { textContent: own ? 'Edit this palette' : 'Make my own from this one', onclick: () => {
      const c = Theme.colors(theme);
      let name = own ? theme.palette : 'My palette';
      for (let n = 2; !own && theme.saved[name]; n++) name = `My palette ${n}`;
      draft = { name, colors: { ...c, blocks: c.blocks && { ...c.blocks } }, editing: own ? theme.palette : null };
      renderSettings();
    } }));
    if (own) row.append(el('button', { textContent: 'Delete this palette', onclick: () => { delete theme.saved[theme.palette]; setTheme({ palette: 'Arcade' }); renderSettings(); } }));
    box.append(row);
  } else box.append(paletteEditor());

  const sharp = el('input', { type: 'checkbox', checked: theme.sharp !== false });
  sharp.onchange = () => { setTheme({ sharp: sharp.checked }); sharp.blur(); };
  box.append(el('h3', { textContent: 'Shape' }), el('label', {}, sharp, 'Sharp corners, no bevels'));

  box.append(el('h3', { textContent: 'Fonts' }));
  for (const [key, label] of [['font', 'Interface and text'], ['display', 'Titles and numbers']]) {
    const select = el('select');
    for (const name of Object.keys(Theme.FONTS)) select.add(new Option(name, name));
    const custom = !Theme.FONTS[theme[key]];
    select.add(new Option('Another installed font…', ''));
    select.value = custom ? '' : theme[key];
    const field = el('input', { type: 'text', placeholder: 'Font name, e.g. Optima', value: custom ? theme[key] : '' });
    field.classList.toggle('hidden', !custom);
    select.onchange = () => {
      field.classList.toggle('hidden', !!select.value);
      if (select.value) setTheme({ [key]: select.value }); else field.focus();
      select.blur();
    };
    field.onchange = () => { if (field.value.trim()) setTheme({ [key]: field.value.trim() }); };
    box.append(el('div', { className: 'set' }, el('label', { textContent: label }), select, field));
  }
}
function colorRow(label, value, set) {
  const picker = el('input', { type: 'color', value });
  const code = el('input', { type: 'text', value, maxLength: 7, spellcheck: false });
  picker.oninput = () => { code.value = picker.value; set(picker.value); };
  code.onchange = () => {
    if (/^#[0-9a-f]{6}$/i.test(code.value)) { picker.value = code.value; set(code.value); } else code.value = picker.value;
  };
  return el('div', { className: 'color' }, el('span', { textContent: label }), picker, code);
}
/* Changes preview immediately and are kept only when saved. */
function preview() {
  store.theme.saved.__draft = draft.colors;
  const chosen = store.theme.palette;
  store.theme.palette = '__draft';
  applyTheme();
  store.theme.palette = chosen;
  delete store.theme.saved.__draft;
}
function paletteEditor() {
  const c = draft.colors;
  const form = el('div', { className: 'editorbox' });
  const colors = el('div', { className: 'colors' });
  for (const [key, label] of Theme.FIELDS) colors.append(colorRow(label, c[key], (v) => { c[key] = v; preview(); }));
  form.append(colors);
  const blocks = el('input', { type: 'checkbox', checked: !!c.blocks });
  blocks.onchange = () => {
    c.blocks = blocks.checked ? { ...Theme.PALETTES['High contrast'].blocks } : null;
    preview(); renderSettings();
  };
  form.append(el('label', {}, blocks, 'My own block colors (otherwise your spritesheet is used)'));
  if (c.blocks) {
    const pieces = el('div', { className: 'colors' });
    for (const t of Theme.PIECES) pieces.append(colorRow(t + ' piece', c.blocks[t], (v) => { c.blocks[t] = v; preview(); }));
    form.append(pieces);
  }
  const name = el('input', { type: 'text', value: draft.name, maxLength: 30 });
  name.oninput = () => { draft.name = name.value; };
  form.append(el('div', { className: 'row start' }, name,
    el('button', { className: 'primary', textContent: 'Save palette', onclick: () => {
      let title = draft.name.trim() || 'My palette';
      if (Theme.PALETTES[title] || title.startsWith('__')) title += ' (mine)';
      if (draft.editing && draft.editing !== title) delete store.theme.saved[draft.editing];
      store.theme.saved[title] = draft.colors;
      draft = null; setTheme({ palette: title }); renderSettings();
    } }),
    el('button', { textContent: 'Cancel', onclick: () => { draft = null; applyTheme(); renderSettings(); } })));
  return form;
}

/* ---------- main menu ---------- */
const GROUPS = [
  ['Play', ['zen', 'marathon', 'blitz', 'master']],
  ['Practice', ['opener', 'fourwide', 'tspin', 'pc', 'map']],
  ['Race', ['sprint', 'cheese', 'survival', 'tsd', 'mph']],
];
const ABOUT = {
  zen: 'No pressure. Set gravity and garbage your way.', marathon: '150 lines with rising speed.', blitz: 'Highest score in two minutes.', master: '200 lines at instant gravity.',
  opener: 'Learn setups and their continuations.', fourwide: 'Keep the combo alive.', tspin: 'Solve T-spin double puzzles.', pc: 'Clear the whole board, again and again.', map: 'Dig through your own garbage maps.',
  sprint: 'Clear lines as fast as you can.', cheese: 'Dig through messy garbage.', survival: 'Outlast a garbage timer.', tsd: 'Make twenty T-spin doubles.', mph: 'No hold and no previews.',
};
/* The menu has two levels: the categories, then the modes inside one. */
const CATEGORY = {
  Play: { piece: 'I', about: 'Zen, marathon, blitz and master' },
  Practice: { piece: 'T', about: 'Openers, 4-wide, T-spins and more' },
  Race: { piece: 'L', about: 'Beat your own records' },
  Manual: { piece: 'S', about: 'Every opener, offline', run: () => openManual() },
  Settings: { piece: 'O', about: 'Handling, controls and appearance', run: () => openSettings(true) },
};
const art = []; // canvases that show a piece, repainted when the palette changes
function pieceArt(type, size) {
  const canvas = el('canvas', { className: 'art' });
  art.push({ canvas, type, size });
  return canvas;
}
function paintArt() {
  for (const { canvas: c, type, size } of art) {
    const cells = ROT[type][0];
    const x0 = Math.min(...cells.map((p) => p[0])), y1 = Math.max(...cells.map((p) => p[1]));
    c.width = size * (Math.max(...cells.map((p) => p[0])) - x0 + 1);
    c.height = size * (y1 - Math.min(...cells.map((p) => p[1])) + 1);
    for (const [x, y] of cells) tile(type, (x - x0) * size, (y1 - y) * size, size, 1, c.getContext('2d'), !covered(cells, x, y));
  }
}
/* One icon per category in a row; hovering or focusing one opens it to show what is inside. */
const ICONS = {
  Play: '<path d="M13 8 L40 24 L13 40 Z" fill="currentColor"/>',
  Practice: '<circle cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="8"/><path d="M24 2v10M24 36v10M2 24h10M36 24h10"/>',
  Race: '<path d="M11 44V5M11 7h28l-7 9 7 9H11"/>',
  Manual: '<path d="M24 12C19 7 11 7 5 9v29c6-2 14-2 19 3 5-5 13-5 19-3V9c-6-2-14-2-19 3v29"/>',
  Settings: '<path d="M4 12h22M38 12h6M4 24h6M22 24h22M4 36h18M34 36h10M27 7h10v10H27zM11 19h10v10H11zM23 31h10v10H23z"/>',
};
let openTile = null;
function setOpen(tile) {
  if (tile === openTile) return;
  if (openTile) openTile.classList.remove('open');
  openTile = tile;
  if (tile) tile.classList.add('open');
}
for (const [name, c] of Object.entries(CATEGORY)) {
  const icon = el('span', { className: 'icon' });
  icon.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true">${ICONS[name]}</svg>`;
  const head = el('button', { className: 'head' }, icon, el('b', { textContent: name }));
  head.dataset.cat = name;
  const more = el('div', { className: 'more' }, el('p', { textContent: c.about }));
  const keys = (GROUPS.find(([title]) => title === name) || [])[1];
  if (keys) more.append(el('div', { className: 'modelist' }, ...keys.map((key) => {
    const b = el('button', { textContent: MODES[key].name, title: ABOUT[key], onclick: () => openMode(key, b.closest('.tile')) });
    b.dataset.mode = key;
    return b;
  })));
  const tile = el('div', { className: 'tile' }, head, more);
  tile.style.setProperty('--tone', `var(--tone-${c.piece})`);
  tile.addEventListener('pointerenter', () => setOpen(tile));
  tile.addEventListener('focusin', () => setOpen(tile));
  if (c.run) tile.addEventListener('click', () => c.run());
  else head.addEventListener('click', (e) => {
    setOpen(tile);
    if (!e.detail) tile.querySelector('[data-mode]').focus(); // opened from the keyboard
  });
  $('cats').append(tile);
}
$('cats').addEventListener('pointerleave', () => { if (!$('cats').contains(document.activeElement)) setOpen(null); });
// slow pieces drifting behind the menu
[...'TILJSZO', ...'TLI'].forEach((type, i) => {
  const c = pieceArt(type, 22 + (i % 3) * 14);
  c.style.cssText = `left:${(i * 37 + 8) % 96}%; animation-duration:${38 + (i % 4) * 11}s; animation-delay:${-i * 9}s`;
  $('drift').append(c);
});
/* Left and right move along the icons; up and down go through the open one. */
function menuKey(e) {
  const tiles = [...$('cats').children], focused = document.activeElement;
  const at = tiles.findIndex((t) => t.contains(focused));
  const side = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
  const step = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
  const go = (b) => { b.focus({ preventScroll: true }); SOUNDS.move(); };
  if (side || step) {
    e.preventDefault();
    if (at < 0) {
      if (step < 0 || focused !== $('continue')) go(tiles[0].querySelector('button'));
    } else if (side) go(tiles[(at + side + tiles.length) % tiles.length].querySelector('button'));
    else {
      const items = [...tiles[at].querySelectorAll('button')], next = items.indexOf(focused) + step;
      if (next >= 0 && next < items.length) go(items[next]);
      else if (step > 0 && !$('continue').classList.contains('hidden')) { setOpen(null); go($('continue')); }
    }
  } else if (e.code === 'Escape' || e.code === 'Backspace') {
    e.preventDefault();
    if (at >= 0 && focused.dataset.mode) go(tiles[at].querySelector('button'));
    else { if (focused) focused.blur(); setOpen(null); }
  }
}
$('menu').addEventListener('click', (e) => { if (e.target.closest('button')) SOUNDS.rotate(); });
let started = false; // whether there is a game to go back to
let launching = false;
/* The chosen tile swells to fill the window, then splits down the middle to show the board. */
function launch(from, piece, title, go) {
  if (launching) return;
  if (reducedMotion.matches || store.visual.ldm) { go(); return; }
  launching = true;
  const r = from.getBoundingClientRect();
  const halves = ['left', 'right'].map((side) => el('div', { className: 'half ' + side }, el('b', { textContent: title })));
  const sheet = el('div', { id: 'launch' }, ...halves);
  sheet.style.setProperty('--tone', `var(--tone-${piece})`);
  document.body.append(sheet);
  // start in the tile's own slanted outline and square up while filling the window
  const lean = parseFloat(getComputedStyle(from).getPropertyValue('--slant')) || 0;
  const outline = (tl, tr, br, bl, top, bottom) => `polygon(${tl}px ${top}px, ${tr}px ${top}px, ${br}px ${bottom}px, ${bl}px ${bottom}px)`;
  const grow = sheet.animate([{ clipPath: outline(r.left + lean, r.right, r.right - lean, r.left, r.top, r.bottom) },
    { clipPath: outline(0, innerWidth, innerWidth, 0, 0, innerHeight) }],
    { duration: 260, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' });
  grow.finished.then(() => {
    go();
    const fade = halves.map((half) => half.firstChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' }));
    return Promise.all(fade.map((a) => a.finished)).then(() => {
      sheet.classList.add('split');
      return Promise.all(halves.map((half, i) => half.animate([{ transform: 'none' }, { transform: `translateX(${i ? 100 : -100}%)` }],
        { duration: 300, easing: 'cubic-bezier(.7,0,.25,1)', fill: 'forwards' }).finished));
    });
  }).finally(() => { sheet.remove(); launching = false; last = performance.now(); });
}
/* The logo and tiles fly in from the left, the far one first, and each knocks into its slot. */
function flyIn() {
  if (reducedMotion.matches || store.visual.ldm) return;
  const tiles = [$('mark'), ...$('cats').children], flight = 420;
  tiles.forEach((tile) => tile.getAnimations().forEach((a) => a.id === 'fly' && a.cancel()));
  const rights = tiles.map((tile) => tile.getBoundingClientRect().right);
  tiles.forEach((tile, i) => {
    const delay = 90 + (tiles.length - 1 - i) * 75;
    tile.animate([
      { transform: `translateX(${-rights[i] - 40}px)`, easing: 'cubic-bezier(.45,0,.75,.6)' },
      { transform: 'translateX(16px) scale(.94, 1.04)', filter: 'brightness(1.7)', offset: 0.7, easing: 'ease-out' },
      { transform: 'translateX(-5px) scale(1.02, .99)', offset: 0.85, easing: 'ease-in-out' },
      { transform: 'none', filter: 'brightness(1)' },
    ], { duration: flight, delay, fill: 'backwards', id: 'fly' });
    setTimeout(() => { if (inMenu()) SOUNDS.move(); }, delay + flight * 0.7);
  });
}
function showMenu() {
  if (editing) setEditing(false);
  game.releaseAll();
  paused = false;
  $('menu').classList.remove('hidden');
  $('continue').textContent = `Continue ${MODES[mode].name}`;
  $('continue').classList.toggle('hidden', !started || game.over);
  setOpen(null);
  if (started && !game.over) $('continue').focus({ preventScroll: true });
  flyIn();
}
function hideMenu() {
  started = true;
  $('menu').classList.add('hidden');
  if (document.activeElement) document.activeElement.blur();
  last = performance.now();
}
/* Picking the mode you just left resumes it; anything else starts fresh. */
function openMode(name, from) {
  const resume = started && name === mode && !game.over;
  const group = GROUPS.find(([, keys]) => keys.includes(name))[0];
  launch(from, CATEGORY[group].piece, MODES[name].name, () => {
    hideMenu();
    if (!resume) setMode(name);
  });
}
function fillVariants() {
  const m = MODES[mode], box = $('variant');
  paintMode();
  $('title').textContent = m.name;
  box.innerHTML = '';
  box.classList.toggle('hidden', !m.variants);
  $('unit').textContent = m.unit || '';
  for (const v of m.variants || []) {
    const b = document.createElement('button');
    b.textContent = v || '∞';
    b.setAttribute('aria-pressed', String(v === variant()));
    b.onclick = () => { b.blur(); store.variants[mode] = v; changeMode(); };
    box.appendChild(b);
  }
}
function changeMode() {
  if (editing) { editing = false; $('editor').classList.add('hidden'); }
  practice.reset();
  fillVariants(); save(); restart();
}
function setMode(name) { mode = store.mode = name; changeMode(); }
function openManual(page) {
  const native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app;
  const name = typeof page === 'string' ? page : '';
  if (native) native.postMessage({ cmd: 'manual', page: name });
  else window.open('manual/index.html#' + encodeURIComponent(name), 'tetro-manual', 'width=900,height=700');
}
$('retry').onclick = (e) => { e.target.blur(); if (editing) setEditing(false); restart(); };
$('edit').onclick = (e) => { e.target.blur(); setEditing(!editing); };

const practice = window.createPractice({
  store, save, tile, restart, setMode, manual: openManual, show: hideMenu, colors: () => C,
  mode: () => mode, variant, sound: (name) => SOUNDS[name](),
});
$('back').onclick = (e) => { e.target.blur(); showMenu(); };
$('toMenu').onclick = () => { closeSettings(); showMenu(); };
$('continue').onclick = () => openMode(mode, $('continue'));
fillVariants();
restart();
applyTheme();
showMenu();
requestAnimationFrame(frame);
window.tetro = { get game() { return game; }, store, setMode, openDrill: (id) => practice.choose(id) };
})();
