/* Tetro engine: pure game logic, no DOM. Rows are y-up (0 = floor). */
(function (root) {
'use strict';

const BUFFER = 20; // hidden rows above the visible field
const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const SHAPES = {
  I: { n: 4, cells: [[0, 2], [1, 2], [2, 2], [3, 2]] },
  O: { n: 4, cells: [[1, 1], [2, 1], [1, 2], [2, 2]] },
  T: { n: 3, cells: [[0, 1], [1, 1], [2, 1], [1, 2]] },
  S: { n: 3, cells: [[0, 1], [1, 1], [1, 2], [2, 2]] },
  Z: { n: 3, cells: [[0, 2], [1, 2], [1, 1], [2, 1]] },
  J: { n: 3, cells: [[0, 2], [0, 1], [1, 1], [2, 1]] },
  L: { n: 3, cells: [[2, 2], [0, 1], [1, 1], [2, 1]] },
};
const GARBAGE = 'G';

// ROT[type][r] = cells for rotation state r (0 spawn, 1 R, 2, 3 L)
const ROT = {};
for (const t of TYPES) {
  const { n, cells } = SHAPES[t];
  let cur = cells;
  ROT[t] = [];
  for (let r = 0; r < 4; r++) {
    ROT[t].push(cur);
    if (t !== 'O') cur = cur.map(([x, y]) => [y, n - 1 - x]);
  }
}

/* Kick tables, (x, y) with y up, listed after the implicit (0,0) test. */
const JLSTZ = {
  '01': [[-1, 0], [-1, 1], [0, -2], [-1, -2]], '10': [[1, 0], [1, -1], [0, 2], [1, 2]],
  '12': [[1, 0], [1, -1], [0, 2], [1, 2]], '21': [[-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '23': [[1, 0], [1, 1], [0, -2], [1, -2]], '32': [[-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '30': [[-1, 0], [-1, -1], [0, 2], [-1, 2]], '03': [[1, 0], [1, 1], [0, -2], [1, -2]],
};
const I_SRS = {
  '01': [[-2, 0], [1, 0], [-2, -1], [1, 2]], '10': [[2, 0], [-1, 0], [2, 1], [-1, -2]],
  '12': [[-1, 0], [2, 0], [-1, 2], [2, -1]], '21': [[1, 0], [-2, 0], [1, -2], [-2, 1]],
  '23': [[2, 0], [-1, 0], [2, 1], [-1, -2]], '32': [[-2, 0], [1, 0], [-2, -1], [1, 2]],
  '30': [[1, 0], [-2, 0], [1, -2], [-2, 1]], '03': [[-1, 0], [2, 0], [-1, 2], [2, -1]],
};
const I_PLUS = { // SRS+: left/right symmetric I kicks
  '01': [[1, 0], [-2, 0], [-2, -1], [1, 2]], '03': [[-1, 0], [2, 0], [2, -1], [-1, 2]],
  '10': [[-1, 0], [2, 0], [-1, -2], [2, 1]], '30': [[1, 0], [-2, 0], [1, -2], [-2, 1]],
  '12': [[-1, 0], [2, 0], [-1, 2], [2, -1]], '32': [[1, 0], [-2, 0], [1, 2], [-2, -1]],
  '21': [[-2, 0], [1, 0], [-2, 1], [1, -2]], '23': [[2, 0], [-1, 0], [2, 1], [-1, -2]],
};
const K180 = {
  '02': [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]], '13': [[1, 0], [1, 2], [1, 1], [0, 2], [0, 1]],
  '20': [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0]], '31': [[-1, 0], [-1, 2], [-1, 1], [0, 2], [0, 1]],
};

function kicksFor(system, type, from, to) {
  if (type === 'O' || system === 'none') return [[0, 0]];
  const key = '' + from + to;
  if ((from + 2) % 4 === to) return [[0, 0], ...(system === 'srs' ? [] : K180[key])];
  const table = type !== 'I' ? JLSTZ : system === 'srs' ? I_SRS : I_PLUS;
  return [[0, 0], ...table[key]];
}

const DEFAULT_RULES = {
  width: 10, height: 20,
  randomizer: '7bag', nextCount: 5, hold: true, infiniteHold: false,
  rotation: 'srs+', allow180: true, spins: 'allmini+',
  gravity: 0.02, gravityIncrease: 0, gravityMargin: 0, // G, G per second, seconds
  lockDelay: 500, lockResets: 15, infiniteLock: false,
  are: 0, lineAre: 0,
  attackTable: 'tetrio', b2bMode: 'charging', allClearGarbage: 5, openerPhase: false,
  backfire: 0, garbageDelay: 500, garbageCap: 8, garbageBlocking: true, countering: true,
  messyChange: 100, messyWithin: 0, garbageHoles: 1,
  cheeseHeight: 0, timerInterval: 0, timerLines: 1, timerDirect: false,
  topOut: 'reset', // zen: 'reset', others: 'end'
  goal: 'none', goalValue: 0,
  customQueue: '', finiteQueue: false, // finite: only customQueue is dealt
};

const DEFAULT_HANDLING = {
  das: 167, arr: 33, dcd: 0, sdf: 6, // sdf 41 = instant
  cancelDas: true, preferSoftDrop: true, safeLock: true,
  irs: 'tap', ihs: 'tap',
  finesseRetry: false,
};

/* ---- finesse: fewest taps on an empty field to reach a column + shape ---- */
const finesseCache = new Map();
function shapeKey(type, r, x) {
  const cells = ROT[type][r].map(([cx, cy]) => [cx + x, cy]);
  const minY = Math.min(...cells.map((c) => c[1]));
  return cells.map(([cx, cy]) => cx + ',' + (cy - minY)).sort().join(';');
}
function finesseTable(type, width, allow180) {
  const id = type + width + allow180;
  if (finesseCache.has(id)) return finesseCache.get(id);
  const n = SHAPES[type].n;
  const fits = (r, x) => ROT[type][r].every(([cx]) => cx + x >= 0 && cx + x < width);
  const table = new Map();
  const start = [0, Math.floor((width - n) / 2)];
  const seen = new Set([start.join()]);
  let frontier = [start];
  for (let d = 0; frontier.length; d++) {
    const next = [];
    for (const [r, x] of frontier) {
      const key = shapeKey(type, r, x);
      if (!table.has(key)) table.set(key, d);
      const moves = [];
      if (fits(r, x - 1)) moves.push([r, x - 1]);
      if (fits(r, x + 1)) moves.push([r, x + 1]);
      for (const dir of [-1, 1]) { // DAS to wall
        let nx = x;
        while (fits(r, nx + dir)) nx += dir;
        moves.push([r, nx]);
      }
      if (type !== 'O') {
        for (const d2 of allow180 ? [1, 3, 2] : [1, 3]) {
          const nr = (r + d2) % 4;
          for (const off of [0, 1, -1, 2, -2]) if (fits(nr, x + off)) { moves.push([nr, x + off]); break; }
        }
      }
      for (const m of moves) if (!seen.has(m.join())) { seen.add(m.join()); next.push(m); }
    }
    frontier = next;
  }
  finesseCache.set(id, table);
  return table;
}

class Game {
  constructor(rules = {}, handling = {}, seed = Date.now()) {
    this.rules = { ...DEFAULT_RULES, ...rules };
    this.handling = { ...DEFAULT_HANDLING, ...handling };
    this.events = [];
    this.held = new Set();
    this.reset(seed);
  }

  reset(seed = Date.now()) {
    const { width, height } = this.rules;
    this.rows = height + BUFFER;
    this.board = Array.from({ length: this.rows }, () => new Array(width).fill(null));
    // links[y][x]: this cell and the one above belong to the same piece (used for drawing)
    this.links = this.board.map(() => new Array(width).fill(false));
    this.seed = seed >>> 0;
    this.rngState = this.seed;
    this.queue = [...this.rules.customQueue.toUpperCase()].filter((c) => TYPES.includes(c));
    this.holdType = null;
    this.holdUsed = false;
    this.piece = null;
    this.time = 0;
    this.over = false;
    this.won = false;
    this.pending = []; // incoming garbage {lines, at, col}
    this.holeCol = null;
    this.timerAcc = 0;
    this.spawnWait = 0;
    this.buffered = { rotate: 0, hold: false };
    this.dir = 0;
    this.dasTime = 0;
    this.arrTime = 0;
    this.dcdLeft = 0;
    this.lastAutoLock = -1e9;
    this.clearedLast = false;
    this.garbageCreated = 0;
    this.undoStack = [];
    this.redoStack = [];
    this.stats = {
      pieces: 0, lines: 0, attack: 0, sent: 0, received: 0, garbageCleared: 0,
      score: 0, combo: -1, maxCombo: 0, b2b: -1, maxB2b: 0, keys: 0, holds: 0,
      finesse: 0, perfectClears: 0, tsd: 0, clears: {},
    };
    this.fill();
    if (this.rules.goal === 'cheese' || this.rules.cheeseHeight > 0) this.refillCheese();
    this.spawn();
  }

  emit(type, data) { this.events.push({ type, ...data }); }

  random() { // mulberry32, state is a single int so undo can restore it
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  fill() {
    if (this.rules.finiteQueue) return;
    const kind = this.rules.randomizer;
    while (this.queue.length < 14) {
      if (kind === '7bag') this.queue.push(...this.shuffle([...TYPES]));
      else if (kind === '14bag') this.queue.push(...this.shuffle([...TYPES, ...TYPES]));
      else if (kind === 'classic') { // one reroll against repeats
        const last = this.queue[this.queue.length - 1];
        let t = TYPES[Math.floor(this.random() * 7)];
        if (t === last) t = TYPES[Math.floor(this.random() * 7)];
        this.queue.push(t);
      } else this.queue.push(TYPES[Math.floor(this.random() * 7)]);
    }
  }

  /* ---- geometry ---- */
  filled(x, y) {
    return x < 0 || x >= this.rules.width || y < 0 || y >= this.rows || this.board[y][x] !== null;
  }
  fits(type, r, x, y) {
    return ROT[type][r].every(([cx, cy]) => !this.filled(x + cx, y + cy));
  }
  cellsOf(p = this.piece) { return ROT[p.type][p.r].map(([cx, cy]) => [p.x + cx, p.y + cy]); }
  dropDistance(p = this.piece) {
    let d = 0;
    while (this.fits(p.type, p.r, p.x, p.y - d - 1)) d++;
    return d;
  }
  grounded() { return !this.fits(this.piece.type, this.piece.r, this.piece.x, this.piece.y - 1); }
  spawnPosition(type) {
    const { width, height } = this.rules;
    return { type, r: 0, x: Math.floor((width - SHAPES[type].n) / 2), y: height - (type === 'I' ? 2 : 1) };
  }

  /* ---- undo ---- */
  snapshot() {
    const p = this.piece;
    return JSON.stringify({
      board: this.board, links: this.links, queue: this.queue, rng: this.rngState, hold: this.holdType,
      current: p ? p.type : null, stats: this.stats, pending: this.pending, holeCol: this.holeCol,
      created: this.garbageCreated, time: this.time,
    });
  }
  restore(json) {
    const s = JSON.parse(json);
    this.board = s.board; this.links = s.links; this.queue = s.queue; this.rngState = s.rng; this.holdType = s.hold;
    this.stats = s.stats; this.holeCol = s.holeCol; this.garbageCreated = s.created;
    this.pending = s.pending.map((g) => ({ ...g, at: g.at - s.time + this.time }));
    this.over = false; this.won = false; this.spawnWait = 0;
    this.place(s.current);
    this.pieceStart = this.snapshot();
  }
  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.pieceStart);
    this.restore(this.undoStack.pop());
  }
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.pieceStart);
    this.restore(this.redoStack.pop());
  }

  /* ---- spawning ---- */
  place(type) {
    const p = this.spawnPosition(type);
    Object.assign(p, { lockTime: 0, resets: 0, lowest: p.y, gravity: 0, spunKick: -1, rotated: false, keys: 0 });
    this.piece = p;
    this.holdUsed = false;
  }

  spawn() {
    this.fill();
    let type = this.queue.shift();
    this.fill();
    if (!type && this.holdType) { type = this.holdType; this.holdType = null; } // finite queue: play the held piece
    if (!type) { this.piece = null; this.over = true; this.emit('finish'); return; }
    this.place(type);
    this.pieceStart = this.snapshot();
    this.enter();
  }

  enter() { // IHS / IRS, block-out check, first gravity row
    const h = this.handling;
    const wantsHold = (h.ihs === 'hold' && this.held.has('hold')) || (h.ihs === 'tap' && this.buffered.hold);
    let rot = 0;
    if (h.irs === 'hold') rot = this.held.has('cw') ? 1 : this.held.has('ccw') ? 3 : this.held.has('r180') ? 2 : 0;
    else if (h.irs === 'tap') rot = this.buffered.rotate;
    this.buffered = { rotate: 0, hold: false };
    if (wantsHold && this.rules.hold && !this.holdUsed) this.swapHold();
    const p = this.piece;
    if (rot && (rot !== 2 || this.rules.allow180) && this.fits(p.type, rot, p.x, p.y)) p.r = rot;
    if (!this.fits(p.type, p.r, p.x, p.y)) {
      let y = p.y;
      while (this.clearedLast && y < this.rows - 4 && !this.fits(p.type, p.r, p.x, y)) y++; // clutch clear
      if (this.fits(p.type, p.r, p.x, y)) p.y = p.lowest = y;
      else return this.topOut();
    }
    if (this.fits(p.type, p.r, p.x, p.y - 1)) p.y = p.lowest = p.y - 1;
    this.dcdLeft = this.handling.dcd;
    this.emit('spawn');
  }

  topOut() {
    this.emit('topout');
    if (this.rules.topOut === 'reset') {
      for (const row of this.board) row.fill(null);
      this.pending = [];
      this.stats.combo = -1;
      this.stats.b2b = -1;
      if (this.rules.cheeseHeight > 0) this.refillCheese();
      this.place(this.piece.type);
      this.piece.y--;
    } else {
      this.over = true;
    }
  }

  swapHold() {
    if (!this.holdType && !this.queue.length) return false;
    const current = this.piece.type;
    let next = this.holdType;
    if (!next) { next = this.queue.shift(); this.fill(); }
    this.holdType = current;
    const keys = this.piece.keys;
    this.place(next);
    this.piece.keys = keys;
    this.holdUsed = !this.rules.infiniteHold;
    this.stats.holds++;
    return true;
  }

  hold() {
    if (!this.rules.hold || this.holdUsed || !this.piece) return;
    if (!this.swapHold()) return;
    this.piece.keys = 0;
    this.enter();
    this.emit('hold');
  }

  /* ---- movement ---- */
  moved(rotated) {
    const p = this.piece;
    p.rotated = rotated;
    if (p.y < p.lowest) { p.lowest = p.y; p.resets = 0; p.lockTime = 0; }
    const limit = this.rules.infiniteLock ? Infinity : this.rules.lockResets;
    if ((p.lockTime > 0 || this.grounded()) && p.resets < limit) { p.lockTime = 0; p.resets++; }
  }

  shift(dx) {
    const p = this.piece;
    if (!p || !this.fits(p.type, p.r, p.x + dx, p.y)) return false;
    p.x += dx;
    this.moved(false);
    return true;
  }

  rotate(d) {
    const p = this.piece;
    if (!p || (d === 2 && !this.rules.allow180)) return false;
    const to = (p.r + d) % 4;
    const kicks = kicksFor(this.rules.rotation, p.type, p.r, to);
    for (let i = 0; i < kicks.length; i++) {
      const [kx, ky] = kicks[i];
      if (this.fits(p.type, to, p.x + kx, p.y + ky)) {
        p.r = to; p.x += kx; p.y += ky;
        p.spunKick = d === 2 ? 0 : i;
        this.moved(true);
        if (this.handling.dcd) this.dcdLeft = this.handling.dcd;
        this.emit(this.detectSpin() ? 'spinrotate' : 'rotate');
        return true;
      }
    }
    return false;
  }

  fall(cells) {
    const p = this.piece;
    let n = 0;
    while (n < cells && this.fits(p.type, p.r, p.x, p.y - 1)) { p.y--; n++; }
    if (n) {
      p.rotated = false;
      if (p.y < p.lowest) { p.lowest = p.y; p.resets = 0; p.lockTime = 0; }
    }
    return n;
  }

  detectSpin() { // null | 'mini' | 'full'
    const p = this.piece, mode = this.rules.spins;
    if (mode === 'none' || !p.rotated) return null;
    const immobile = () => !this.fits(p.type, p.r, p.x - 1, p.y) && !this.fits(p.type, p.r, p.x + 1, p.y) &&
      !this.fits(p.type, p.r, p.x, p.y - 1) && !this.fits(p.type, p.r, p.x, p.y + 1);
    if (p.type === 'T') {
      const c = (x, y) => this.filled(p.x + x, p.y + y);
      const corners = [c(0, 2), c(2, 2), c(2, 0), c(0, 0)]; // clockwise from top-left
      if (corners.filter(Boolean).length >= 3) {
        const front = corners[p.r] && corners[(p.r + 1) % 4];
        return front || p.spunKick === 4 ? 'full' : 'mini';
      }
      return (mode === 'allmini+' || mode === 'allspin') && immobile() ? 'mini' : null;
    }
    if ((mode === 'allmini' || mode === 'allmini+' || mode === 'allspin') && immobile())
      return mode === 'allspin' ? 'full' : 'mini';
    return null;
  }

  hardDrop() {
    if (!this.piece) return;
    if (this.handling.safeLock && this.time - this.lastAutoLock < 100) return;
    const n = this.fall(this.rows);
    this.stats.score += 2 * n;
    this.lock(true, n);
  }

  /* ---- locking, clearing, attack ---- */
  finesseFaults() {
    const p = this.piece;
    const spawn = this.spawnPosition(p.type);
    // tucks and spins are not judged: only placements a straight drop can reach
    let y = spawn.y;
    if (!this.fits(p.type, p.r, p.x, y)) return 0;
    while (this.fits(p.type, p.r, p.x, y - 1)) y--;
    if (y !== p.y) return 0;
    const best = finesseTable(p.type, this.rules.width, this.rules.allow180).get(shapeKey(p.type, p.r, p.x));
    return best === undefined ? 0 : Math.max(0, p.keys - best);
  }

  lock(byPlayer, drop = 0) {
    const p = this.piece;
    const spin = this.detectSpin();
    const faults = this.finesseFaults();
    if (faults && this.handling.finesseRetry) {
      this.stats.finesse += faults;
      this.emit('fault', { faults });
      this.place(p.type);
      this.piece.y--;
      return;
    }
    if (!byPlayer) this.lastAutoLock = this.time;
    this.undoStack.push(this.pieceStart);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    if (faults) { this.stats.finesse += faults; this.emit('fault', { faults }); }

    const cells = this.cellsOf();
    for (const [x, y] of cells) {
      this.board[y][x] = p.type;
      this.links[y][x] = cells.some(([cx, cy]) => cx === x && cy === y + 1);
    }
    this.stats.pieces++;
    this.piece = null;
    const lockOut = cells.every(([, y]) => y >= this.rules.height);

    const full = [];
    for (let y = 0; y < this.rows; y++) if (this.board[y].every((c) => c !== null)) full.push(y);
    const lines = full.length;
    const garbageLines = full.filter((y) => this.board[y].includes(GARBAGE)).length;
    for (let i = full.length - 1; i >= 0; i--) {
      const y = full[i];
      // a piece split by the clear stays joined only if it ran through the cleared row
      if (y > 0) this.links[y - 1] = this.links[y - 1].map((linked, x) => linked && this.links[y][x]);
      this.links.splice(y, 1);
      this.links.push(new Array(this.rules.width).fill(false));
      this.board.splice(full[i], 1);
      this.board.push(new Array(this.rules.width).fill(null));
    }
    this.clearedLast = lines > 0;
    this.emit('lock', { cells, piece: p.type, drop, rows: full });
    this.resolve(p.type, lines, spin, garbageLines, full);

    if (lockOut && !lines) { this.piece = p; this.topOut(); if (this.over) return; this.piece = null; }
    if (!lines || !this.rules.garbageBlocking) this.receive();
    if (this.rules.cheeseHeight > 0 || this.rules.goal === 'cheese') { if (!lines) this.refillCheese(); }
    if (this.rules.goal === 'pc' && this.stackHeight() > 4 - (this.stats.lines % 4)) {
      for (const row of this.board) row.fill(null);
      this.stats.lines -= this.stats.lines % 4;
      this.stats.combo = -1;
      this.emit('pcfail');
    }
    this.checkGoal(lines, spin, p.type);
    if (this.over) return;

    this.spawnWait = lines ? this.rules.lineAre : this.rules.are;
    if (this.spawnWait <= 0) this.spawn();
  }

  stackHeight() {
    for (let y = this.rows - 1; y >= 0; y--) if (this.board[y].some((c) => c !== null)) return y + 1;
    return 0;
  }

  attackFor(type, lines, spin, perfect) {
    const s = this.stats, r = this.rules;
    const jstris = r.attackTable === 'jstris';
    let base;
    if (spin === 'full') base = [0, 2, 4, 6, 7][Math.min(lines, 4)];
    else if (spin === 'mini') base = (jstris ? [0, 0, 4, 6, 7] : [0, 0, 1, 2, 4])[Math.min(lines, 4)];
    else base = (jstris ? [0, 0, 1, 2, 4, 6] : [0, 0, 1, 2, 4, 5])[Math.min(lines, 5)];

    const difficult = lines >= 4 || !!spin;
    let surge = 0, bonus = 0;
    if (difficult) {
      s.b2b++;
      if (s.b2b > 0) {
        if (jstris || r.b2bMode === 'charging') bonus = 1;
        else bonus = s.b2b >= 67 ? 5 : s.b2b >= 24 ? 4 : s.b2b >= 8 ? 3 : s.b2b >= 3 ? 2 : 1;
        if (jstris && spin === 'mini' && lines === 1) bonus = 0;
      }
    } else if (!perfect) {
      if (!jstris && r.b2bMode === 'charging' && s.b2b >= 4) surge = s.b2b;
      s.b2b = -1;
    }
    s.maxB2b = Math.max(s.maxB2b, s.b2b);

    let attack;
    const c = s.combo;
    if (jstris) attack = base + bonus + [0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5][Math.min(c, 12)];
    else {
      const raw = base + bonus;
      attack = raw > 0 ? Math.floor(raw * (1 + 0.25 * c)) : c >= 2 ? Math.floor(Math.log(1 + 1.25 * c)) : 0;
    }
    if (perfect) attack += r.allClearGarbage;
    return { attack, surge };
  }

  resolve(type, lines, spin, garbageLines, rows) {
    const s = this.stats;
    if (!lines) {
      s.combo = -1;
      if (spin) { s.score += spin === 'mini' ? 100 : 400; this.emit('clear', { lines: 0, spin, piece: type }); }
      return;
    }
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    const perfect = this.board.every((row) => row.every((c) => c === null));
    const b2bBefore = s.b2b;
    const { attack, surge } = this.attackFor(type, lines, spin, perfect);
    s.lines += lines;
    s.garbageCleared += garbageLines;
    if (perfect) s.perfectClears++;
    if (type === 'T' && spin === 'full' && lines === 2) s.tsd++;
    const name = (spin ? (spin === 'mini' ? 'm' : '') + type + 'S' : 'N') + lines;
    s.clears[name] = (s.clears[name] || 0) + 1;

    let score = spin === 'full' ? [400, 800, 1200, 1600, 1600][Math.min(lines, 4)]
      : spin === 'mini' ? [100, 200, 1200, 1600, 1600][Math.min(lines, 4)]
      : [0, 100, 300, 500, 800, 1600][Math.min(lines, 5)];
    if (s.b2b > 0 && b2bBefore >= 0) score *= 1.5;
    score += 50 * s.combo;
    if (perfect) score += 3000;
    s.score += Math.floor(score * this.level());

    const total = attack + surge;
    s.attack += total;
    this.emit('clear', { lines, spin, piece: type, combo: s.combo, b2b: s.b2b, perfect, attack: total, surge, rows });

    // surge leaves in three packets, remainder in the first ones
    const packets = [attack];
    for (let i = 0; i < 3 && surge; i++) packets.push(Math.floor(surge / 3) + (i < surge % 3 ? 1 : 0));
    for (const n of packets) this.send(n);
  }

  send(n) {
    if (n <= 0) return;
    const r = this.rules;
    if (r.countering) {
      const boost = r.openerPhase && this.stats.pieces <= 14 &&
        this.stats.sent < this.pending.reduce((a, g) => a + g.lines, 0) ? 2 : 1;
      let power = n * boost;
      while (power > 0 && this.pending.length) {
        const g = this.pending[0];
        const used = Math.min(power, g.lines);
        g.lines -= used; power -= used;
        if (!g.lines) this.pending.shift();
      }
      n = Math.floor(power / boost);
    }
    if (n <= 0) return;
    this.stats.sent += n;
    if (r.backfire > 0) {
      const back = Math.floor(n * r.backfire + 1e-9);
      if (back > 0) this.queueGarbage(back);
    }
  }

  /* ---- garbage ---- */
  nextHole(change) {
    const w = this.rules.width;
    if (this.holeCol === null) this.holeCol = Math.floor(this.random() * w);
    else if (this.random() * 100 < change) {
      let c = Math.floor(this.random() * (w - 1));
      if (c >= this.holeCol) c++;
      this.holeCol = c;
    }
    return this.holeCol;
  }

  queueGarbage(lines, delay = this.rules.garbageDelay) {
    this.pending.push({ lines, at: this.time + delay, col: this.nextHole(this.rules.messyChange) });
  }

  addRow(col) {
    const w = this.rules.width;
    const row = new Array(w).fill(GARBAGE);
    row[col] = null;
    for (let i = 1; i < this.rules.garbageHoles; i++) row[Math.floor(this.random() * w)] = null;
    this.board.unshift(row);
    this.board.pop();
    this.links.unshift(new Array(w).fill(false));
    this.links.pop();
    this.garbageCreated++;
    if (this.piece && !this.fits(this.piece.type, this.piece.r, this.piece.x, this.piece.y)) this.piece.y++;
  }

  addLines(lines, col) {
    for (let i = 0; i < lines; i++) {
      if (i > 0 && this.random() * 100 < this.rules.messyWithin) col = this.nextHole(100);
      this.addRow(col);
    }
    this.stats.received += lines;
    this.emit('garbage', { lines });
  }

  receive() {
    let room = this.rules.garbageCap || Infinity;
    while (room > 0 && this.pending.length && this.pending[0].at <= this.time) {
      const g = this.pending[0];
      const n = Math.min(room, g.lines);
      this.addLines(n, g.col);
      g.lines -= n; room -= n;
      if (!g.lines) this.pending.shift();
    }
  }

  /* For boards filled in by hand: join vertically adjacent cells of one color. */
  link() {
    this.links = this.board.map((row, y) => row.map((c, x) => !!c && !!this.board[y + 1] && this.board[y + 1][x] === c));
  }

  joined(x, y) {
    return this.links[y][x] && !!this.board[y + 1] && this.board[y + 1][x] === this.board[y][x];
  }

  garbageRows() { return this.board.filter((row) => row.includes(GARBAGE)).length; }

  refillCheese() {
    const r = this.rules;
    let target = r.cheeseHeight || 9;
    let have = this.garbageRows();
    while (have < target && !(r.goal === 'cheese' && r.goalValue && this.garbageCreated >= r.goalValue)) {
      this.addRow(this.nextHole(r.messyChange));
      have++;
    }
  }

  level() {
    return this.rules.goal === 'marathon' ? 1 + Math.floor((this.stats.lines) / 10) : 1;
  }

  currentGravity() { // cells per frame at 60 fps
    const r = this.rules;
    if (r.goal === 'marathon') {
      const l = Math.min(this.level(), 20) - 1;
      return Math.min(20, 1 / (60 * Math.pow(0.8 - l * 0.007, l)));
    }
    return Math.min(20, r.gravity + r.gravityIncrease * Math.max(0, this.time / 1000 - r.gravityMargin));
  }

  checkGoal() {
    const r = this.rules, s = this.stats;
    let done = false;
    if (r.goal === 'lines' || r.goal === 'marathon') done = r.goalValue > 0 && s.lines >= r.goalValue;
    else if (r.goal === 'cheese') done = r.goalValue > 0 && this.garbageCreated >= r.goalValue && this.garbageRows() === 0;
    else if (r.goal === 'map') done = this.garbageRows() === 0;
    else if (r.goal === 'tspins') done = s.tsd >= r.goalValue;
    else if (r.goal === 'tsd') {
      // any clear other than a T-spin double ends the run
      const bad = s.lines !== s.tsd * 2;
      done = s.tsd >= r.goalValue;
      if (bad) { this.over = true; this.emit('finish'); }
    }
    if (done && !this.over) { this.over = true; this.won = true; this.emit('finish'); }
  }

  /* ---- input ---- */
  press(action) {
    if (this.over) return;
    this.held.add(action);
    const h = this.handling;
    const counts = ['left', 'right', 'cw', 'ccw', 'r180'].includes(action);
    if (counts || action === 'hold' || action === 'hard' || action === 'soft') this.stats.keys++;
    if (action === 'left' || action === 'right') {
      this.dir = action === 'left' ? -1 : 1;
      this.dasTime = 0; this.arrTime = 0;
    }
    if (!this.piece) { // entry delay: buffer IRS/IHS
      if (action === 'cw') this.buffered.rotate = 1;
      if (action === 'ccw') this.buffered.rotate = 3;
      if (action === 'r180') this.buffered.rotate = 2;
      if (action === 'hold') this.buffered.hold = true;
      return;
    }
    if (counts) this.piece.keys++;
    if (action === 'left' || action === 'right') { if (this.shift(this.dir)) this.emit('move'); }
    else if (action === 'cw') this.rotate(1);
    else if (action === 'ccw') this.rotate(3);
    else if (action === 'r180') this.rotate(2);
    else if (action === 'hold') this.hold();
    else if (action === 'hard') this.hardDrop();
    else if (action === 'soft' && h.sdf > 40) this.stats.score += this.fall(this.rows);
  }

  release(action) {
    this.held.delete(action);
    if (action === 'left' || action === 'right') {
      const other = action === 'left' ? 'right' : 'left';
      const released = action === 'left' ? -1 : 1;
      if (this.dir === released) {
        this.dir = this.held.has(other) ? -released : 0;
        if (this.handling.cancelDas || !this.dir) { this.dasTime = 0; this.arrTime = 0; }
      }
    }
  }

  releaseAll() { this.held.clear(); this.dir = 0; this.dasTime = 0; }

  autoShift(dt) {
    const h = this.handling;
    if (!this.dir) return;
    const was = this.dasTime;
    this.dasTime += dt;
    if (this.dasTime < h.das || !this.piece) return;
    if (this.dcdLeft > 0) { this.dcdLeft -= dt; return; }
    if (h.arr <= 0) { while (this.shift(this.dir)); return; }
    if (was < h.das) { this.shift(this.dir); this.arrTime = 0; return; }
    this.arrTime += dt;
    while (this.arrTime >= h.arr) { this.arrTime -= h.arr; this.shift(this.dir); }
  }

  softDrop(dt) {
    if (!this.piece || !this.held.has('soft')) return;
    const h = this.handling, p = this.piece;
    if (h.sdf > 40) { this.stats.score += this.fall(this.rows); return; }
    p.gravity += Math.max(this.currentGravity(), 1 / 60) * h.sdf * dt * 0.06;
    const n = Math.floor(p.gravity);
    p.gravity -= n;
    this.stats.score += this.fall(n);
  }

  /* ---- time ---- */
  update(ms) {
    while (ms > 0 && !this.over) {
      const dt = Math.min(1, ms);
      ms -= dt;
      this.step(dt);
    }
  }

  step(dt) {
    const r = this.rules;
    this.time += dt;
    if (r.goal === 'time' && this.time >= r.goalValue * 1000) {
      this.time = r.goalValue * 1000;
      this.over = this.won = true;
      this.emit('finish');
      return;
    }
    if (r.timerInterval > 0) {
      this.timerAcc += dt;
      if (this.timerAcc >= r.timerInterval * 1000) {
        this.timerAcc -= r.timerInterval * 1000;
        if (r.timerDirect) this.addLines(r.timerLines, this.nextHole(r.messyChange));
        else this.queueGarbage(r.timerLines);
      }
    }
    if (!this.piece) {
      this.autoShift(dt);
      this.spawnWait -= dt;
      if (this.spawnWait <= 0) this.spawn();
      return;
    }
    if (this.handling.preferSoftDrop) { this.softDrop(dt); this.autoShift(dt); }
    else { this.autoShift(dt); this.softDrop(dt); }

    const p = this.piece;
    const g = this.currentGravity();
    if (g > 0 && !this.held.has('soft')) {
      p.gravity += g * dt * 0.06;
      const n = g >= 20 ? this.rows : Math.floor(p.gravity);
      if (n) { p.gravity -= Math.floor(p.gravity); this.fall(n); }
    }
    if (this.grounded()) {
      p.lockTime += dt;
      const exhausted = !r.infiniteLock && p.resets >= r.lockResets;
      if (r.lockDelay > 0 && (p.lockTime >= r.lockDelay || exhausted)) this.lock(false);
    }
  }
}

const api = { Game, TYPES, ROT, SHAPES, GARBAGE, BUFFER, DEFAULT_RULES, DEFAULT_HANDLING, kicksFor, finesseTable, shapeKey };
if (typeof module !== 'undefined') module.exports = api;
else root.Tetro = api;
})(typeof window !== 'undefined' ? window : globalThis);
