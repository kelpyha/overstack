/* T-spin practice and the opener trainer. ui.js calls into this through the object returned below. */
window.createPractice = function (ui) {
'use strict';
const S = window.TetroSolver;
const { TYPES } = window.Tetro;
const DRILLS = window.DRILLS || [];
const $ = (id) => document.getElementById(id);
const store = ui.store;
store.opener = { id: 0, guide: 'outline', mirror: false, buildable: true, ...store.opener };
store.tspin = { fillers: 3, auto: true, solved: 0, ...store.tspin };
if (!DRILLS[store.opener.id]) store.opener.id = 0;

const BASE_RULES = { finiteQueue: true, gravity: 0, lockDelay: 0, topOut: 'end', nextCount: 5 };
const MIRROR = { L: 'J', J: 'L', S: 'Z', Z: 'S', I: 'I', O: 'O', T: 'T' };

let game = null;
let puzzle = null;           // T-spin puzzle: {board, moves, queue, spins}
let states = [];             // solution board after each move
let drill = null;            // {base, targets, can}
let queue = '', done = [], redo = [], message = '', moves = null, hintOn = false, autoTimer = 0;
const active = () => ['opener', 'tspin', 'fourwide'].includes(ui.mode());
const wide = window.createFourWidePanel(ui, () => game);

const masks = () => game.board.slice(0, S.ROWS).map((row) => row.reduce((n, c, x) => n | (c ? 1 << x : 0), 0));
const fill = (board) => board.forEach((row, y) => { for (let x = 0; x < 10; x++) if ((row >> x) & 1) game.board[y][x] = 'G'; });
const shuffled = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- opener trainer ---------- */
function loadDrill() {
  const d = DRILLS[store.opener.id];
  const flip = store.opener.mirror;
  const base = new Array(S.ROWS).fill(0);
  d.base.forEach((row, y) => { for (let x = 0; x < 10; x++) if ((row >> x) & 1) base[y] |= 1 << (flip ? 9 - x : x); });
  const targets = d.targets.map(([t, ...idx]) => ({
    t: flip ? MIRROR[t] : t,
    cells: idx.map((i) => [flip ? 9 - (i % 10) : i % 10, Math.floor(i / 10)]),
  }));
  drill = { base, targets, can: S.placer(base, targets) };
}

/* Pieces come in 7-bag order; bag members the setup does not use are skipped,
   except for one spare that can sit in hold. */
function bagQueue() {
  const need = {};
  for (const t of drill.targets) need[t.t] = (need[t.t] || 0) + 1;
  let left = drill.targets.length, spare = 1, out = '';
  while (left) for (const t of shuffled([...TYPES])) {
    if (!left) break;
    if (need[t]) { need[t]--; left--; out += t; }
    else if (spare) { spare--; out += t; }
  }
  return out;
}
function newQueue() {
  queue = '';
  const until = performance.now() + 150; // some setups are very picky about order
  for (let i = 0; i < 300 && performance.now() < until; i++) {
    const q = bagQueue();
    if (!store.opener.buildable || S.solveQueue(drill.base, drill.targets, [...q], null, 0, drill.can)) { queue = q; return; }
  }
  queue = drill.targets.map((t) => t.t).join(''); // the build order itself always works
}

const mask = () => done.reduce((m, i) => m | (1 << i), 0);
function solve() {
  moves = game.piece && done.length < drill.targets.length
    ? S.solveQueue(drill.base, drill.targets, [game.piece.type, ...game.queue], game.holdType, mask(), drill.can)
    : null;
}

function placed(e) {
  const key = S.keyOf(e.cells);
  const i = drill.targets.findIndex((t, k) => !done.includes(k) && t.t === e.piece && S.keyOf(t.cells) === key);
  const reject = (why) => {
    game.undo();
    game.redoStack = [];
    message = why;
    ui.sound('fault');
    solve();
  };
  if (i < 0) return reject(`That ${e.piece} is not part of this setup. Try again.`);
  const lineCleared = game.stats.lines > 0 && done.length + 1 < drill.targets.length;
  if (lineCleared) return reject('That cleared a line too early. Try another order.');
  const couldFinish = !!moves;
  done.push(i);
  redo = [];
  message = '';
  if (done.length === drill.targets.length) {
    game.over = game.won = true;
    message = 'Setup complete! R replays this queue, N gives a new one.';
    ui.sound('finish');
    return;
  }
  solve();
  if (!moves) {
    if (couldFinish && store.opener.buildable) { done.pop(); return reject('Fits the diagram, but then a later piece cannot get in.'); }
    message = 'This queue cannot finish the setup.';
  }
}

/* ---------- T-spin practice ---------- */
function newPuzzle() {
  const spins = ui.variant();
  puzzle = null;
  for (let i = 0; i < 5 && !puzzle; i++)
    puzzle = S.generate({ spins, fillers: store.tspin.fillers, seed: (Math.random() * 2 ** 32) >>> 0 });
  if (!puzzle) puzzle = S.generate({ spins: 1, fillers: 2, seed: 1 });
  let b = puzzle.board.slice();
  states = [b.join()];
  for (const m of puzzle.moves) {
    b = S.add(b, m.cells).filter((row) => row !== 1023);
    while (b.length < S.ROWS) b.push(0);
    states.push(b.join());
  }
  hintOn = false;
}

/* The next solution move, if the board is still on the solution path. */
function solutionMove() {
  const k = states.indexOf(masks().join());
  return k >= 0 && k < puzzle.moves.length ? puzzle.moves[k] : null;
}

/* ---------- hooks used by ui.js ---------- */
function rules() {
  if (ui.mode() === 'fourwide') return wide.rules();
  if (ui.mode() === 'opener') {
    loadDrill();
    if (!queue) newQueue();
    return { ...BASE_RULES, customQueue: queue };
  }
  if (!puzzle) newPuzzle();
  return { ...BASE_RULES, customQueue: puzzle.queue.join(''), goal: 'tspins', goalValue: puzzle.spins };
}

function setup(g) {
  game = g;
  clearTimeout(autoTimer);
  done = []; redo = []; message = ''; moves = null;
  if (ui.mode() === 'fourwide') { wide.setup(); game.link(); render(); return; }
  if (ui.mode() === 'opener') { fill(drill.base); solve(); if (!moves) message = 'This queue cannot finish the setup.'; }
  else fill(puzzle.board);
  game.link();
  game.pieceStart = game.snapshot();
  render();
}

function reset() { puzzle = null; queue = ''; hintOn = false; }
function next() { if (ui.mode() === 'opener') newQueue(); else if (ui.mode() === 'tspin') newPuzzle(); ui.restart(); }

function event(e) {
  if (ui.mode() === 'fourwide') { wide.event(e); return; }
  if (e.type === 'lock') { if (ui.mode() === 'opener') placed(e); }
  else if (e.type === 'finish' && ui.mode() === 'tspin') {
    if (game.won) {
      store.tspin.solved++;
      ui.save();
      message = 'Solved!' + (store.tspin.auto ? '' : ' Press N for a new one.');
      if (store.tspin.auto) { const g = game; autoTimer = setTimeout(() => { if (game === g && ui.mode() === 'tspin') next(); }, 1200); }
    } else message = 'Out of pieces. R to retry, or Backspace to take one back.';
  }
  render();
}

function undo() {
  if (!game.undoStack.length) return;
  clearTimeout(autoTimer);
  game.undo();
  message = '';
  if (ui.mode() === 'fourwide') wide.clear();
  if (ui.mode() === 'opener') { if (done.length) redo.push(done.pop()); solve(); }
  render();
}
function redoMove() {
  if (!game.redoStack.length) return;
  game.redo();
  if (ui.mode() === 'fourwide') wide.clear();
  if (ui.mode() === 'opener') { if (redo.length) done.push(redo.pop()); solve(); }
  render();
}
function hint() {
  if (ui.mode() === 'fourwide') { wide.hint(); return; }
  hintOn = !hintOn; if (!game.over) message = ''; render();
}

/* Outline of where pieces belong. cellRect(x, y) gives canvas coordinates. */
function draw(ctx, cellRect, tile) {
  if (!game || game.over) return;
  const show = (t, cells, alpha, outline) => {
    for (const [x, y] of cells) {
      const [px, py, s] = cellRect(x, y);
      tile(t, px, py, s, alpha, ctx, !cells.some(([cx, cy]) => cx === x && cy === y + 1));
      if (outline) { ctx.strokeStyle = ui.colors().onWell; ctx.lineWidth = 2; ctx.strokeRect(px + 2, py + 2, s - 4, s - 4); }
    }
  };
  if (ui.mode() === 'fourwide') { wide.outline(show); return; }
  if (ui.mode() === 'opener') {
    if (store.opener.guide === 'outline') drill.targets.forEach((t, i) => { if (!done.includes(i)) show(t.t, t.cells, 0.45); });
    if ((hintOn || store.opener.guide === 'hint') && moves) {
      const move = moves[0];
      show(drill.targets[move.target].t, drill.targets[move.target].cells, 0.7, true);
    }
  } else if (hintOn) {
    const m = solutionMove();
    if (m) show(m.t, m.cells, 0.6, true);
  }
}

function status() {
  if (message) return message;
  if (ui.mode() === 'opener') {
    if ((hintOn || store.opener.guide === 'hint') && moves)
      return moves[0].hold ? `Press hold, then place the ${drill.targets[moves[0].target].t}.` : `Place the ${drill.targets[moves[0].target].t} on the outline.`;
    return '';
  }
  if (!hintOn) return '';
  const m = solutionMove();
  if (!m) return 'You have left the solution path. R to retry, or Backspace to undo.';
  return game.piece && game.piece.type !== m.t ? `Press hold, then place the ${m.t}.` : `Place the ${m.t} on the outline${m.spin ? ' with a spin' : ''}.`;
}

/* Once a build is finished, offer the ones that follow it. */
function renderNext() {
  const box = $('openerNext');
  box.innerHTML = '';
  if (!game.won) return;
  const next = byPage.get(DRILLS[store.opener.id].page).filter((id) => DRILLS[id].parents.includes(store.opener.id));
  if (!next.length) return;
  const title = document.createElement('p');
  title.textContent = 'Continue with';
  box.append(title);
  for (const id of next.slice(0, 6)) {
    const b = document.createElement('button');
    b.textContent = DRILLS[id].name;
    b.onclick = () => { b.blur(); choose(id); };
    box.append(b);
  }
}

function render() {
  if (!active() || !game) return;
  const opener = ui.mode() === 'opener';
  $('openerPanel').classList.toggle('hidden', !opener);
  $('tspinPanel').classList.toggle('hidden', ui.mode() !== 'tspin');
  $('widePanel').classList.toggle('hidden', ui.mode() !== 'fourwide');
  if (ui.mode() === 'fourwide') { wide.render(); return; }
  if (opener) {
    const d = DRILLS[store.opener.id];
    $('drillName').textContent = shown(d.page);
    $('drillSub').textContent = d.name;
    $('drillAfter').textContent = d.parents.length ? `Follows ${parentText(d.parents)}` : '';
    renderNext();
    $('drillProgress').textContent = `${done.length} / ${drill.targets.length} pieces`;
    $('guide').value = store.opener.guide;
    $('mirror').checked = store.opener.mirror;
    $('buildable').checked = store.opener.buildable;
    $('openerStatus').textContent = status();
  } else {
    $('tspinProgress').textContent = `${game.stats.tsd} of ${puzzle.spins} T-spin doubles, ${store.tspin.solved} puzzles solved`;
    $('fillers').value = store.tspin.fillers;
    $('fillersOut').textContent = store.tspin.fillers;
    $('autoNext').checked = store.tspin.auto;
    $('tspinStatus').textContent = status();
  }
}

/* ---------- setup picker ---------- */
const byPage = new Map();
for (const [id, d] of DRILLS.entries()) {
  if (!byPage.has(d.page)) byPage.set(d.page, []);
  byPage.get(d.page).push(id);
}
const POPULAR = ['TKI 3 Opening', 'Perfect Clear Opener', 'MKO Stacking', 'BT Cannon', 'C-Spin', 'Double Triple Cannon Opener',
  'Albatross Special', 'Pelican Opener', 'Hachispin', "Mr. T-Spin's STD", 'Fractal', 'Number One'];
let pickerPage = null;

const shown = (name) => name.replace(/^：/, ':').replace(/\bTss\b/, 'TSS').replace(/\b(cannon|opener|stacking)\b/g, (w) => w[0].toUpperCase() + w.slice(1));

function thumb(d, size = 9) {
  const height = Math.max(4, d.base.length, ...d.targets.map(([, ...i]) => Math.floor(Math.max(...i) / 10) + 1));
  const el = document.createElement('canvas');
  el.width = 10 * size; el.height = height * size;
  const c = el.getContext('2d');
  const put = (t, x, y, capped) => ui.tile(t, x * size, (height - 1 - y) * size, size, 1, c, capped);
  d.base.forEach((row, y) => { for (let x = 0; x < 10; x++) if ((row >> x) & 1) put('G', x, y, !(((d.base[y + 1] || 0) >> x) & 1)); });
  for (const [t, ...idx] of d.targets) for (const i of idx) put(t, i % 10, Math.floor(i / 10), !idx.includes(i + 10));
  return el;
}

function card(id) {
  const d = DRILLS[id];
  const b = document.createElement('button');
  const label = document.createElement('span');
  label.textContent = d.name;
  b.className = id === store.opener.id ? 'on' : '';
  b.append(thumb(d), label);
  b.onclick = () => { closePicker(); choose(id); };
  return b;
}
function cards(ids) {
  const box = document.createElement('div');
  box.className = 'cards';
  box.append(...ids.map(card));
  return box;
}

/* Splits an opener's builds into the main setup, other first bags, and what follows each build. */
function outline(ids) {
  const first = ids.filter((id) => DRILLS[id].bag === 1);
  const main = first.filter((id) => id === first[0] || DRILLS[id].name.startsWith(DRILLS[first[0]].name + ','));
  const groups = new Map();
  for (const id of ids) {
    const d = DRILLS[id];
    if (d.bag === 1) continue;
    const key = d.parents.length ? d.parents.join() : 'bag' + d.bag;
    if (!groups.has(key)) groups.set(key, { bag: d.bag, parents: d.parents, ids: [] });
    groups.get(key).ids.push(id);
  }
  const sorted = [...groups.values()].sort((a, b) => a.bag - b.bag || !a.parents.length - !b.parents.length || a.ids[0] - b.ids[0]);
  return { main, variations: first.filter((id) => !main.includes(id)), groups: sorted };
}
function parentText(parents) {
  const names = parents.map((id) => DRILLS[id].name);
  return names.length > 2 ? `${names[0]} (or ${names.length - 1} similar builds)` : names.join(' or ');
}

function renderBuilds() {
  const grid = $('pickerGrid');
  grid.innerHTML = '';
  grid.scrollTop = 0;
  if (!byPage.has(pickerPage)) return;
  const { main, variations, groups } = outline(byPage.get(pickerPage));
  const heading = (text) => { const h = document.createElement('h3'); h.textContent = text; grid.append(h); };
  if (main.length) { heading('Main opener'); grid.append(cards(main)); }
  if (variations.length) { heading('Other first-bag variations'); grid.append(cards(variations)); }
  if (!groups.length) return;
  heading('Continuations');
  for (const g of groups) {
    const box = document.createElement('details');
    const summary = document.createElement('summary');
    const title = document.createElement('span');
    title.textContent = g.parents.length ? `After ${parentText(g.parents)}` : `Other ${g.ids.length > 1 ? 'positions' : 'position'}, ${g.bag}${['th', 'st', 'nd', 'rd'][g.bag] || 'th'} bag`;
    const count = document.createElement('span');
    count.className = 'dim';
    count.textContent = `${g.ids.length} ${g.ids.length > 1 ? 'builds' : 'build'}`;
    if (g.parents.length) summary.append(thumb(DRILLS[g.parents[0]], 4));
    summary.append(title, count);
    box.append(summary);
    const fillBox = () => { if (box.children.length === 1) box.append(cards(g.ids)); };
    box.ontoggle = () => { if (box.open) fillBox(); };
    // drawn when opened, so large openers stay quick
    if (g.ids.includes(store.opener.id) || groups.length === 1) { box.open = true; fillBox(); }
    grid.append(box);
  }
}

function renderPicker() {
  const q = $('pickerSearch').value.trim().toLowerCase();
  const names = [...byPage.keys()]
    .filter((n) => shown(n).toLowerCase().includes(q))
    .sort((a, b) => (POPULAR.indexOf(a) + 1 || 99) - (POPULAR.indexOf(b) + 1 || 99) || a.localeCompare(b));
  if (!byPage.has(pickerPage) || !names.includes(pickerPage)) pickerPage = names[0] || null;
  const list = $('pickerList');
  list.innerHTML = '';
  for (const n of names) {
    const b = document.createElement('button');
    b.textContent = `${POPULAR.includes(n) ? '★ ' : ''}${shown(n)} (${byPage.get(n).length})`;
    b.className = n === pickerPage ? 'on' : '';
    b.onclick = () => { pickerPage = n; const top = list.scrollTop; renderPicker(); list.scrollTop = top; };
    list.appendChild(b);
  }
  renderBuilds();
}
function openPicker() {
  game.releaseAll();
  pickerPage = DRILLS[store.opener.id].page;
  $('pickerSearch').value = '';
  $('picker').classList.remove('hidden');
  renderPicker();
  const on = $('pickerList').querySelector('.on');
  if (on) on.scrollIntoView({ block: 'center' });
}
function closePicker() { $('picker').classList.add('hidden'); document.activeElement.blur(); }

function choose(id, mirror) {
  if (!DRILLS[id]) return;
  ui.show();
  store.opener.id = id;
  if (mirror !== undefined) store.opener.mirror = mirror;
  ui.save();
  queue = '';
  if (ui.mode() === 'opener') ui.restart();
  else ui.setMode('opener');
}
function step(n) { choose((store.opener.id + n + DRILLS.length) % DRILLS.length); }

const click = (id, fn) => { $(id).onclick = (e) => { e.target.blur(); fn(); }; };
ui.undo = undo; // the 4-wide panel has its own Undo button
click('chooseDrill', () => { $('picker').classList.add('animate'); openPicker(); });
click('closePicker', closePicker);
click('prevDrill', () => step(-1));
click('nextDrill', () => step(1));
click('newQueue', next);
click('openerHint', hint);
click('openerManual', () => ui.manual(DRILLS[store.opener.id].page));
click('tspinNew', next);
click('tspinRetry', () => ui.restart());
click('tspinHint', hint);
$('pickerSearch').oninput = renderPicker;
$('guide').onchange = (e) => { store.opener.guide = e.target.value; e.target.blur(); ui.save(); render(); };
$('mirror').onchange = (e) => { store.opener.mirror = e.target.checked; e.target.blur(); ui.save(); queue = ''; ui.restart(); };
$('buildable').onchange = (e) => { store.opener.buildable = e.target.checked; e.target.blur(); ui.save(); queue = ''; ui.restart(); };
$('fillers').oninput = (e) => { store.tspin.fillers = Number(e.target.value); $('fillersOut').textContent = e.target.value; ui.save(); };
$('fillers').onchange = (e) => { e.target.blur(); next(); };
$('autoNext').onchange = (e) => { store.tspin.auto = e.target.checked; e.target.blur(); ui.save(); };

return { active, walls: () => (ui.mode() === 'fourwide' ? 3 : 0), rules, setup, reset, next, event, undo, redo: redoMove, hint, draw, render, choose, closePicker,
  pickerOpen: () => !$('picker').classList.contains('hidden') };
};
