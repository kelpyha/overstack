'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/engine.js');
const S = require('../src/solver.js');

const empty = () => new Array(S.ROWS).fill(0);

test('reach respects overhangs', () => {
  const b = empty();
  b[1] = 0b11; // a ledge over columns 0-1
  assert.ok(!S.reach(b, 'O', [[5, 3], [6, 3], [5, 4], [6, 4]]), 'floating is not a resting place');
  assert.ok(S.reach(b, 'O', [[0, 2], [1, 2], [0, 3], [1, 3]]));
});

test('queue solver uses hold and reports impossible queues', () => {
  const o = (x, y) => ({ t: 'O', cells: [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]] });
  const targets = [o(0, 0), o(0, 2)];
  assert.deepStrictEqual(S.findOrder(empty(), targets), [0, 1]);
  assert.strictEqual(S.solveQueue(empty(), targets, ['T', 'O', 'O']).length, 2);
  assert.strictEqual(S.solveQueue(empty(), targets, ['T', 'S', 'O']), null);
});

test('generated T-spin puzzles can be solved in the real engine', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const spins = 1 + (seed % 3), p = S.generate({ spins, fillers: 2 + (seed % 4), seed });
    assert.ok(p, 'seed ' + seed);
    assert.ok(S.verify(p.board, p.moves), 'seed ' + seed);
    assert.strictEqual(p.queue.length, p.moves.length);
    const g = new T.Game({ finiteQueue: true, customQueue: p.queue.join(''), gravity: 0, lockDelay: 0, goal: 'tspins', goalValue: spins, topOut: 'end' }, {}, 1);
    for (let y = 0; y < p.board.length; y++) for (let x = 0; x < 10; x++) if ((p.board[y] >> x) & 1) g.board[y][x] = 'G';
    for (const m of p.moves) {
      if (g.piece.type !== m.t) g.hold();
      assert.strictEqual(g.piece.type, m.t, 'hold order, seed ' + seed);
      const at = S.reach(g.board.slice(0, S.ROWS).map((r) => r.reduce((n, c, x) => n | (c ? 1 << x : 0), 0)), m.t, m.cells, m.spin);
      // put the piece where the path ends, as a rotation when it is the T-spin
      Object.assign(g.piece, { r: at.r, x: at.x, y: at.y, rotated: m.spin, spunKick: 4 });
      g.lock(true);
    }
    assert.ok(g.won, 'seed ' + seed);
  }
});

test('finite queue ends the game once the hold is used up', () => {
  const g = new T.Game({ finiteQueue: true, customQueue: 'IO', gravity: 0 }, {}, 1);
  g.hold();
  assert.strictEqual(g.piece.type, 'O');
  g.press('hard');
  assert.strictEqual(g.piece.type, 'I');
  g.press('hard');
  assert.ok(g.over);
  g.undo();
  assert.ok(!g.over && g.piece.type === 'I');
});
