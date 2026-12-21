// Turns a grid of colours into knitting. Every cell is one stitch: two strands leaning into a V.
export const WOOL = { n: '#1d2f86', d: '#16246b', b: '#3f63d8', s: '#8cc6f0', w: '#fbf4e6', c: '#dfe3ee', t: '#ee4f34', r: '#c23a24', p: '#f7a8bb', g: '#1f7a5f', k: '#121a47', y: '#ffc93f', f: '#6fa3ec', h: '#4c62a8', x: '#c3cbe6', z: '#97a6d2', m: '#fff', o: '#2b46b0' };
const cache = new Map();
function stitch(color, w, h) {
  const id = color + w + 'x' + h; if (cache.has(id)) return cache.get(id);
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h;
  x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(6,8,40,.42)'; x.fillRect(0, 0, w, h);
  for (const k of [-1, 1]) {
    x.save(); x.translate(w / 2 + k * w * 0.235, h * 0.5); x.rotate(k * 0.5);
    x.beginPath(); x.ellipse(0, 0, w * 0.2, h * 0.66, 0, 0, 7); x.fillStyle = color; x.fill(); x.clip();
    x.fillStyle = 'rgba(0,0,30,.16)'; x.fillRect(k > 0 ? w * 0.05 : -w * 0.3, -h, w * 0.25, h * 2);
    x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(-w * 0.09, -h, w * 0.08, h * 2);
    if (w > 7) { x.strokeStyle = 'rgba(0,0,30,.13)'; x.lineWidth = Math.max(0.6, w * 0.04); for (let i = -3; i < 4; i++) { x.beginPath(); x.moveTo(-w * 0.25, i * h * 0.22 + h * 0.1); x.lineTo(w * 0.25, i * h * 0.22 - h * 0.1); x.stroke(); } }
    x.restore();
  }
  cache.set(id, c); return c;
}
export class Knit {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d', { alpha: true }); this.old = null; }
  // cell = width of one stitch in CSS pixels
  size(cols, rows, cell, ratio = Math.min(2, window.devicePixelRatio || 1)) { const w = Math.max(3, Math.round(cell * ratio)), h = Math.max(3, Math.round(cell * 0.86 * ratio)); this.w = w; this.h = h; this.cols = cols; this.rows = rows; this.c.width = cols * w; this.c.height = rows * h; this.old = null; return this; }
  // Only stitches that changed are drawn again. upTo: rows already on the needle, for the knitting-in
  draw(grid, upTo = this.rows) {
    const { x, w, h, cols, rows } = this, old = this.old || (this.old = new Array(cols * rows).fill(undefined));
    for (let j = 0; j < Math.min(rows, upTo); j++) for (let i = 0; i < cols; i++) { const q = j * cols + i, v = grid[j][i]; if (old[q] === v) continue; old[q] = v; if (!v || v === ' ') x.clearRect(i * w, j * h, w, h); else x.drawImage(stitch(WOOL[v] || v, w, h), i * w, j * h); }
  }
}
export const blank = (cols, rows, v = 'n') => Array.from({ length: rows }, () => new Array(cols).fill(v));
export const set = (g, x, y, v) => { x = Math.round(x); y = Math.round(y); if (g[y] && x >= 0 && x < g[y].length && v !== '.') g[y][x] = v; };
export const oval = (g, cx, cy, rx, ry, v) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx + 1; x++) if (((x - cx) / (rx + 0.35)) ** 2 + ((y - cy) / (ry + 0.35)) ** 2 <= 1) set(g, x, y, v); };
export const stamp = (g, art, x, y, map = {}) => art.forEach((row, j) => [...row].forEach((v, i) => set(g, x + i, y + j, map[v] || v)));

// Letters, five stitches wide and seven high
const L = { A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'], B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'], C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'], D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'], E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'], F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'], G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'], H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'], I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'], J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'], Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'], Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'], K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'], L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'], M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'], N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'], O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'], R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'], S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'], T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'], U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'], W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'], X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'], Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'], ' ': ['...', '...', '...', '...', '...', '...', '...'], '.': ['.', '.', '.', '.', '.', '.', '#'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'], 1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'], 2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'], 3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'], 4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'], 5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'], 6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'], 7: ['#####', '....#', '...#.', '..#..', '..#..', '.#...', '.#...'], 8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'], 9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'], '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'], '%': ['##..#', '##..#', '...#.', '..#..', '.#...', '#..##', '#..##'] };
export const wide = (t) => [...t].reduce((n, c) => n + L[c][0].length + 1, -1);
export function write(g, text, x, y, v, k = 1) { for (const c of text) { const a = L[c]; a.forEach((row, j) => [...row].forEach((q, i) => { if (q === '#') for (let b = 0; b < k; b++) for (let d = 0; d < k; d++) set(g, x + i * k + b, y + j * k + d, v); })); x += (a[0].length + 1) * k; } }
