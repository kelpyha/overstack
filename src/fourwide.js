/* 4-wide combo analysis. A board is an array of 4-bit rows, bottom row first. */
(function (root) {
'use strict';
const T = typeof module !== 'undefined' ? require('./engine.js') : root.Tetro;
const { ROT, SHAPES, TYPES, kicksFor } = T;
const W = 4, FULL = 15, SPAWN_Y = 19;

const filled = (b, x, y) => x < 0 || x >= W || y < 0 || (((b[y] || 0) >> x) & 1) === 1;
const fits = (b, t, r, x, y) => ROT[t][r].every(([cx, cy]) => !filled(b, x + cx, y + cy));
const keyOf = (cells) => cells.map(([x, y]) => y * W + x).sort((a, c) => a - c).join(',');
const trim = (b) => { let n = b.length; while (n && !b[n - 1]) n--; return b.slice(0, n); };

const cache = new Map();
/* Every placement of a piece (SRS+ movement from spawn) that clears at least one line. */
function placements(board, type) {
  const id = trim(board).join('.') + type;
  let found = cache.get(id);
  if (found) return found;
  found = [];
  const seen = new Set();
  const results = new Set();
  const sx = Math.floor((W - SHAPES[type].n) / 2), sy = SPAWN_Y - (type === 'I' ? 1 : 0);
  const queue = [];
  const visit = (r, x, y) => {
    const k = `${r},${x},${y}`;
    if (!seen.has(k)) { seen.add(k); queue.push([r, x, y]); }
  };
  if (fits(board, type, 0, sx, sy)) visit(0, sx, sy);
  for (let i = 0; i < queue.length; i++) {
    const [r, x, y] = queue[i];
    if (!fits(board, type, r, x, y - 1)) {
      const cells = ROT[type][r].map(([cx, cy]) => [x + cx, y + cy]);
      const cellKey = keyOf(cells);
      if (!results.has(cellKey)) {
        results.add(cellKey);
        const rows = Array.from({ length: Math.max(board.length, ...cells.map((c) => c[1] + 1)) }, (_, n) => board[n] || 0);
        for (const [cx, cy] of cells) rows[cy] |= 1 << cx;
        const next = trim(rows.filter((row) => row !== FULL));
        const lines = rows.filter((row) => row === FULL).length;
        if (lines) found.push({ type, cells, key: cellKey, next, lines });
      }
    } else visit(r, x, y - 1);
    if (fits(board, type, r, x - 1, y)) visit(r, x - 1, y);
    if (fits(board, type, r, x + 1, y)) visit(r, x + 1, y);
    if (type !== 'O') for (const d of [1, 3, 2]) {
      const to = (r + d) % 4;
      const kick = kicksFor('srs+', type, r, to).find(([kx, ky]) => fits(board, type, to, x + kx, y + ky));
      if (kick) visit(to, x + kick[0], y + kick[1]);
    }
  }
  cache.set(id, found);
  return found;
}

/* All first moves from this position, each scored by how many of the visible pieces
   (including this one) can be placed in an unbroken combo. Best first.
   queue[0] is the falling piece, the rest are the previews. */
function analyze(board, queue, hold = null, holdUsed = false) {
  const memo = new Map();
  const options = (i, held) => { // [piece placed, next index, hold afterwards, used hold]
    const cur = queue[i], out = [];
    if (cur) {
      out.push([cur, i + 1, held, false]);
      if (held) out.push([held, i + 1, cur, true]);
      else if (queue[i + 1]) out.push([queue[i + 1], i + 2, cur, true]);
    } else if (held) out.push([held, i, null, false]);
    return out;
  };
  const best = (b, i, held) => {
    const id = `${b.join('.')}|${i}|${held}`;
    let n = memo.get(id);
    if (n !== undefined) return n;
    n = 0;
    for (const [type, ni, nh] of options(i, held))
      for (const p of placements(b, type)) n = Math.max(n, 1 + best(p.next, ni, nh));
    memo.set(id, n);
    return n;
  };
  const moves = [];
  for (const [type, ni, nh, usedHold] of options(0, hold)) {
    if (usedHold && (holdUsed || type === queue[0])) continue;
    for (const p of placements(board, type))
      moves.push({ ...p, hold: usedHold, score: 1 + best(p.next, ni, nh), freedom: TYPES.filter((t) => placements(p.next, t).length).length });
  }
  // longest combo first, then the shape that accepts the most piece types, then keeping hold
  moves.sort((a, c) => c.score - a.score || c.freedom - a.freedom || a.hold - c.hold);
  return { moves, max: moves.length ? moves[0].score : 0, need: queue.length + (hold ? 1 : 0) };
}

/* Starting shapes: every residual of this size that line clears can lead back to. */
const residualCache = new Map();
function residuals(cells) {
  let list = residualCache.get(cells);
  if (list) return list;
  const start = cells === 6 ? [7, 7] : [7];
  const seen = new Map([[start.join('.'), start]]);
  const todo = [start];
  for (let i = 0; i < todo.length && todo.length < 400; i++)
    for (const t of TYPES) for (const p of placements(todo[i], t)) {
      const k = p.next.join('.');
      if (!seen.has(k)) { seen.set(k, p.next); todo.push(p.next); }
    }
  const size = (b) => b.reduce((n, row) => n + [1, 2, 4, 8].filter((bit) => row & bit).length, 0);
  list = todo.filter((b) => size(b) === cells && b.length <= (cells === 6 ? 3 : 2) && TYPES.filter((t) => placements(b, t).length).length >= 3);
  residualCache.set(cells, list);
  return list;
}

/* A random start whose visible pieces can all be combo'd. */
function start(cells, previews, random = Math.random) {
  const shapes = residuals(cells);
  let choice;
  for (let tries = 0; tries < 100; tries++) {
    const queue = [];
    while (queue.length < 14) {
      const bag = [...TYPES];
      while (bag.length) queue.push(bag.splice(Math.floor(random() * bag.length), 1)[0]);
    }
    const board = shapes[Math.floor(random() * shapes.length)];
    choice = { board, queue };
    const a = analyze(board, queue.slice(0, previews + 1));
    if (a.max === a.need) break;
  }
  return choice;
}

const api = { placements, analyze, residuals, start, keyOf };
if (typeof module !== 'undefined') module.exports = api;
else root.FourWide = api;
})(typeof window !== 'undefined' ? window : globalThis);
