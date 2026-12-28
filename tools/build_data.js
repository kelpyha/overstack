'use strict';
// Turns the downloaded wiki cache into the offline manual and the opener drills.
// Usage: node tools/build_data.js <cache.json>
const fs = require('fs');
const path = require('path');
const S = require('../src/solver.js');
const T = require('../src/engine.js');
const { decode } = require('./fumen.js');

const cache = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = path.join(__dirname, '..', 'src');
const titles = Object.keys(cache.pages).sort((a, b) => a.localeCompare(b));
const lower = new Map(titles.map((t) => [t.toLowerCase(), t]));
const drills = [];
const seen = new Map();

function resolve(name) {
  let n = name.split('#')[0].replace(/_/g, ' ').trim();
  try { n = decodeURIComponent(n); } catch (e) { /* literal % */ }
  n = n.charAt(0).toUpperCase() + n.slice(1);
  for (let i = 0; i < 3; i++) n = cache.redirects[n] || n;
  return lower.get(n.toLowerCase()) || null;
}

/* ---------- boards ---------- */
function cellCode(raw) {
  const c = raw.trim();
  if (c === '') return '.';
  if (/^[IOTSZJL]$/i.test(c)) return c.toUpperCase();
  if (/^p$/i.test(c)) return 'P';
  let m = c.match(/^[SAN]([IOTSZJLG])$/i);
  if (m) return m[1].toUpperCase();
  m = c.match(/^-([IOTSZJLG])$/i) || c.match(/^([IOTSZJLG])-$/i);
  if (m) return m[1].toLowerCase() === 'g' ? 'G' : m[1].toLowerCase();
  if (/^[GQWKF]$/i.test(c)) return 'G';
  if (/^-+$/.test(c)) return '-';
  if (c === 'B' || c === 'X') return c === 'B' ? 'b' : 'x';
  return '.';
}

const SHAPE_KEYS = {};
const normalise = (cells) => {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => `${x - mx},${y - my}`).sort().join(';');
};
for (const t of T.TYPES) SHAPE_KEYS[t] = new Set(T.ROT[t].map(normalise));

/* Split a same-colored region into tetrominoes of that type. */
function split(t, cells) {
  if (!cells.length) return [];
  if (cells.length % 4 || cells.length > 12) return null;
  const [first, ...rest] = cells;
  for (let a = 0; a < rest.length; a++) for (let b = a + 1; b < rest.length; b++) for (let c = b + 1; c < rest.length; c++) {
    const piece = [first, rest[a], rest[b], rest[c]];
    if (!SHAPE_KEYS[t].has(normalise(piece))) continue;
    const more = split(t, rest.filter((_, i) => i !== a && i !== b && i !== c));
    if (more) return [piece, ...more];
  }
  return null;
}

function makeDrill(rows, page) {
  if (!rows.length || rows.some((r) => r.length !== 10)) return null;
  const grid = rows.slice().reverse(); // bottom first
  while (grid.length && !/[^.\-bx]/.test(grid[grid.length - 1])) grid.pop();
  if (!grid.length || grid.length > 19) return null;
  const at = (x, y) => (grid[y] && grid[y][x]) || '.';
  const base = new Array(S.ROWS).fill(0);
  const targets = [];
  const done = new Set();
  for (let y = 0; y < grid.length; y++) for (let x = 0; x < 10; x++) {
    const c = at(x, y);
    if (c === 'G' || /[iotszjl]/.test(c)) base[y] |= 1 << x;
    if (!/[IOTSZJLP]/.test(c) || done.has(y * 10 + x)) continue;
    const region = [[x, y]];
    done.add(y * 10 + x);
    for (let i = 0; i < region.length; i++) {
      const [cx, cy] = region[i];
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]])
        if (nx >= 0 && nx < 10 && ny >= 0 && at(nx, ny) === c && !done.has(ny * 10 + nx)) { done.add(ny * 10 + nx); region.push([nx, ny]); }
    }
    const t = c === 'P' ? 'T' : c;
    const pieces = split(t, region);
    if (pieces) for (const cells of pieces) targets.push({ t, cells });
    else for (const [cx, cy] of region) base[cy] |= 1 << cx; // leftovers of earlier pieces
  }
  if (targets.length < 4 || targets.length > 15 || base.includes(1023)) return null;
  const signature = base.join() + '|' + targets.map((p) => p.t + S.keyOf(p.cells)).sort().join('|');
  // identical diagrams are merged only within one article, so each drill keeps its own name
  const scoped = page + '|' + signature;
  if (seen.has(scoped)) return { existing: seen.get(scoped) };
  const order = S.findOrder(base, targets);
  if (!order) return null;
  return {
    scoped,
    base: base.slice(0, grid.length),
    targets: order.map((i) => [targets[i].t, ...targets[i].cells.map(([x, y]) => y * 10 + x)]),
  };
}

/* ---------- wikitext ---------- */
const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', rarr: '→', larr: '←', ndash: '–', mdash: '—', times: '×', asymp: '≈', ge: '≥', le: '≤', middot: '·', hellip: '…', deg: '°', uarr: '↑', darr: '↓', frac12: '½', ne: '≠', plusmn: '±' };
const unent = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? m;
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
});
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function convert(title, source) {
  const store = [];
  const keep = (html) => `\x01${store.push(html) - 1}\x01`;
  const boards = [];
  let text = source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '')
    .replace(/<\/?(includeonly|onlyinclude)>/gi, '')
    .replace(/__[A-Z]+__/g, '')
    .replace(/[\x00-\x02]/g, '')
    .replace(/<(pre|nowiki)[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag, body) => keep(`<code>${esc(unent(body))}</code>`));

  // playfield templates become placeholders
  let open = null;
  const closeBoard = () => {
    if (!open) return '';
    const rows = open;
    open = null;
    if (!rows.length) return '';
    boards.push(rows);
    return `\x02${boards.length - 1}\x02`;
  };
  text = text.replace(/\{\{\s*((?:pf|s|m)start\w*|(?:pf|s|m)end\w*|[a-z]*\d*row\d*(?:blank)?\d*)\s*(?:\|([^{}]*))?\}\}[ \t]*(\n?)/gi,
    (whole, name, args, nl) => {
      const n = name.toLowerCase();
      if (/start/.test(n)) { const prev = closeBoard(); open = []; return prev; }
      if (/end/.test(n)) return closeBoard() + nl;
      if (!open) open = [];
      const width = +(n.match(/^(?:m|width)(?:row)?(\d)/) || [])[1] || 10;
      if (/blank/.test(n)) open.push('.'.repeat(width));
      else open.push((args || '').split('|').map(cellCode).join(''));
      return '';
    });
  text += closeBoard();

  // other templates, innermost first
  const templates = { rotright: 'rotate right', rotleft: 'rotate left', tapright: 'tap right', tapleft: 'tap left', holdright: 'hold right', holdleft: 'hold left', softfirmdrop: 'soft drop' };
  for (let i = 0; i < 4; i++) text = text.replace(/\{\{([^{}]*)\}\}/g, (_, body) => {
    const [name, ...args] = body.split('|').map((s) => s.trim());
    if (templates[name.toLowerCase()]) return templates[name.toLowerCase()];
    if (name.toLowerCase() === 'main' && args[0]) return `Main article: [[${args[0]}]]`;
    return '';
  });

  const fumenBlock = (code) => {
    let pages;
    try { pages = decode(code); } catch (e) { return ''; }
    if (!pages.length) return '';
    const inner = pages.map((p) => `<figure>${boardHtml(p.rows.map((r) => r), false)}<figcaption>${esc(p.comment)}</figcaption></figure>`).join('');
    return keep(`<details class="fumen"><summary>Show diagram (${pages.length} page${pages.length > 1 ? 's' : ''})</summary><div class="pages">${inner}</div></details>`);
  };

  let section = '';
  const heads = [];
  function boardHtml(rows, drillable, label = '') {
    let button = '';
    if (drillable) {
      const d = makeDrill(rows, title);
      if (d) {
        let id = d.existing;
        if (id === undefined) {
          id = drills.length;
          seen.set(d.scoped, id);
          drills.push({ page: title, section, label, heads: heads.filter(Boolean), base: d.base, targets: d.targets });
        }
        button = `<button data-drill="${id}">Practice</button>`;
      }
    }
    return `<div class="board"><canvas data-b="${rows.join('/')}"></canvas>${button}</div>`;
  }

  /* ----- inline markup ----- */
  function inline(s) {
    s = s.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>([\s\S]*?)<\/ref>/gi, ' ($1)');
    s = s.replace(/<fumen[^>]*>\s*([\s\S]*?)<\/fumen>/gi, (_, c) => fumenBlock(c));
    s = s.replace(/\bhttps?:\/\/[^\s\]<|]*?[vmd]115@[A-Za-z0-9+/?]+/g, (u) => `\x00F${u}\x00`);
    s = s.replace(/(<sup>)?\[\[[^\[\]]*\|\[\d+\]\]\](<\/sup>)?/gi, ''); // footnote anchors
    // links and images, innermost first
    for (let i = 0; i < 3; i++) s = s.replace(/\[\[([^\[\]]*)\]\]/g, (_, body) => {
      const parts = body.split('|');
      const target = parts[0].trim();
      let m = target.match(/^:?(?:File|Image):(.+)$/i);
      if (m) {
        const file = cache.images[m[1].trim()] || cache.images[m[1].trim().replace(/_/g, ' ')];
        const caption = parts.slice(1).filter((p) => !/^\s*(thumb|frame|frameless|left|right|center|none|border|\d*x?\d+\s*px|link=.*|alt=.*)\s*$/i.test(p)).join(' ');
        if (!file) return caption;
        const w = (body.match(/(\d+)\s*px/) || [])[1];
        return keep(`<img src="img/${file}" alt="${esc(m[1])}"${w ? ` width="${w}"` : ''} loading="lazy">`) + (caption ? ' ' + caption : '');
      }
      if (/^Category:/i.test(target)) return '';
      const label = parts.length > 1 ? parts.slice(1).join('|') : target;
      const page = resolve(target);
      return page ? keep(`<a data-page="${esc(page)}">`) + label + keep('</a>') : label;
    });
    s = s.replace(/\[\x00F([^\x00]+)\x00\s*([^\]]*)\]/g, (_, url, label) => `${label}${fumenBlock(url)}`);
    s = s.replace(/\x00F([^\x00]+)\x00/g, (_, url) => fumenBlock(url));
    s = s.replace(/\[(https?:\/\/[^\s\]]+)\s*([^\]]*)\]/g, (_, url, label) => keep(`<a data-url="${esc(url)}">`) + (label || 'link') + keep('</a>'));
    s = s.replace(/\bhttps?:\/\/[^\s<\x01]+/g, (url) => keep(`<a data-url="${esc(url)}">${esc(url)}</a>`));
    s = s.replace(/<(\/?)(br|b|i|u|s|sup|sub|small|big|code|tt)\b[^>]*?\/?>/gi, (_, end, tag) => keep(`<${end}${tag.toLowerCase()}>`));
    s = s.replace(/<\/?[a-zA-Z][^>]*>/g, '');
    s = esc(unent(s));
    s = s.replace(/'''''(.+?)'''''/g, '<b><i>$1</i></b>').replace(/'''(.+?)'''/g, '<b>$1</b>').replace(/''(.+?)''/g, '<i>$1</i>');
    s = s.replace(/'''/g, '').replace(/''/g, '');
    return s;
  }

  /* ----- block markup ----- */
  const plain = (s) => unent(s.replace(/\x02\d+\x02/g, '').replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1').replace(/<[^>]*>|'{2,}|\x01\d+\x01|^[*#:;|!]+/g, '')).trim();

  function withBoards(line, captionAfter) {
    // text around a board on the same line or the next one labels its drill
    return line.split(/(\x02\d+\x02)/).map((part) => {
      const m = part.match(/^\x02(\d+)\x02$/);
      if (!m) return inline(part);
      const label = (plain(line) || captionAfter).slice(0, 90);
      return boardHtml(boards[+m[1]], true, label);
    }).join('');
  }

  const lines = text.split('\n');
  const html = [];
  const tables = [];
  let lists = '', para = false;
  const closeLists = (to = 0) => {
    while (lists.length > to) { const c = lists[lists.length - 1]; html.push(c === '#' ? '</li></ol>' : c === '*' ? '</li></ul>' : '</li></dl>'); lists = lists.slice(0, -1); }
  };
  const closePara = () => { if (para) { html.push('</p>'); para = false; } };
  const closeCell = () => { const t = tables[tables.length - 1]; if (t && t.cell) { closeLists(); closePara(); html.push(`</${t.cell}>`); t.cell = null; } };
  const nextText = (i) => {
    for (let k = i + 1; k < Math.min(lines.length, i + 3); k++) {
      const l = lines[k].trim();
      if (!l) continue;
      return /^(\|[-}+]?\s*$|\{\||=|\x02|\|-)/.test(l) || /\x02/.test(l) ? '' : plain(l);
    }
    return '';
  };
  const startCell = (tag, raw, i) => {
    const t = tables[tables.length - 1];
    closeCell();
    if (!t.row) { html.push('<tr>'); t.row = true; }
    let attrs = '', body = raw;
    const bar = raw.replace(/\[\[[^\]]*\]\]/g, (m) => '_'.repeat(m.length)).indexOf('|');
    if (bar >= 0 && raw.slice(0, bar).includes('=')) {
      for (const m of raw.slice(0, bar).matchAll(/(colspan|rowspan)\s*=\s*"?(\d+)/gi)) attrs += ` ${m[1].toLowerCase()}="${m[2]}"`;
      body = raw.slice(bar + 1);
    }
    t.cell = tag;
    html.push(`<${tag}${attrs}>`, withBoards(body.trim(), nextText(i)));
  };

  lines.forEach((raw, i) => {
    const line = raw.trim();
    let m;
    if (line.startsWith('{|')) { closeLists(); closePara(); tables.push({ row: false, cell: null }); html.push('<table>'); return; }
    const t = tables[tables.length - 1];
    if (t) {
      if (line.startsWith('|}')) { closeCell(); html.push(t.row ? '</tr></table>' : '</table>'); tables.pop(); if (line.slice(2).trim()) html.push(withBoards(line.slice(2), '')); return; }
      if (line.startsWith('|-')) { closeCell(); if (t.row) html.push('</tr>'); t.row = false; return; }
      if (line.startsWith('|+')) { html.push(`<caption>${inline(line.slice(2))}</caption>`); return; }
      if (line.startsWith('!')) { for (const c of line.slice(1).split('!!')) startCell('th', c, i); return; }
      if (line.startsWith('|')) { for (const c of line.slice(1).split('||')) startCell('td', c, i); return; }
    }
    if ((m = line.match(/^(={1,6})\s*(.*?)\s*\1$/))) {
      closeLists(); closePara();
      section = plain(m[2]);
      const level = Math.min(5, Math.max(2, m[1].length));
      heads.length = level - 2;
      heads[level - 2] = section;
      html.push(`<h${level}>${inline(m[2])}</h${level}>`);
      return;
    }
    if (!line) { closeLists(); closePara(); return; }
    if (line === '----') { closeLists(); closePara(); html.push('<hr>'); return; }
    if ((m = line.match(/^([*#:;]+)\s*(.*)$/))) {
      closePara();
      const marks = m[1].replace(/[;]/g, ':');
      let same = 0;
      while (same < lists.length && same < marks.length && lists[same] === marks[same]) same++;
      closeLists(same);
      const item = (c) => (c === ':' ? '<dd>' : '<li>');
      if (same === marks.length) html.push(marks[same - 1] === ':' ? '</dd><dd>' : '</li><li>');
      for (let k = same; k < marks.length; k++) html.push(marks[k] === '#' ? '<ol>' : marks[k] === '*' ? '<ul>' : '<dl>', item(marks[k]));
      lists = marks;
      html.push(withBoards(m[2], nextText(i)));
      return;
    }
    closeLists();
    if (/^(\x02\d+\x02\s*)+$/.test(line)) { closePara(); html.push('<div class="pages">', withBoards(line, nextText(i)), '</div>'); return; }
    if (!para) { html.push('<p>'); para = true; }
    html.push(withBoards(line, nextText(i)), ' ');
  });
  closeLists(); closePara();
  while (tables.length) { closeCell(); html.push('</tr></table>'); tables.pop(); }

  let result = html.join('');
  for (let i = 0; i < 6 && result.includes('\x01'); i++) result = result.replace(/\x01(\d+)\x01/g, (_, n) => store[+n]);
  // American spelling throughout
  result = result.replace(/\b([Pp])ractis(e[ds]?|ing)\b/g, '$1ractic$2');
  return result.replace(/<p>\s*<\/p>/g, '').replace(/[\x00-\x02]/g, '');
}

require('./name_drills.js')(drills);
// every article here is about openers, so the wiki's bare "Openers" category goes under Miscellaneous
const tidy = (cats) => [...new Set(cats.map((c) => (c === 'Openers' ? 'Miscellaneous openers' : c)))];
const pages = titles.map((t) => ({ t, c: tidy(cache.pages[t].cats), h: convert(t, cache.pages[t].text) }));
const counts = {};
drills.forEach((d) => { counts[d.page] = (counts[d.page] || 0) + 1; });
fs.writeFileSync(path.join(out, 'manual', 'pages.js'), 'window.MANUAL = ' + JSON.stringify(pages) + ';\n');
fs.writeFileSync(path.join(out, 'drills.js'),
  '// Derived from Hard Drop Tetris Wiki diagrams (harddrop.com/wiki), CC BY-SA 4.0.\nwindow.DRILLS = ' +
  JSON.stringify(drills) + ';\n');
const boardsTotal = pages.reduce((n, p) => n + (p.h.match(/<canvas/g) || []).length, 0);
console.log(pages.length, 'pages,', boardsTotal, 'boards,', drills.length, 'drills from', Object.keys(counts).length, 'pages');
for (const name of ['TKI 3 Opening', 'Albatross Special', 'BT Cannon', 'MKO Stacking', 'Hachispin', 'Pelican Opener', 'C-Spin', 'DT Cannon', 'Double Triple Cannon Opener', 'Mr. T-Spin\'s STD'])
  console.log(' ', name, counts[name] || 0);
