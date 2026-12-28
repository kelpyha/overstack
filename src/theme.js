/* Palettes and fonts, shared by the game and the manual. */
window.TetroTheme = (function () {
'use strict';
const FIELDS = [['window', 'Background'], ['sidebar', 'Cards and lists'], ['surface', 'Panels'], ['control', 'Buttons'],
  ['text', 'Text'], ['accent', 'Accent'], ['accent2', 'Second accent'], ['board', 'Playfield']];
const PIECES = ['Z', 'L', 'O', 'S', 'I', 'J', 'T'];
const PALETTES = {
  Arcade: { window: '#0c0322', sidebar: '#1b0848', surface: '#210a55', control: '#41149a', text: '#ffffff', accent: '#ff1684', accent2: '#00e5ff', board: '#000000', blocks: null },
  Voltage: { window: '#050505', sidebar: '#111114', surface: '#15151c', control: '#2b2b3d', text: '#ffffff', accent: '#7a2cff', accent2: '#c8ff00', board: '#000000',
    blocks: { Z: '#ff1f4f', L: '#ff8a00', O: '#ffe100', S: '#4dff1a', I: '#00f0ff', J: '#2d6bff', T: '#c41fff' } },
  Sunset: { window: '#22032c', sidebar: '#3a0748', surface: '#450a52', control: '#7a1370', text: '#fff6ec', accent: '#ff4d2e', accent2: '#ffd23f', board: '#0b0010', blocks: null },
  Synthwave: { window: '#160b33', sidebar: '#22104a', surface: '#2a1459', control: '#4a1f8c', text: '#fdf4ff', accent: '#d6006c', accent2: '#ffb000', board: '#07021a', blocks: null },
  Lagoon: { window: '#03222b', sidebar: '#06323d', surface: '#073b48', control: '#0b5c6b', text: '#eefffd', accent: '#007f8c', accent2: '#4dffc3', board: '#00090c', blocks: null },
  Ember: { window: '#190806', sidebar: '#2a0d09', surface: '#34100a', control: '#5c1c10', text: '#fff3ea', accent: '#d62a00', accent2: '#ffb31a', board: '#070100', blocks: null },
  Toxic: { window: '#0b1403', sidebar: '#132104', surface: '#182a05', control: '#2b4a08', text: '#f6ffe8', accent: '#7b14c9', accent2: '#a8ff00', board: '#020500', blocks: null },
  Royal: { window: '#0a0f3d', sidebar: '#10175a', surface: '#141d6b', control: '#2430a0', text: '#f5f6ff', accent: '#b3203f', accent2: '#ffd24a', board: '#02041a', blocks: null },
  Terminal: { window: '#000a02', sidebar: '#021405', surface: '#031c07', control: '#07380f', text: '#d9ffe0', accent: '#0a7a26', accent2: '#3dff6e', board: '#000000', blocks: null },
  Ink: { window: '#0b0b0b', sidebar: '#151515', surface: '#1d1d1d', control: '#3a3a3a', text: '#f5f5f5', accent: '#d10f2f', accent2: '#ffffff', board: '#000000', blocks: null },
  Bubblegum: { window: '#ffe3f4', sidebar: '#ffd0ec', surface: '#fff4fb', control: '#ffb3e0', text: '#3b0a35', accent: '#c2007a', accent2: '#5b21d6', board: '#22041d',
    blocks: { Z: '#ff4f8b', L: '#ff9a3d', O: '#ffd93d', S: '#3ddc84', I: '#2fd6f0', J: '#5a7bff', T: '#c95cff' } },
  Citrus: { window: '#fff6c2', sidebar: '#ffec8f', surface: '#fffbe3', control: '#ffdd57', text: '#1f1a00', accent: '#c94700', accent2: '#00736b', board: '#141200', blocks: null },
  Glacier: { window: '#e6f6ff', sidebar: '#d2edfc', surface: '#f7fcff', control: '#b9e0f7', text: '#06253a', accent: '#005fcc', accent2: '#7a1fa2', board: '#031521', blocks: null },
  Graphite: { window: '#222326', sidebar: '#2a2b2f', surface: '#2e3035', control: '#3a3c43', text: '#f1f2f4', accent: '#1165b5', accent2: '#6cc6ee', board: '#000000', blocks: null },
  Midnight: { window: '#10182b', sidebar: '#16203a', surface: '#1b2745', control: '#27355b', text: '#e9eefc', accent: '#3a63d8', accent2: '#7fd4ff', board: '#050912', blocks: null },
  Paper: { window: '#f3f1ec', sidebar: '#e9e6de', surface: '#ffffff', control: '#dedad0', text: '#1f2126', accent: '#1f6fc4', accent2: '#c2410c', board: '#16181d', blocks: null },
  Forest: { window: '#17231d', sidebar: '#1d2c25', surface: '#22352c', control: '#2f473b', text: '#eaf3ec', accent: '#2f7d4f', accent2: '#b6e35a', board: '#07100b', blocks: null },
  Plum: { window: '#231a2b', sidebar: '#2c2136', surface: '#342741', control: '#463557', text: '#f4ecf8', accent: '#8a3fa8', accent2: '#ff8ad8', board: '#0d0812', blocks: null },
  Sorbet: { window: '#fdeff0', sidebar: '#f9e2e6', surface: '#fffafa', control: '#f2d3da', text: '#3a2230', accent: '#b83b68', accent2: '#0f8b8d', board: '#2b1c27',
    blocks: { Z: '#f0718a', L: '#f5a25d', O: '#f4d35e', S: '#8fd694', I: '#6fd0d8', J: '#6d8fe0', T: '#b98bdc' } },
  'High contrast': { window: '#000000', sidebar: '#0d0d0d', surface: '#161616', control: '#333333', text: '#ffffff', accent: '#0050d0', accent2: '#ffe600', board: '#000000',
    blocks: { Z: '#ff2d2d', L: '#ff8c00', O: '#ffe600', S: '#22d13a', I: '#00d8ff', J: '#2f62ff', T: '#d02bff' } },
};
const FONTS = {
  System: '-apple-system, system-ui, sans-serif',
  Rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, sans-serif',
  Serif: 'ui-serif, "New York", Georgia, serif',
  Monospace: 'ui-monospace, "SF Mono", Menlo, monospace',
  'Avenir Next': '"Avenir Next", Avenir, sans-serif',
  Futura: 'Futura, "Trebuchet MS", sans-serif',
  'Helvetica Neue': '"Helvetica Neue", Helvetica, sans-serif',
  Verdana: 'Verdana, sans-serif',
  Georgia: 'Georgia, serif',
  'Chalkboard': '"Chalkboard SE", "Comic Sans MS", sans-serif',
  Typewriter: '"American Typewriter", Courier, serif',
};
const DEFAULT = { version: 3, palette: 'Arcade', saved: {}, font: 'Verdana', display: 'Verdana', sharp: true };

const hex = (c) => /^#[0-9a-f]{6}$/i.test(c);
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const light = (c) => { const [r, g, b] = rgb(c); return 0.299 * r + 0.587 * g + 0.114 * b > 140; };
/* A font name typed by the user is allowed as long as it cannot break out of the CSS value. */
const stack = (name) => FONTS[name] || `"${String(name).replace(/[^\w \-]/g, '')}", -apple-system, sans-serif`;

function colors(theme) {
  const p = theme.saved[theme.palette] || PALETTES[theme.palette] || PALETTES.Arcade;
  const base = PALETTES.Arcade, out = { blocks: p.blocks || null };
  for (const [k] of FIELDS) out[k] = hex(p[k]) ? p[k] : base[k];
  return out;
}

/* Sets the CSS variables and returns everything the canvas needs. */
function apply(theme) {
  const c = colors(theme), isLight = light(c.window);
  const vars = {
    window: c.window, sidebar: c.sidebar, surface: c.surface, control: c.control, text: c.text,
    dim: mix(c.text, c.window, 0.34), line: mix(c.window, c.text, 0.14), 'control-hover': mix(c.control, c.text, 0.1),
    accent2: c.accent2, 'accent-deep': c.accent, 'on-accent': light(c.accent) ? '#111111' : '#ffffff', accent: mix(c.accent, c.text, 0.45),
    well: c.board, good: isLight ? '#1d7a32' : '#6fd36b', warn: isLight ? '#8a5a00' : '#f6d03c', bad: isLight ? '#b3261e' : '#ff7f79',
    font: stack(theme.font), display: stack(theme.display),
  };
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) root.setProperty('--' + k, v);
  root.colorScheme = isLight ? 'light' : 'dark';
  // square corners and no raised edges
  document.documentElement.toggleAttribute('data-sharp', theme.sharp !== false);
  return {
    well: c.board, surface: c.surface, text: c.text, dim: vars.dim, accent: c.accent, accent2: c.accent2, onAccent: vars['on-accent'],
    good: vars.good, warn: vars.warn, bad: vars.bad, light: isLight,
    onWell: light(c.board) ? '#000000' : '#ffffff', window: c.window,
    font: vars.font, display: vars.display, blocks: c.blocks, sharp: theme.sharp !== false,
  };
}

/* The spritesheet, with piece tiles repainted when the palette has its own block colors. */
function sheet(skin, blocks, TILE) {
  if (!blocks) return skin;
  const el = document.createElement('canvas');
  el.width = skin.naturalWidth; el.height = skin.naturalHeight;
  const g = el.getContext('2d');
  g.drawImage(skin, 0, 0);
  for (const t of PIECES) {
    if (!hex(blocks[t])) continue;
    const x = TILE[t] * 31;
    g.fillStyle = blocks[t]; g.fillRect(x, 0, 30, 30);
    g.fillStyle = mix(blocks[t], '#ffffff', 0.32); g.fillRect(x, 0, 30, 5);
  }
  return el;
}

/* A tile is 30px with a highlight in its top 5px; covered cells skip the highlight. */
function drawTile(g, source, index, x, y, s, capped) {
  g.drawImage(source, index * 31, capped ? 0 : 5, 30, capped ? 30 : 25, x, y, s, s);
}

return { mix, FIELDS, PIECES, PALETTES, FONTS, DEFAULT, colors, apply, sheet, drawTile };
})();
