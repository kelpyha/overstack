(function () {
'use strict';
const PAGES = window.MANUAL;
const $ = (id) => document.getElementById(id);
const byName = new Map(PAGES.map((p, i) => [p.t, i]));
const text = PAGES.map((p) => (p.t + ' ' + p.h.replace(/<canvas[^>]*>|<[^>]+>/g, ' ')).toLowerCase());
const skin = new Image();
const Theme = window.TetroTheme;
let sheet = skin;
const TILE = { Z: 0, L: 1, O: 2, S: 3, I: 4, J: 5, T: 6, P: 6, G: 9 };
const history = [];
let current = null;

/* diagrams are drawn only when scrolled into view: some pages have hundreds */
function paint(c) {
  const rows = c.dataset.b.split('/');
  const s = 12, w = rows[0].length, dpr = window.devicePixelRatio || 1;
  c.width = w * s * dpr; c.height = rows.length * s * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const kind = (ch) => (ch ? ch.toUpperCase().replace('P', 'T') : '');
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const faded = /[iotszjl]/.test(ch);
    const k = faded ? ch.toUpperCase() : ch;
    if (k in TILE) {
      g.globalAlpha = faded ? 0.4 : 1;
      const above = y > 0 ? rows[y - 1][x] : '';
      Theme.drawTile(g, sheet, TILE[k], x * s, y * s, s, kind(above) !== kind(ch));
      g.globalAlpha = 1;
    } else if (ch !== '.') {
      g.fillStyle = ch === '-' ? '#ffffff30' : '#ff5c5c';
      if (ch === '-') g.fillRect(x * s + 1, y * s + 1, s - 2, s - 2);
      else { g.font = '10px sans-serif'; g.textAlign = 'center'; g.fillText(ch === 'b' ? '●' : ch === 'x' ? '✕' : '•', x * s + s / 2, y * s + s - 2); }
    }
  }));
}
const observer = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { observer.unobserve(e.target); paint(e.target); }
}, { rootMargin: '300px' });

function prepare(root) {
  observer.disconnect();
  for (const c of root.querySelectorAll('canvas[data-b]')) {
    // reserve the space before drawing so the page does not jump
    const rows = c.dataset.b.split('/');
    c.style.width = rows[0].length * 12 + 'px'; c.style.height = rows.length * 12 + 'px';
    if (skin.complete) observer.observe(c);
  }
}

function show(name, remember = true) {
  const i = byName.get(name);
  if (remember && current !== null) history.push(current);
  current = i === undefined ? '' : name;
  const page = $('page');
  if (i === undefined) page.innerHTML = window.HOME;
  else {
    const p = PAGES[i];
    page.innerHTML = '<h1></h1>' + p.h +
      '<p class="credit">From the Hard Drop Tetris Wiki, CC BY-SA 4.0. <a data-url="https://harddrop.com/wiki/' +
      encodeURIComponent(p.t.replace(/ /g, '_')) + '">Original article and authors</a>.</p>';
    page.querySelector('h1').textContent = p.t;
  }
  page.scrollTop = 0;
  prepare(page);
  for (const a of $('list').children) a.classList.toggle('on', a.textContent === current);
}

function renderList() {
  const q = $('search').value.trim().toLowerCase(), cat = $('cat').value;
  const found = PAGES.map((p, i) => i)
    .filter((i) => (!cat || PAGES[i].c.includes(cat)) && text[i].includes(q))
    // title matches first
    .sort((a, b) => Number(!PAGES[a].t.toLowerCase().includes(q)) - Number(!PAGES[b].t.toLowerCase().includes(q)) || a - b);
  const list = $('list');
  list.innerHTML = '';
  for (const i of found) {
    const a = document.createElement('a');
    a.textContent = PAGES[i].t;
    a.className = PAGES[i].t === current ? 'on' : '';
    a.onclick = () => show(PAGES[i].t);
    list.appendChild(a);
  }
  $('count').textContent = `${found.length} articles`;
}

const app = () => window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app;
$('page').addEventListener('click', (e) => {
  const link = e.target.closest('a[data-page], a[data-url], button[data-drill]');
  if (!link) return;
  e.preventDefault();
  if (link.dataset.page !== undefined) show(link.dataset.page);
  else if (link.dataset.url !== undefined) {
    if (!/^https?:\/\//i.test(link.dataset.url)) return;
    if (app()) app().postMessage({ cmd: 'url', url: link.dataset.url });
    else window.open(link.dataset.url, '_blank', 'noopener');
  } else {
    const id = Number(link.dataset.drill);
    if (app()) app().postMessage({ cmd: 'drill', id });
    else if (window.opener && window.opener.tetro) window.opener.tetro.openDrill(id);
  }
});

for (const [value, label] of [['', 'All articles'], ['Guides', 'Guides and techniques'], ['Openers', 'Openers'],
  ...[...new Set(PAGES.flatMap((p) => p.c))].filter((c) => c !== 'Guides' && c !== 'Openers').sort().map((c) => [c, c])])
  $('cat').add(new Option(label, value));
$('search').oninput = renderList;
$('cat').onchange = renderList;
$('home').onclick = () => show('');
$('back').onclick = () => { if (history.length) show(history.pop(), false); };
window.openPage = (name) => { if (name) show(name); };
window.applyTheme = (theme) => {
  const colors = Theme.apply({ ...Theme.DEFAULT, ...theme, saved: { ...(theme && theme.saved) } });
  if (!skin.complete || !skin.naturalWidth) return;
  sheet = Theme.sheet(skin, colors.blocks, TILE);
  prepare($('page')); // redraw the diagrams
};
const savedTheme = () => { try { return JSON.parse(localStorage.getItem('tetro') || 'null').theme; } catch (e) { return null; } };
let chosen = savedTheme();
const setTheme = window.applyTheme;
window.applyTheme = (theme) => { chosen = theme; setTheme(theme); };
window.applyTheme(chosen);
skin.onload = () => window.applyTheme(chosen);
skin.src = '../../assets/skin.png';
renderList();
show(decodeURIComponent(location.hash.slice(1)));
})();

// some wiki animations are not distributed with the source; drop images that are not there
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
