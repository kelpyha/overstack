'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/engine.js');

const rules = { gravity: 0, topOut: 'end' };
const make = (r = {}, h = {}) => new T.Game({ ...rules, ...r }, h, 1);
// rows are given top-first; '#' filled, '.' empty
function setBoard(g, rows) {
  for (const row of g.board) row.fill(null);
  rows.slice().reverse().forEach((s, y) => [...s].forEach((c, x) => { if (c !== '.') g.board[y][x] = 'G'; }));
}
function use(g, type, r = 0, x, y) {
  g.place(type);
  Object.assign(g.piece, { r, x: x ?? g.piece.x, y: y ?? g.piece.y });
}
const tap = (g, a) => { g.press(a); g.release(a); };

test('7-bag deals every piece once per bag', () => {
  const g = make();
  const seq = [g.piece.type];
  while (seq.length < 14) { seq.push(g.queue.shift()); g.fill(); }
  assert.strictEqual(new Set(seq.slice(0, 7)).size, 7);
  assert.strictEqual(new Set(seq.slice(7)).size, 7);
});

test('four clockwise rotations return to spawn', () => {
  for (const t of T.TYPES) {
    const g = make(); use(g, t);
    const before = JSON.stringify(g.cellsOf());
    for (let i = 0; i < 4; i++) assert.ok(g.rotate(1));
    assert.strictEqual(JSON.stringify(g.cellsOf()), before, t);
  }
});

test('kick tables mirror left to right', () => {
  const flip = { 0: 0, 1: 3, 2: 2, 3: 1 };
  const check = (system, type) => {
    for (let a = 0; a < 4; a++) for (const d of [1, 2, 3]) {
      const b = (a + d) % 4;
      const k = T.kicksFor(system, type, a, b), m = T.kicksFor(system, type, flip[a], flip[b]);
      const norm = (l) => l.map(([x, y]) => `${x + 0},${y}`).sort().join(' ');
      assert.strictEqual(norm(m), norm(k.map(([x, y]) => [-x + 0, y])), `${system} ${type} ${a}${b}`);
    }
  };
  check('srs+', 'I');
  for (const t of 'TSZJL') check('srs', t);
});

test('T-spin double: detected, sends 4, clears 2', () => {
  const g = make();
  setBoard(g, [
    '##........',
    '#...######',
    '##.#######',
    '#########.',
  ]);
  use(g, 'T', 1, 1, 1);
  assert.ok(g.rotate(1));
  assert.strictEqual(g.detectSpin(), 'full');
  tap(g, 'hard');
  assert.strictEqual(g.stats.tsd, 1);
  assert.strictEqual(g.stats.attack, 4);
});

test('T-spin triple through the fifth SRS kick', () => {
  const g = make({ rotation: 'srs' });
  setBoard(g, [
    '##........',
    '#.........',
    '#.########',
    '#..#######',
    '#.########',
  ]);
  use(g, 'T', 0, 1, 2);
  assert.ok(g.rotate(1));
  assert.strictEqual(g.detectSpin(), 'full');
  tap(g, 'hard');
  assert.strictEqual(g.stats.lines, 3);
  assert.strictEqual(g.stats.attack, 6);
});

test('quad attack, back-to-back and all clear', () => {
  const g = make({ attackTable: 'jstris', allClearGarbage: 10 });
  for (const expected of [4 + 10, 4 + 1 + 10]) { // second: +1 B2B, combo restarts after a gap
    setBoard(g, Array(4).fill('#########.'));
    use(g, 'I', 1, 7);
    const before = g.stats.attack;
    tap(g, 'hard');
    assert.strictEqual(g.stats.attack - before, expected);
    g.stats.combo = -1;
  }
});

test('surge releases when a long back-to-back chain breaks', () => {
  const g = make();
  g.stats.b2b = 6;
  assert.strictEqual(g.attackFor('L', 1, null, false).surge, 6);
  assert.strictEqual(g.stats.b2b, -1);
});

test('TETR combo multiplier', () => {
  const g = make();
  g.stats.combo = 4;
  assert.strictEqual(g.attackFor('L', 2, null, false).attack, 2);
  g.stats.combo = 2;
  assert.strictEqual(g.attackFor('L', 1, null, false).attack, 1);
});

test('backfire queues garbage that arrives after the delay', () => {
  const g = make({ backfire: 2, garbageDelay: 100 });
  g.send(3);
  assert.strictEqual(g.pending[0].lines, 6);
  g.receive();
  assert.strictEqual(g.garbageRows(), 0);
  g.update(101); g.receive();
  assert.strictEqual(g.garbageRows(), 6);
});

test('attack cancels incoming garbage first', () => {
  const g = make();
  g.queueGarbage(4);
  g.send(3);
  assert.strictEqual(g.pending[0].lines, 1);
  assert.strictEqual(g.stats.sent, 0);
});

test('cheese height is maintained and messiness moves the hole', () => {
  const g = make({ cheeseHeight: 5 });
  assert.strictEqual(g.garbageRows(), 5);
  for (let y = 1; y < 5; y++) assert.notStrictEqual(g.board[y].indexOf(null), g.board[y - 1].indexOf(null));
});

test('cheese race finishes after the requested lines', () => {
  const g = make({ goal: 'cheese', goalValue: 3 });
  assert.strictEqual(g.garbageRows(), 3);
});

test('DAS then ARR; ARR 0 goes to the wall', () => {
  const g = make({}, { das: 100, arr: 20, dcd: 0 });
  use(g, 'T');
  g.press('left');
  assert.strictEqual(g.piece.x, 2);
  g.update(99); assert.strictEqual(g.piece.x, 2);
  g.update(2); assert.strictEqual(g.piece.x, 1);
  g.update(20); assert.strictEqual(g.piece.x, 0);
  const h = make({}, { das: 100, arr: 0 });
  use(h, 'T'); h.press('right'); h.update(101);
  assert.strictEqual(h.piece.x, 7);
});

test('soft drop: instant and factor', () => {
  const g = make({}, { sdf: 41 });
  use(g, 'T'); g.press('soft');
  assert.ok(g.grounded());
  const h = make({ gravity: 0.02 }, { sdf: 20 });
  use(h, 'T'); const y = h.piece.y; h.press('soft'); h.update(505);
  assert.ok(y - h.piece.y >= 11 && y - h.piece.y <= 13, String(y - h.piece.y));
});

test('lock delay and the move reset limit', () => {
  const g = make({ lockDelay: 500, lockResets: 15 }, { sdf: 41 });
  use(g, 'T'); tap(g, 'soft');
  g.update(499); assert.strictEqual(g.stats.pieces, 0);
  g.update(2); assert.strictEqual(g.stats.pieces, 1);
  setBoard(g, []);
  use(g, 'O'); tap(g, 'soft');
  for (let i = 0; i < 15; i++) { g.update(400); tap(g, i % 2 ? 'left' : 'right'); }
  assert.strictEqual(g.stats.pieces, 1);
  g.update(501); assert.strictEqual(g.stats.pieces, 2);
});

test('safe lock ignores a hard drop right after an automatic lock', () => {
  const g = make({}, { sdf: 41 });
  tap(g, 'soft'); g.update(501);
  tap(g, 'hard'); assert.strictEqual(g.stats.pieces, 1);
  g.update(120); tap(g, 'hard'); assert.strictEqual(g.stats.pieces, 2);
});

test('hold once per piece, unless infinite', () => {
  const g = make();
  const first = g.piece.type;
  tap(g, 'hold'); assert.strictEqual(g.holdType, first);
  const held = g.holdType; tap(g, 'hold'); assert.strictEqual(g.holdType, held);
});

test('undo and redo restore board and queue', () => {
  const g = make();
  const before = JSON.stringify([g.board, g.queue, g.piece.type]);
  tap(g, 'hard');
  const after = JSON.stringify([g.board, g.queue, g.piece.type]);
  g.undo(); assert.strictEqual(JSON.stringify([g.board, g.queue, g.piece.type]), before);
  g.redo(); assert.strictEqual(JSON.stringify([g.board, g.queue, g.piece.type]), after);
});

test('finesse counts wasted taps only', () => {
  const g = make();
  use(g, 'O');
  for (let i = 0; i < 4; i++) tap(g, 'left'); // one DAS would do
  tap(g, 'hard');
  assert.strictEqual(g.stats.finesse, 3);
  use(g, 'T'); tap(g, 'right'); tap(g, 'hard');
  assert.strictEqual(g.stats.finesse, 3);
});

test('zen resets the board on top out instead of ending', () => {
  const g = make({ topOut: 'reset' });
  for (let i = 0; i < 60; i++) tap(g, 'hard');
  assert.ok(!g.over && g.piece);
  const h = make();
  for (let i = 0; i < 60; i++) tap(h, 'hard');
  assert.ok(h.over);
});

test('random play never throws or corrupts the board', () => {
  const actions = ['left', 'right', 'cw', 'ccw', 'r180', 'hold', 'hard', 'soft'];
  for (let seed = 1; seed <= 40; seed++) {
    let n = seed;
    const rnd = (k) => (n = (n * 48271) % 2147483647) % k;
    const g = new T.Game({
      width: 4 + rnd(13), height: 8 + rnd(20), topOut: rnd(2) ? 'reset' : 'end', gravity: rnd(3) * 0.5,
      backfire: rnd(3), cheeseHeight: rnd(6), timerInterval: rnd(3), timerDirect: !!rnd(2),
      are: rnd(2) * 100, lineAre: rnd(2) * 200,
    }, { arr: rnd(2) * 20, sdf: rnd(2) ? 41 : 6, finesseRetry: !rnd(4) }, seed);
    for (let i = 0; i < 1500 && !g.over; i++) {
      const a = actions[rnd(actions.length)];
      rnd(2) ? g.press(a) : g.release(a);
      g.update(rnd(60));
      if (!rnd(200)) g.undo();
      assert.strictEqual(g.board.length, g.rows);
      assert.ok(g.board.every((row) => row.length === g.rules.width));
    }
  }
});
