'use strict';
/* Gives every opener drill a readable, unique name and works out which builds it
   follows, from the boards themselves. Mutates the drill list in place:
   adds name, bag, parents; removes the raw section, label and heads fields. */
const T = require('../src/engine.js');

const FULL = 1023;
const trim = (b) => { const a = b.slice(); while (a.length && !a[a.length - 1]) a.pop(); return a; };
const clear = (b) => trim(b.filter((r) => r !== FULL));
const mirrorRow = (r) => { let n = 0; for (let x = 0; x < 10; x++) if ((r >> x) & 1) n |= 1 << (9 - x); return n; };
const MIRROR = { L: 'J', J: 'L', S: 'Z', Z: 'S', I: 'I', O: 'O', T: 'T' };
const withCells = (base, cells) => {
  const b = base.slice();
  for (const i of cells) { const y = Math.floor(i / 10); while (b.length <= y) b.push(0); b[y] |= 1 << (i % 10); }
  return b;
};
const finalOf = (d) => withCells(d.base, d.targets.flatMap(([, ...c]) => c));
const shapeKey = (d, flip) => {
  const cell = (i) => (flip ? i - (i % 10) + 9 - (i % 10) : i);
  return trim(d.base).map((r) => (flip ? mirrorRow(r) : r)).join() + '|' +
    d.targets.map(([t, ...c]) => (flip ? MIRROR[t] : t) + c.map(cell).sort((a, b) => a - b).join('.')).sort().join('|');
};

const T_SHAPES = T.ROT.T.map((cells) => {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my]);
});
/* Every board that can come right after a build: as it stands, or once the T has gone in. */
function outcomes(d) {
  const end = finalOf(d);
  const out = [clear(end)];
  const filled = (x, y) => y < 0 || (y < end.length && (end[y] >> x) & 1);
  for (const shape of T_SHAPES) for (let y = 0; y < end.length; y++) for (let x = 0; x < 10; x++) {
    if (shape.some(([dx, dy]) => x + dx > 9 || filled(x + dx, y + dy))) continue;
    if (!shape.some(([dx, dy]) => filled(x + dx, y + dy - 1))) continue;
    const b = withCells(end, shape.map(([dx, dy]) => (y + dy) * 10 + x + dx));
    out.push(clear(b));
  }
  return out;
}

/* ---------- reading a bag number and a name out of the wiki headings ---------- */
const WORDS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, fith: 5, thrid: 3 };
const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
const BAG = /\b(?:(\d)(?:st|nd|rd|th)|(first|second|third|fourth|fifth|sixth|seventh|fith|thrid))[ -]+bags?\b|\bbags? ?(\d{1,2})(?![\d.])/i;
const bagIn = (s) => { const m = s.match(BAG); return m ? +(m[1] || m[3]) || WORDS[m[2].toLowerCase()] : 0; };

const GENERIC = new RegExp('^(?:' + [
  'introduction', 'overview', 'summary', 'notes?', 'extras?', 'other', 'others', 'miscellaneous( continuations)?', 'setups?', 'basic setups?:?',
  'standard setups?', 'regular setups?', 'main setups?', 'other setups', 'first setups?( continuations)?', 'opening( setups?)?', 'openings', 'openers?', 'basic opening',
  'empty field setups?', 'build order', 'the build', 'base', 'basic formation', 'general shape', 'default pattern', 'main pattern', 'setup outline',
  '(general |other |main |special |original |supplemental |derivative )?continuations?', 'other 3rd bag continuations', 'derivations?', 'following up', 'follow[- ]?ups?',
  'additional setups and continuations', 'possible followups', 'and( later| onwards?| beyond| derivations)?', 'later', 'onwards?', 'beyond', 'and pc',
  'classifications, basic setups and continuations', 'variants?, other uses, and comparisons', 'how to build it', 'example', 'continuations?', 'the basics',
  'variable', 'ideal( shape)?', 'common builds', 'alternatives?', 'variations', 'opener variations', 'similar openers', 'other openers', 'cont', 'conts',
  'using t-spins( online)?', 'community corner', 'tips and tricks', 'uhh.*', 'general stack(s|ing methods)', 'main stacking method', 'about the opener',
  'key points of this opener', 'cleaning up', 'recovery', 'other placements.*',
].join('|') + ')$', 'i');

/* Heading or caption -> short name, or '' when it says nothing about the build. */
function cleanName(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  s = s.replace(new RegExp(BAG.source, 'gi'), '').replace(/\b(and|&) (?=\)|$)/gi, '');
  s = s.replace(/^[\s|/:,\-–—+&]+|[\s|/:,\-–—+&]+$/g, '').replace(/^\((.*)\)$/, '$1').replace(/\s{2,}/g, ' ').trim();
  s = s.replace(/\(\s*\)/g, '').trim();
  if (s.length < 2 || GENERIC.test(s)) return '';
  if ((s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length) return '';
  // fragments of sentences, key-press instructions, bare figures and wiki leftovers
  if (/(\b(to|before|after|and|or|an|a|of|with|the)|[→>+&-])$/i.test(s) || /^category:/i.test(s) || /^[\d.]+%/.test(s)) return '';
  if (/^(rotate( (left|right|180))?|move (left|right)|soft ?drop|hard ?drop|das (left|right)|c?cw|(counter)?clockwise|done|start(ing position)?|place|remaining|solves|how to.*|more tips|place .*|make an?.*|get creative|(1st|2nd|3rd|[4-9]th|first|second|third|fourth|fifth))$/i.test(s)) return '';
  if (/^\d+$|^[\d\s,&-]+$/.test(s) || /^(to|and|or)\b/i.test(s)) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/* Captions are whatever text sat next to the diagram, so accept only ones that look like labels. */
function cleanCaption(raw) {
  const s = String(raw || '').trim();
  if (s.length > 34 || /[.!?]$|[.!?] /.test(s) || s.split(/\s+/).length > 6) return '';
  if (/\b(you|your|the|this|these|that|is|are|can|will|if|when|then|there|here|it|we|use[sd]?|see|with|just|also|either)\b/i.test(s)) return '';
  if (/^[([]|[,(:]$|^(note|or|and|but|so|where|because)\b/i.test(s)) return '';
  if ((s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length) return '';
  return cleanName(s);
}

module.exports = function nameDrills(drills) {
  const pages = new Map();
  drills.forEach((d, id) => { if (!pages.has(d.page)) pages.set(d.page, []); pages.get(d.page).push(id); });

  for (const ids of pages.values()) {
    const list = ids.map((id) => drills[id]);
    const n = list.length;
    const empty = list.map((d) => trim(d.base).length === 0);
    const after = list.map(outcomes).map((o) => new Set(o.flatMap((b) => [b.join(), b.map(mirrorRow).join()])));
    const parents = list.map((d, i) => {
      if (empty[i]) return [];
      const key = trim(d.base).join();
      return list.map((_, j) => j).filter((j) => j !== i && after[j].has(key));
    });
    const headBag = list.map((d) => { for (let k = d.heads.length - 1; k >= 0; k--) { const b = bagIn(d.heads[k]); if (b) return b; } return 0; });
    const pieces = (d) => d.base.reduce((s, r) => s + r.toString(2).split('1').length - 1, 0) / 4 + d.targets.length;
    const bags = new Array(n);
    const bagOf = (i, seen = new Set()) => {
      if (bags[i]) return bags[i];
      if (empty[i]) return (bags[i] = list[i].targets.length > 7 ? 2 : 1);
      seen.add(i);
      const up = parents[i].filter((j) => !seen.has(j)).map((j) => bagOf(j, seen) + 1);
      const guess = up.length ? Math.min(...up) : Math.max(2, Math.ceil(pieces(list[i]) / 7));
      return (bags[i] = headBag[i] > 1 ? headBag[i] : guess);
    };
    list.forEach((_, i) => bagOf(i));
    // a parent always comes from an earlier bag
    parents.forEach((p, i) => { parents[i] = p.filter((j) => bags[j] < bags[i]); });

    const base = list.map((d, i) => {
      let name = cleanCaption(d.label);
      for (let k = d.heads.length - 1; !name && k >= 0; k--) name = cleanName(d.heads[k]);
      if (name && name.toLowerCase() === d.page.toLowerCase()) name = '';
      const bag = empty[i] && d.targets.length > 7 ? '1st and 2nd bags' : `${ordinal(bags[i])} bag`;
      return name ? `${bag}: ${name}` : `${bag} variant`;
    });

    // twins: the same build mirrored, or with the T-spin piece added
    const note = new Array(n).fill(null);
    for (let i = 0; i < n; i++) for (let j = 0; j < i && !note[i]; j++) {
      if (note[j]) continue;
      if (shapeKey(list[i]) === shapeKey(list[j], true)) note[i] = [j, 'mirrored'];
      else if (list[i].targets.length === list[j].targets.length + 1) {
        const rest = { base: list[i].base, targets: list[i].targets.filter(([t]) => t !== 'T') };
        if (rest.targets.length === list[j].targets.length && shapeKey(rest) === shapeKey(list[j])) note[i] = [j, 'with the T placed'];
      }
    }
    const total = {}, used = {}, names = new Array(n);
    base.forEach((b, i) => { if (!note[i]) total[b] = (total[b] || 0) + 1; });
    const letter = (k) => (k > 26 ? String.fromCharCode(64 + Math.floor((k - 1) / 26)) : '') + String.fromCharCode(65 + ((k - 1) % 26));
    for (let i = 0; i < n; i++) {
      if (note[i]) continue;
      const b = base[i];
      used[b] = (used[b] || 0) + 1;
      names[i] = total[b] > 1 || b.endsWith('variant') ? `${b} ${letter(used[b])}` : b;
    }
    const taken = new Set(names.filter(Boolean));
    for (let i = 0; i < n; i++) {
      if (!note[i]) continue;
      const stem = `${names[note[i][0]]}, ${note[i][1]}`;
      let name = stem;
      for (let k = 2; taken.has(name); k++) name = `${stem} ${k}`;
      taken.add(name);
      names[i] = name;
    }

    list.forEach((d, i) => {
      d.name = names[i];
      d.bag = bags[i];
      d.parents = parents[i].map((j) => ids[j]);
      delete d.section; delete d.label; delete d.heads;
    });
  }
  return drills;
};
