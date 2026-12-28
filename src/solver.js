/* Placement reachability, build orders and T-spin puzzle generation. */
(function (root) {
'use strict';
const T = typeof module !== 'undefined' ? require('./engine.js') : root.Tetro;
const { ROT, SHAPES, TYPES, kicksFor } = T;
const W = 10, H = 20, ROWS = 24, FULL = (1 << W) - 1;

/* Boards are arrays of row bitmasks, bottom row first. */
const filled = (b, x, y) => x < 0 || x >= W || y < 0 || (y < ROWS && (b[y] >> x) & 1) === 1;
const fits = (b, t, r, x, y) => ROT[t][r].every(([cx, cy]) => !filled(b, x + cx, y + cy));
const cellsAt = (t, r, x, y) => ROT[t][r].map(([cx, cy]) => [x + cx, y + cy]);
const keyOf = (cells) => cells.map(([x, y]) => y * W + x).sort((a, c) => a - c).join(',');

/* Can the piece get from spawn to exactly these cells and rest there?
   With needSpin, the last input must be a rotation that scores a full T-spin. */
function reach(b, type, cells, needSpin = false) {
  const want = keyOf(cells);
  const resting = (r, x, y) => !fits(b, type, r, x, y - 1) && keyOf(cellsAt(type, r, x, y)) === want;
  const sx = Math.floor((W - SHAPES[type].n) / 2), sy = H - (type === 'I' ? 2 : 1);
  if (!fits(b, type, 0, sx, sy)) return null;
  const seen = new Set();
  const queue = [[0, sx, sy]];
  seen.add(`0,${sx},${sy}`);
  for (let i = 0; i < queue.length; i++) {
    const [r, x, y] = queue[i];
    if (!needSpin && resting(r, x, y)) return { r, x, y };
    const next = [];
    if (fits(b, type, r, x - 1, y)) next.push([r, x - 1, y]);
    if (fits(b, type, r, x + 1, y)) next.push([r, x + 1, y]);
    if (fits(b, type, r, x, y - 1)) next.push([r, x, y - 1]);
    if (type !== 'O') for (const d of [1, 3, 2]) {
      const to = (r + d) % 4;
      const kicks = kicksFor('srs+', type, r, to);
      for (let k = 0; k < kicks.length; k++) {
        const nx = x + kicks[k][0], ny = y + kicks[k][1];
        if (!fits(b, type, to, nx, ny)) continue;
        next.push([to, nx, ny]);
        if (needSpin && resting(to, nx, ny)) {
          const c = [[0, 2], [2, 2], [2, 0], [0, 0]].map(([cx, cy]) => filled(b, nx + cx, ny + cy));
          if (c.filter(Boolean).length >= 3 && ((c[to] && c[(to + 1) % 4]) || (d !== 2 && k === 4)))
            return { r: to, x: nx, y: ny };
        }
        break;
      }
    }
    for (const s of next) {
      const id = s.join(',');
      if (!seen.has(id)) { seen.add(id); queue.push(s); }
    }
  }
  return null;
}

function add(b, cells) {
  const out = b.slice();
  for (const [x, y] of cells) out[y] |= 1 << x;
  return out;
}
const fullRows = (b) => b.reduce((n, row) => n + (row === FULL ? 1 : 0), 0);

/* targets: [{t, cells}]. Placing may only complete rows with the very last piece. */
function placer(base, targets) {
  const all = (1 << targets.length) - 1;
  const boards = new Map([[0, base]]);
  const cache = new Map();
  const boardFor = (mask) => {
    let b = boards.get(mask);
    if (!b) {
      b = base;
      for (let i = 0; i < targets.length; i++) if (mask & (1 << i)) b = add(b, targets[i].cells);
      boards.set(mask, b);
    }
    return b;
  };
  return (mask, i) => {
    const id = mask * 32 + i;
    let ok = cache.get(id);
    if (ok === undefined) {
      const b = boardFor(mask), after = mask | (1 << i);
      ok = !!reach(b, targets[i].t, targets[i].cells) && (after === all || fullRows(boardFor(after)) === 0);
      cache.set(id, ok);
    }
    return ok;
  };
}

/* One order in which every target can be placed, or null. */
function findOrder(base, targets) {
  const can = placer(base, targets), all = (1 << targets.length) - 1, dead = new Set();
  const go = (mask) => {
    if (mask === all) return [];
    if (dead.has(mask)) return null;
    for (let i = 0; i < targets.length; i++) {
      if (mask & (1 << i) || !can(mask, i)) continue;
      const rest = go(mask | (1 << i));
      if (rest) return [i, ...rest];
    }
    dead.add(mask);
    return null;
  };
  return go(0);
}

/* Can this queue (with hold) finish the build? Returns the moves [{target, hold}] or null.
   queue[0] is the current piece. */
function solveQueue(base, targets, queue, hold = null, done = 0, can = placer(base, targets)) {
  const all = (1 << targets.length) - 1, dead = new Set();
  const go = (i, held, mask) => {
    if (mask === all) return [];
    const cur = queue[i];
    const id = `${i},${held},${mask}`;
    if (dead.has(id)) return null;
    const options = []; // [type to place, next index, hold afterwards, used hold]
    if (cur) {
      options.push([cur, i + 1, held, false]);
      if (held) options.push([held, i + 1, cur, true]);
      else if (queue[i + 1]) options.push([queue[i + 1], i + 2, cur, true]);
    } else if (held) options.push([held, i, null, false]); // last piece comes out of hold
    for (const [type, ni, nh, usedHold] of options) {
      for (let k = 0; k < targets.length; k++) {
        if (targets[k].t !== type || mask & (1 << k) || !can(mask, k)) continue;
        const rest = go(ni, nh, mask | (1 << k));
        if (rest) return [{ target: k, hold: usedHold }, ...rest];
      }
    }
    dead.add(id);
    return null;
  };
  return go(0, hold, done);
}

/* ---------- T-spin puzzle generator (works backwards from the finished board) ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    let t = (s = (s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const bits = (row) => { let n = 0; for (; row; row &= row - 1) n++; return n; };
const height = (b) => { for (let y = b.length - 1; y >= 0; y--) if (b[y]) return y + 1; return 0; };
function holes(b) {
  let above = 0, n = 0;
  for (let y = b.length - 1; y >= 0; y--) { n += bits(above & ~b[y] & FULL); above |= b[y]; }
  return n;
}
const insert = (b, at, row) => [...b.slice(0, at), row, ...b.slice(at)].slice(0, ROWS);
const clearFull = (b) => {
  const out = b.filter((row) => row !== FULL);
  while (out.length < b.length) out.push(0);
  return out;
};

/* Un-clear a T-spin double: the board before it, and where the T goes. */
function reverseTsd(b, rand) {
  const options = [];
  const top = Math.min(height(b), 9);
  for (let at = 0; at <= top; at++) for (let x = 0; x <= W - 3; x++) options.push([at, x, rand() < 0.5 ? 0 : 2]);
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  for (const [at, x, lip] of options) {
    if (at > 0 && !b[at - 1]) continue;
    let after = b.slice();
    // the row that will sit on top of the slot needs an overhang on one side only
    if (filled(after, x + 1, at) || filled(after, x + 2 - lip, at)) continue;
    after[at] |= 1 << (x + lip);
    if (after[at] === FULL) continue;
    let prev = insert(insert(after, at, FULL), at, FULL);
    const cells = [[x, at + 1], [x + 1, at + 1], [x + 2, at + 1], [x + 1, at]];
    for (const [cx, cy] of cells) prev[cy] &= ~(1 << cx);
    if (!reach(prev, 'T', cells, true)) continue;
    return { board: prev, move: { t: 'T', cells, spin: true } };
  }
  return null;
}

/* Take one ordinary piece off the board (optionally un-clearing a line first). */
function reversePiece(b, rand, type, unclear) {
  let grown = b, lineAt = -1;
  if (unclear) {
    lineAt = Math.floor(rand() * (height(b) + 1));
    grown = insert(b, lineAt, FULL);
  }
  const found = [];
  for (let r = 0; r < 4; r++) {
    for (let x = -2; x < W; x++) for (let y = -2; y < 14; y++) {
      const cells = cellsAt(type, r, x, y);
      if (!cells.every(([cx, cy]) => cx >= 0 && cx < W && cy >= 0 && filled(grown, cx, cy))) continue;
      if (unclear && !cells.some(([, cy]) => cy === lineAt)) continue;
      const prev = grown.slice();
      for (const [cx, cy] of cells) prev[cy] &= ~(1 << cx);
      if (!cells.some(([cx, cy]) => filled(prev, cx, cy - 1) && !cells.some(([a, c]) => a === cx && c === cy - 1))) continue;
      found.push({ prev, cells, cost: holes(prev) * 3 + height(prev) * 0.4 + rand() * 4 });
    }
    if (type === 'O') break;
  }
  found.sort((a, c) => a.cost - c.cost);
  for (const f of found.slice(0, 12))
    if (reach(f.prev, type, f.cells)) return { board: f.prev, move: { t: type, cells: f.cells, spin: false } };
  return null;
}

/* Replay a solution forwards and confirm every step. */
function verify(board, moves) {
  let b = board.slice(), tsd = 0;
  for (const m of moves) {
    if (!reach(b, m.t, m.cells, m.spin)) return false;
    b = add(b, m.cells);
    const n = fullRows(b);
    if (m.spin) { if (n !== 2) return false; tsd++; }
    b = clearFull(b);
  }
  return tsd === moves.filter((m) => m.spin).length;
}

function baseBoard(rand) {
  let hole = Math.floor(rand() * W);
  return Array.from({ length: ROWS }, (_, y) => {
    if (y >= 3) return 0;
    if (rand() < 0.6) hole = Math.floor(rand() * W);
    return FULL & ~(1 << hole);
  });
}

/* spins = number of T-spin doubles, fillers = ordinary pieces before each one. */
function generate({ spins = 1, fillers = 3, seed = Date.now() } = {}) {
  const rand = rng(seed);
  const others = TYPES.filter((t) => t !== 'T');
  for (let attempt = 0; attempt < 600; attempt++) {
    let board = baseBoard(rand);
    const reversed = [];
    let bag = [], ok = true;
    for (let s = 0; s < spins && ok; s++) {
      const slot = reverseTsd(board, rand);
      if (!slot) { ok = false; break; }
      board = slot.board; reversed.push(slot.move);
      for (let i = 0; i < fillers && ok; i++) {
        let step = null;
        for (let tries = 0; tries < 7 && !step; tries++) {
          if (!bag.length) bag = others.slice();
          const [type] = bag.splice(Math.floor(rand() * bag.length), 1);
          step = reversePiece(board, rand, type, rand() < 0.22);
        }
        if (!step) ok = false;
        else { board = step.board; reversed.push(step.move); }
      }
    }
    if (!ok || height(board) > 14 || board.includes(FULL)) continue;
    const moves = reversed.reverse();
    if (!verify(board, moves)) continue;
    // swap neighbours so that the hold slot matters; adjacent swaps stay solvable
    const queue = moves.map((m) => m.t);
    for (let i = 0; i + 1 < queue.length; i++)
      if (rand() < 0.3) { [queue[i], queue[i + 1]] = [queue[i + 1], queue[i]]; i++; }
    return { board, moves, queue, spins };
  }
  return null;
}

const api = { W, ROWS, reach, findOrder, solveQueue, placer, generate, verify, add, keyOf };
if (typeof module !== 'undefined') module.exports = api;
else root.TetroSolver = api;
})(typeof window !== 'undefined' ? window : globalThis);
