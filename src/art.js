import { HANDLE } from '../shared.js';
// What gets knitted: the yeti, his weather, the sock, the little patches for people
import { blank, set, oval, stamp, write, wide, WOOL } from './knit.js';

export const FLAKE = ['....w....', '.w..w..w.', '..w.w.w..', '...www...', 'wwwwswwww', '...www...', '..w.w.w..', '.w..w..w.', '....w....'];
export const PINE = ['....g....', '...ggg...', '..ggggg..', '...ggg...', '..ggggg..', '.ggggggg.', '..ggggg..', '.ggggggg.', 'ggggggggg', '....r....', '....r....'];
export const DROP = ['...s...', '...s...', '..sss..', '..sss..', '.sswss.', '.swsss.', '.sssss.', '..sss..'];

// He is 34 stitches wide and 44 high. pose: 'rest' | 'up' | 'thrown' | 'shrug'
export function yeti(g, X, Y, { pose = 'rest', blink = false, talk = false, ball = true } = {}) {
  const e = (x, y, a, b, v) => oval(g, X + x, Y + y, a, b, v), p = (x, y, v) => set(g, X + x, Y + y, v), both = (f) => { f(1); f(-1); }, C = 16.5;
  both((k) => { e(C + k * 5.5, 39, 4, 4.4, 'w'); e(C + k * 6, 42.6, 4.6, 1.5, 'f'); for (const q of [3, 6, 9]) p(C + k * q, 43, 's'); }); // legs, feet
  const arm = (k, pts) => { pts.forEach(([x, y], i) => { const n = pts[i + 1]; if (n) for (let u = 0; u <= 1; u += 0.12) e(x + (n[0] - x) * u, y + (n[1] - y) * u, 2.6, 2.6, 'w'); }); const h = pts.at(-1); e(h[0], h[1], 2.4, 2.4, 'f'); };
  if (pose === 'shrug') { arm(-1, [[7, 23], [2, 27], [-1, 22]]); arm(1, [[26, 23], [31, 27], [34, 22]]); }
  else { arm(-1, [[8, 23], [4, 29], [4, 34]]); if (pose === 'rest') arm(1, [[25, 23], [30, 28], [31, 23]]); else if (pose === 'up') arm(1, [[25, 22], [31, 18], [31, 10]]); else arm(1, [[25, 22], [31, 21], [37, 22]]); }
  if (ball && pose === 'rest') { e(31, 18.4, 2.6, 2.4, 'm'); p(30, 19, 's'); p(31, 20, 's'); p(32, 20, 's'); } if (ball && pose === 'up') { e(31, 5.6, 2.6, 2.4, 'm'); p(30, 7, 's'); p(31, 7, 's'); }
  e(C, 28, 10.6, 11.4, 'w'); // body
  for (const [x, y] of [[9, 27], [12, 32], [21, 31], [24, 26], [16, 35], [18, 28], [13, 25], [22, 36], [10, 34]]) { p(x, y, 'c'); p(x + 1, y + 1, 'c'); }
both((k) => { [[6.5, 4, 4], [7.5, 3, 4], [8.5, 2, 3], [9.5, 1, 3], [9.5, 0, 2], [9.5, -1, 2], [8.5, -2, 1], [8.5, -3, 1]].forEach(([x, y, n], i) => { for (let q = 0; q < n; q++) p(C + k * (x - (n > 2 ? q - 1 : q)), y + 1, i % 3 === 1 ? 'z' : 'x'); }); }); // horns
  e(C, 13, 10.4, 9.6, 'w'); for (const [x, y] of [[13, 2.6], [15, 2], [18, 2], [20, 2.6], [16.5, 1]]) e(x, y + 1.4, 1, 1.6, 'w'); both((k) => { e(C + k * 10.6, 13, 1.7, 2.4, 'f'); });
  both((k) => { e(C + k * 4, 11.4, 4.3, 3.7, 'f'); }); e(C, 13, 5, 3, 'f'); e(C, 17.4, 6.2, 3.9, 'm'); // mask, muzzle
  both((k) => { if (blink) for (const q of [2.6, 3.6, 4.6]) p(C + k * q, 12, 'k'); else { e(C + k * 3.9, 11.6, 1.3, 1.7, 'm'); p(C + k * 3.5, 11, 'k'); p(C + k * 3.5, 12, 'k'); p(C + k * 4.5, 12, 'k'); p(C + k * 4.5, 13, 'k'); p(C + k * 3.5, 13, 'k'); } });
  for (const q of [-1, 0, 1, 2]) p(C - 0.5 + q, 15, 'k'); p(C - 0.5, 16, 'k'); p(C + 0.5, 16, 'k');
  if (talk) { e(C, 19, 2.6, 1.5, 'k'); e(C, 19.8, 1.6, 0.5, 't'); } else { for (const q of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) p(C + q, Math.abs(q) > 2 ? 18 : 19, 'k'); p(C - 1.5, 20, 'w'); p(C + 1.5, 20, 'w'); }
  // a scarf, because he feels like it
  for (let x = 7; x <= 26; x++) for (let y = 0; y < 3; y++) { const yy = 21.5 + y + (Math.abs(x - C) > 7 ? -1 : 0); p(x, yy, (x + y) % 6 < 3 ? 't' : 'y'); } for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) p(10 + x, 24 + y, y === 7 ? (x % 2 ? 't' : '.') : y % 4 < 2 ? 't' : 'y');
}

// The big picture at the top. Fits itself to any width.
export function hero(cols, rows, t, s) {
  const g = blank(cols, rows, 'n'), small = cols < 90, floor = rows - 13;
  for (let i = 0; i < Math.round(cols * rows * 0.012); i++) { const x = (i * 37 + Math.floor(i / 7) * 11) % cols, y = (i * 23 + Math.floor(t * (0.7 + (i % 3) * 0.35))) % (rows + 4) - 2; set(g, x, y, i % 4 ? 's' : 'w'); }
  // hills of wool and a wood
  for (let x = 0; x < cols; x++) { const h = floor - 1 + Math.round(Math.sin(x * 0.11 + 1) * 1.6 + Math.sin(x * 0.047) * 2.2); for (let y = h; y < rows - 9; y++) g[y][x] = 'w'; if ((x * 7) % 5 === 0) set(g, x, h + 2 + (x % 3), 'c'); }
  const YX = small ? Math.round(cols / 2 - 18) : Math.round(cols * 0.78 - 17), YY = rows - 54;
  for (const x of small ? [-3, 5, cols - 10, cols - 3] : [2, 12, 23, 47, 58, cols - 12, cols - 24, cols - 3, Math.round(cols * 0.48)]) if (x < YX - 9 || x > YX + 40 || small) stamp(g, PINE, x, floor - 9 + (x % 3), { g: x % 2 ? 'g' : 'g' });
  // border at the hem
  for (let x = 0; x < cols; x++) { for (let y = rows - 9; y < rows; y++) g[y][x] = 't'; g[rows - 9][x] = 'n'; g[rows - 1][x] = x % 2 ? 't' : 'n'; const q = ((x % 10) + 10) % 10; for (const [dx, dy] of [[0, 4], [1, 3], [1, 5], [2, 2], [2, 6], [3, 3], [3, 5], [4, 4], [2, 4]]) if (q === dx) g[rows - 8 + dy][x] = 'w'; if (q === 7) for (const y of [2, 3, 4, 5, 6]) g[rows - 8 + y][x] = y === 4 ? 'w' : 'y'; if (q === 6 || q === 8) g[rows - 4][x] = 'y'; }
  // words
  if (small) { const l = 'AI AGENT ON X'; write(g, l, Math.round((cols - wide(l)) / 2), 14, 's'); write(g, 'TAG ME.', Math.round(cols / 2 - wide('TAG ME.')), 25, 'y', 2); }
  else { const k = cols > 124 ? 2 : 1; write(g, 'AN AI AGENT ON X', 6, 10, 's'); write(g, 'TAG ME.', 5, 23, 'y', k); }
  // him
  const a = s.act, u = a ? (t - s.at) / 1 : 9; let pose = 'rest', ball = true;
  if (a === 'throw') { if (u < 5) pose = 'up'; else if (u < 12) { pose = 'thrown'; ball = false; } else if (u < 18) ball = false; }
  if (a === 'shrug' && u < 14) { pose = 'shrug'; ball = false; } if (a === 'water' && u < 16) pose = 'up';
  yeti(g, YX, YY, { pose, ball, blink: t % 31 < 2, talk: a && u < 14 && Math.floor(u) % 3 === 0 });
  if (a === 'throw' && u >= 5 && u < 16) { const v = (u - 5) / 9, bx = YX + 38 + v * (cols - YX - 30), by = YY + 19 - Math.sin(Math.min(1, v) * 2.4) * 15; oval(g, bx, by, 2.4, 2.2, 'm'); set(g, bx, by + 2, 's'); for (let q = 1; q < 4; q++) set(g, bx - q * 3, by + q, 's'); }
  if (a === 'water' && u < 22) for (let q = 0; q < 7; q++) { const dy = ((u * 3 + q * 9) % 46) - 6; stamp(g, DROP, Math.round(YX - 14 + q * 10), Math.round(dy)); }
  return g;
}

// The hem alone, for pages without the big picture
export function hem(cols) { const g = hero(cols, 60, 0, {}); return g.slice(51); }
// Yan looking over the edge of a card
export function peek() { const full = blank(38, 50, ' '); yeti(full, 2, 4, { ball: false }); return full.slice(0, 25); }
// A patch for everybody, made from the letters of their name
export function patch(name) {
  if (name === HANDLE) { const g = blank(34, 24, 'b'), full = blank(34, 46, 'b'); yeti(full, 0, 0, { ball: false }); for (let y = 0; y < 24; y++) g[y] = full[y + 0]; return g; }
  let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; const r = () => ((h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0) / 4294967296), sets = [['t', 'w', 'y'], ['g', 'w', 's'], ['p', 't', 'w'], ['s', 'n', 'w'], ['y', 'n', 't'], ['b', 'p', 'w']], [a, b, c] = sets[Math.floor(r() * sets.length)], g = blank(9, 10, a);
  for (let y = 1; y < 9; y++) for (let x = 0; x < 5; x++) { const v = r() < 0.46 ? (r() < 0.7 ? b : c) : a; g[y][x] = v; g[y][8 - x] = v; } return g;
}
void WOOL;
