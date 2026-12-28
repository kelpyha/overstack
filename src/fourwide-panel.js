/* Interface for the 4-wide trainer; practice.js forwards to this. */
window.createFourWidePanel = function (ui, current) {
'use strict';
const F = window.FourWide;
const $ = (id) => document.getElementById(id);
const store = ui.store;
store.fourwide = { previews: 5, auto: false, list: true, best: {}, ...store.fourwide };
const prefs = store.fourwide;

let first = null;      // {board, queue} the game starts from
let analysis = null;   // for the position `seen`
let seen = '';
let selected = null;   // placement picked from the list
let showBest = false;
let message = '';

const masks = (game) => game.board.map((row) => row.reduce((n, c, x) => n | (c ? 1 << x : 0), 0));

function refresh() {
  const game = current();
  const p = game.piece;
  const id = p && !game.over
    ? [masks(game).join(), p.type, game.holdType, game.holdUsed, game.queue.slice(0, prefs.previews).join('')].join('|') : '';
  if (id === seen) return;
  seen = id;
  selected = null;
  analysis = id ? F.analyze(masks(game), [p.type, ...game.queue.slice(0, prefs.previews)], game.holdType, game.holdUsed) : null;
}

function rules() {
  first = F.start(ui.variant(), prefs.previews);
  return { width: 4, customQueue: first.queue.join(''), nextCount: prefs.previews, gravity: 0, lockDelay: 0, topOut: 'end' };
}

function setup() {
  const game = current();
  first.board.forEach((row, y) => { for (let x = 0; x < 4; x++) if ((row >> x) & 1) game.board[y][x] = 'G'; });
  game.pieceStart = game.snapshot();
  seen = ''; message = ''; showBest = false;
  refresh();
}

function event(e) {
  const game = current();
  if (e.type === 'topout') message = 'Topped out. N starts again.';
  if (e.type !== 'lock' || !analysis) return;
  const before = analysis;
  const move = before.moves.find((m) => m.type === e.piece && m.key === F.keyOf(e.cells));
  const combo = game.stats.combo + 1; // consecutive pieces that cleared a line
  let problem = '';
  if (combo === 0) {
    problem = before.moves.length ? 'That dropped the combo.' : 'No placement could have kept the combo.';
  } else if (move && move.score < before.max) {
    problem = `Mistake: that leaves room for ${move.score} of these pieces. A better move gave ${before.max}.`;
  }
  if (problem && prefs.auto && before.moves.length) {
    game.undo();
    game.redoStack = [];
    message = problem + ' Taken back.';
    ui.sound('fault');
  } else {
    message = problem && before.moves.length ? problem + ' Backspace to fix it.' : problem;
    if (problem) ui.sound('fault');
    const key = ui.variant();
    if (combo > (prefs.best[key] || 0)) { prefs.best[key] = combo; ui.save(); }
  }
  seen = '';
  refresh();
}

function outline(show) {
  if (!analysis) return;
  const move = selected || (showBest ? analysis.moves[0] : null);
  // once hold is pressed the held piece is the falling one, so only its moves apply
  if (move) show(move.type, move.cells, 0.45, true);
}

function thumb(board) {
  const s = 9, height = Math.max(3, board.length);
  const el = document.createElement('canvas');
  el.width = 4 * s; el.height = height * s;
  const c = el.getContext('2d');
  c.fillStyle = '#06070b';
  c.fillRect(0, 0, el.width, el.height);
  board.forEach((row, y) => { for (let x = 0; x < 4; x++) if ((row >> x) & 1) ui.tile('G', x * s, (height - 1 - y) * s, s, 1, c, !(((board[y + 1] || 0) >> x) & 1)); });
  return el;
}

function renderList() {
  const box = $('wideMoves');
  box.innerHTML = '';
  if (!prefs.list || !analysis) return;
  const shown = new Set();
  for (const m of analysis.moves) {
    const id = `${m.type}|${m.hold}|${m.next.join()}`;
    if (shown.has(id)) continue;
    shown.add(id);
    const b = document.createElement('button');
    b.className = selected === m ? 'on' : '';
    const label = document.createElement('span');
    label.textContent = m.hold ? `Hold, ${m.type}` : m.type;
    const score = document.createElement('span');
    score.className = m.score === analysis.need ? 'good' : 'short';
    score.textContent = `${m.score} of ${analysis.need}`;
    b.append(thumb(m.next), label, score);
    b.onclick = () => { selected = selected === m ? null : m; b.blur(); render(); };
    box.appendChild(b);
  }
}

function render() {
  const game = current();
  refresh();
  const combo = game.stats.combo + 1;
  $('wideCombo').textContent = `Combo ${combo}, best ${prefs.best[ui.variant()] || 0}`;
  let status = message;
  if (!status && analysis) {
    if (!analysis.moves.length) status = 'No line clear is possible from here. Backspace to go back.';
    else if (showBest) {
      const m = analysis.moves[0];
      status = m.hold ? `Press hold, then place the ${m.type}.` : `Place the ${m.type} on the outline.`;
    } else if (analysis.max < analysis.need) status = `Careful: at most ${analysis.max} of the next ${analysis.need} pieces fit.`;
  }
  $('wideStatus').textContent = status;
  $('wideAuto').checked = prefs.auto;
  $('wideList').checked = prefs.list;
  $('widePreviews').value = prefs.previews;
  $('widePreviewsOut').textContent = prefs.previews;
  renderList();
}

const click = (id, fn) => { $(id).onclick = (e) => { e.target.blur(); fn(); }; };
click('wideNew', () => ui.restart());
click('wideUndo', () => ui.undo());
click('wideHint', () => hint());
$('wideAuto').onchange = (e) => { prefs.auto = e.target.checked; e.target.blur(); ui.save(); };
$('wideList').onchange = (e) => { prefs.list = e.target.checked; e.target.blur(); ui.save(); render(); };
$('widePreviews').oninput = (e) => {
  prefs.previews = Number(e.target.value);
  current().rules.nextCount = prefs.previews;
  ui.save();
  render();
};
$('widePreviews').onchange = (e) => e.target.blur();

function hint() { showBest = !showBest; selected = null; message = ''; render(); }
function clear() { seen = ''; message = ''; }

return { rules, setup, event, outline, render, hint, clear };
};
