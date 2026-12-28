'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/engine.js');
const F = require('../src/fourwide.js');

const cellCount = (b) => b.reduce((n, row) => n + row.toString(2).replace(/0/g, '').length, 0);

test('single-line clears keep the residual size', () => {
  for (const t of T.TYPES) for (const p of F.placements([7], t)) assert.strictEqual(cellCount(p.next), 3 + 4 - 4 * p.lines);
  assert.ok(F.placements([7], 'I').length, 'I fills the gap');
  assert.strictEqual(F.placements([], 'O').length, 0, 'nothing to clear on an empty well');
});

test('residual shapes have the requested size', () => {
  for (const n of [3, 6]) {
    const list = F.residuals(n);
    assert.ok(list.length > 3, `${n}: ${list.length}`);
    assert.ok(list.every((b) => cellCount(b) === n));
  }
});

test('the best line really can be played in the engine', () => {
  let seed = 5;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let n = 0; n < 40; n++) {
    const cells = n % 2 ? 6 : 3, s = F.start(cells, 5, random);
    const first = F.analyze(s.board, s.queue.slice(0, 6));
    assert.strictEqual(first.max, first.need, 'starts workable');
    const g = new T.Game({ width: 4, gravity: 0, lockDelay: 0, customQueue: s.queue.join(''), topOut: 'end' }, {}, n + 1);
    s.board.forEach((row, y) => { for (let x = 0; x < 4; x++) if ((row >> x) & 1) g.board[y][x] = 'G'; });
    for (let step = 0; step < 6; step++) {
      const board = g.board.map((r) => r.reduce((m, c, x) => m | (c ? 1 << x : 0), 0));
      const a = F.analyze(board, [g.piece.type, ...g.queue.slice(0, 5)], g.holdType, g.holdUsed);
      const m = a.moves[0];
      assert.ok(m, `move ${step} of game ${n}`);
      if (m.hold) g.hold();
      assert.strictEqual(g.piece.type, m.type);
      // find the rotation and position matching the suggested cells, then lock there
      let placed = false;
      for (let r = 0; r < 4 && !placed; r++) for (let x = -3; x < 4 && !placed; x++) for (let y = -3; y < 6 && !placed; y++) {
        const at = T.ROT[m.type][r].map(([cx, cy]) => [cx + x, cy + y]);
        if (at.some(([cx, cy]) => cx < 0 || cx > 3 || cy < 0) || F.keyOf(at) !== m.key) continue;
        Object.assign(g.piece, { r, x, y });
        g.lock(true);
        placed = true;
      }
      assert.ok(placed);
      assert.strictEqual(g.stats.combo, step, 'combo unbroken');
    }
  }
});
