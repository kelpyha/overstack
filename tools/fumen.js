'use strict';
// Decoder for fumen v115 codes. Returns [{rows: top-first cell strings, comment}].
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const CELL = ['.', 'I', 'L', 'O', 'Z', 'T', 'J', 'S', 'G'];
const PIECE = [null, 'I', 'L', 'O', 'Z', 'T', 'J', 'S'];
const BASE = {
  I: [[0, 0], [-1, 0], [1, 0], [2, 0]], T: [[0, 0], [-1, 0], [1, 0], [0, 1]], O: [[0, 0], [1, 0], [0, 1], [1, 1]],
  L: [[0, 0], [-1, 0], [1, 0], [1, 1]], J: [[0, 0], [-1, 0], [1, 0], [-1, 1]], S: [[0, 0], [-1, 0], [0, 1], [1, 1]],
  Z: [[0, 0], [1, 0], [0, 1], [-1, 1]],
};

function decode(code, maxPages = 60) {
  const data = code.replace(/^.*?[vmd]115@/, '').replace(/[?\s]/g, '');
  let pos = 0;
  const poll = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = B64.indexOf(data[pos++]);
      if (d < 0) throw new Error('bad fumen');
      v += d * 64 ** i;
    }
    return v;
  };
  let field = new Array(240).fill(0); // 23 rows top-first, then the garbage row
  const pages = [];
  let repeat = 0, comment = '';
  while (pos < data.length && pages.length < maxPages) {
    if (repeat > 0) repeat--;
    else {
      let i = 0;
      const next = field.slice();
      while (i < 240) {
        const v = poll(2), diff = Math.floor(v / 240) - 8, len = (v % 240) + 1;
        for (let k = 0; k < len; k++, i++) next[i] += diff;
        if (diff === 0 && len === 240) repeat = poll(1);
      }
      field = next;
    }
    let a = poll(3);
    const take = (m) => { const r = a % m; a = Math.floor(a / m); return r; };
    const piece = take(8), rot = take(4), loc = take(240);
    const rise = take(2), mirror = take(2);
    take(2); // colorize
    const hasComment = take(2), lock = !take(2);
    if (hasComment) {
      const len = poll(2);
      let s = '';
      for (let i = 0; i < len; i += 4) {
        let v = poll(5);
        for (let k = 0; k < 4; k++) { s += String.fromCharCode(32 + (v % 96)); v = Math.floor(v / 96); }
      }
      comment = s.slice(0, len);
    }

    const shown = field.slice();
    let placed = [];
    const type = PIECE[piece];
    if (type) {
      let x = loc % 10, y = 22 - Math.floor(loc / 10);
      const [rev, right, spawn, left] = [0, 1, 2, 3].map((n) => rot === n);
      if (type === 'O' && left) { x++; y--; }
      else if (type === 'O' && rev) x++;
      else if (type === 'O' && spawn) y--;
      else if (type === 'I' && rev) x++;
      else if (type === 'I' && left) y--;
      else if (type === 'S' && spawn) y--;
      else if (type === 'S' && right) x--;
      else if (type === 'Z' && spawn) y--;
      else if (type === 'Z' && left) x++;
      placed = BASE[type].map(([cx, cy]) => {
        const [dx, dy] = spawn ? [cx, cy] : right ? [cy, -cx] : rev ? [-cx, -cy] : [-cy, cx];
        return (22 - (y + dy)) * 10 + x + dx;
      }).filter((i) => i >= 0 && i < 230);
      for (const i of placed) shown[i] = piece;
    }

    let text = comment;
    try {
      text = text.replace(/%u([0-9A-Fa-f]{4})|%([0-9A-Fa-f]{2})/g, (_, u, h) => String.fromCharCode(parseInt(u || h, 16)));
    } catch (e) { /* keep raw */ }
    const rows = [];
    for (let r = 0; r < 23; r++) rows.push(shown.slice(r * 10, r * 10 + 10).map((c) => CELL[c] || '.').join(''));
    while (rows.length > 1 && rows[0] === '..........') rows.shift();
    pages.push({ rows, comment: text });

    if (lock) {
      for (const i of placed) field[i] = piece;
      const kept = [];
      for (let r = 0; r < 23; r++) {
        const row = field.slice(r * 10, r * 10 + 10);
        if (row.some((c) => c === 0)) kept.push(...row);
      }
      field = [...new Array(230 - kept.length).fill(0), ...kept, ...field.slice(230)];
      if (rise) field = [...field.slice(10), ...new Array(10).fill(0)];
      if (mirror) for (let r = 0; r < 23; r++) field.splice(r * 10, 10, ...field.slice(r * 10, r * 10 + 10).reverse());
    }
  }
  return pages;
}
module.exports = { decode };
