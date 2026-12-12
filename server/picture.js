// A price chart, knitted. No drawing library: stitches are worked out pixel by pixel and packed as a PNG.
import zlib from 'node:zlib';
import { WOOL, blank, set, write, wide } from '../src/knit.js'; import { yeti, patch, DROP } from '../src/art.js';

const rgb = (h) => { const s = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join('') : h.slice(1); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
const tiles = new Map();
function tile(color, w, h) { // the same V as on the page, four samples a pixel
  if (tiles.has(color)) return tiles.get(color); const c = rgb(color), t = new Uint8Array(w * h * 3), Q = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let sum = [0, 0, 0];
    for (let q = 0; q < Q * Q; q++) { const px = x + ((q % Q) + 0.5) / Q, py = y + (Math.floor(q / Q) + 0.5) / Q; let k = 0.6, add = 0;
      for (const s of [-1, 1]) { const dx = px - w / 2 - s * w * 0.235, dy = py - h / 2, u = dx * Math.cos(s * 0.5) + dy * Math.sin(s * 0.5), v = -dx * Math.sin(s * 0.5) + dy * Math.cos(s * 0.5); if ((u / (w * 0.2)) ** 2 + (v / (h * 0.66)) ** 2 <= 1) { k = s > 0 ? (u > w * 0.05 ? 0.84 : 1) : u < -w * 0.05 ? 0.84 : 1; add = u > -w * 0.09 && u < -w * 0.01 ? 34 : 0; } }
      for (let i = 0; i < 3; i++) sum[i] += Math.min(255, c[i] * k + add); }
    for (let i = 0; i < 3; i++) t[(y * w + x) * 3 + i] = sum[i] / (Q * Q); }
  tiles.set(color, t); return t;
}
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const part = (name, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(name, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, data.length + 8)), data.length + 8); return b; };
export function png(grid, w = 9, h = 8) {
  const W = grid[0].length * w, H = grid.length * h, raw = Buffer.alloc((W * 3 + 1) * H);
  grid.forEach((row, j) => row.forEach((v, i) => { const t = tile(WOOL[v] || WOOL.n, w, h); for (let y = 0; y < h; y++) raw.set(t.subarray(y * w * 3, (y + 1) * w * 3), (j * h + y) * (W * 3 + 1) + 1 + i * w * 3); }));
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(raw, { level: 9 })), part('IEND', Buffer.alloc(0))]);
}

// The price is a snowy ridge. Yan looks over it at today's end.
export function ridge(coin, prices, title, change = (prices.at(-1) / prices[0] - 1) * 100) {
  const cols = 128, rows = 72, g = blank(cols, rows, 'n'), low = Math.min(...prices), high = Math.max(...prices), span = high - low || high * 0.01 || 1;
  const at = (x) => { const q = Math.min(1, x / (cols - 34)) * (prices.length - 1), i = Math.min(prices.length - 2, Math.floor(q)), f = q - i, p = prices[i] * (1 - f) + prices[i + 1] * f; return Math.round(60 - ((p - low) / span) * 28); };
  for (let i = 0; i < 90; i++) set(g, (i * 37 + Math.floor(i / 7) * 11) % cols, (i * 23) % rows, i % 4 ? 's' : 'w');
  yeti(g, cols - 37, at(cols) - 27, { pose: 'rest', ball: false });
  for (let x = 0; x < cols; x++) { const y0 = at(x), y1 = Math.min(y0, at(Math.max(0, x - 1)), at(Math.min(cols - 1, x + 1)) + 1); for (let y = Math.min(y0, y1); y < rows; y++) g[y][x] = y < y0 + 2 ? (change >= 0 ? 'y' : 't') : (x + y * 3) % 11 === 0 ? 'c' : 'w'; }
  for (let x = 0; x < cols; x++) { for (let y = rows - 8; y < rows; y++) g[y][x] = 't'; g[rows - 8][x] = 'n'; const q = x % 8; for (const [dx, dy] of [[1, 3], [2, 2], [2, 4], [3, 1], [3, 5], [4, 2], [4, 4], [5, 3], [3, 3]]) if (q === dx) g[rows - 7 + dy][x] = 'w'; if (q === 7) for (const y of [2, 3, 4]) g[rows - 7 + y][x] = 'y'; }
  const plate = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j]?.[i] !== undefined) g[j][i] = 'n'; }, pct = (change >= 0 ? '+' : '-') + Math.abs(change).toFixed(1) + '%';
  plate(3, 3, Math.max(wide(coin) + wide(title) + 7, wide(pct) * 2) + 3, 26); write(g, coin, 5, 4, 'w'); write(g, title, 5 + wide(coin) + 5, 4, 's'); write(g, pct, 5, 14, change >= 0 ? 'y' : 'p', 2);
  return g;
}
export const chart = (...a) => png(ridge(...a));

const KNOWN = /[A-Z0-9]/;
// A receipt: who, how much, to whom. Everybody has their own knitted patch.
export function receiptGrid(what, from, to) {
  const cols = 128, rows = 72, g = blank(cols, rows, 'n'), big = wide(what) * 2 < 118 ? 2 : 1, many = Array.isArray(to) ? to : to ? [to] : [];
  for (let i = 0; i < 90; i++) set(g, (i * 37 + Math.floor(i / 7) * 11) % cols, (i * 23) % rows, i % 4 ? 's' : 'w');
  for (let y = 2; y < 20; y++) for (let x = 0; x < cols; x++) g[y][x] = 'n';
  write(g, what, Math.round((cols - wide(what) * big) / 2), big > 1 ? 4 : 7, 'y', big);
  for (let x = 0; x < cols; x++) for (let y = rows - 11 - Math.round(Math.sin(x * 0.1) * 1.4); y < rows; y++) g[y][x] = (x + y * 3) % 11 ? 'w' : 'c';
  const put = (name, X, Y, k) => { const p = patch(name.toLowerCase()); for (let y = -1; y <= p.length * k; y++) for (let x = -1; x <= p[0].length * k; x++) set(g, X + x, Y + y, y < 0 || x < 0 || y === p.length * k || x === p[0].length * k ? 'w' : p[Math.floor(y / k)][Math.floor(x / k)]); };
  const label = (name, mid) => { const t = [...name.toUpperCase()].filter((c) => KNOWN.test(c)).join('').slice(0, 7), w = wide(t); for (let y = 53; y < 62; y++) for (let x = mid - Math.ceil(w / 2) - 2; x <= mid + Math.ceil(w / 2) + 1; x++) set(g, x, y, 'b'); write(g, t, mid - Math.floor(w / 2), 54, 'w'); };
  yeti(g, 47, rows - 53, { pose: many.length ? 'thrown' : 'up', ball: false });
  put(from, 8, 22, 3); label(from, 22);
  if (many.length === 1) { put(many[0], 93, 22, 3); label(many[0], 106); }
  else if (many.length) many.slice(0, 5).forEach((n, i) => put(n, 90 + (i % 2) * 20, 21 + Math.floor(i / 2) * 13, 1));
  else DROP.forEach((row, j) => [...row].forEach((v, i) => { if (v !== '.') for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) set(g, 92 + i * 4 + c, 22 + j * 4 + b, v); }));
  for (let x = 0; x < cols; x++) { for (let y = rows - 8; y < rows; y++) g[y][x] = 't'; g[rows - 8][x] = 'n'; const q = x % 8; for (const [dx, dy] of [[1, 3], [2, 2], [2, 4], [3, 1], [3, 5], [4, 2], [4, 4], [5, 3], [3, 3]]) if (q === dx) g[rows - 7 + dy][x] = 'w'; if (q === 7) for (const y of [2, 3, 4]) g[rows - 7 + y][x] = 'y'; }
  return g;
}
export const receipt = (...a) => png(receiptGrid(...a));
