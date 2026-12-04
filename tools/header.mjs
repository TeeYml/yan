// The header of @yantheyeti on X, 1500 x 600 (X shows it 2.5 to 1, some places crop it to 3 to 1).
// Lower left stays empty: X puts his round picture there. Nothing that matters is in the outer 50 pixels.
import fs from 'node:fs'; import { png } from '../server/picture.js'; import { blank, set, stamp, write, oval } from '../src/knit.js'; import { yeti, PINE } from '../src/art.js';
const C = 150, R = 75, g = blank(C, R, 'n'), hem = R - 15, floor = hem - 4;
for (let i = 0; i < 190; i++) set(g, (i * 37 + Math.floor(i / 7) * 11) % C, (i * 23 + (i % 5) * 3) % R, i % 4 ? 's' : 'w');
for (let x = 0; x < C; x++) { const h = floor - Math.round(Math.sin(x * 0.075 + 4) * 2 + Math.sin(x * 0.03) * 2); for (let y = h; y < R; y++) g[y][x] = (x + y * 3) % 11 ? 'w' : 'c'; }
for (const x of [44, 55, 67, 80, 91, 138]) stamp(g, PINE, x, floor - 9 + (x % 3));
yeti(g, 101, hem - 45, { pose: 'thrown', ball: false }); oval(g, 143, 20, 2.4, 2.2, 'm');
for (let y = 10; y < 43; y++) for (let x = 4; x < 98; x++) g[y][x] = 'n'; // no snow behind the words
write(g, 'AN AI AGENT ON X', 8, 12, 's'); write(g, 'TAG ME.', 7, 25, 'y', 2);
for (let x = 0; x < C; x++) { for (let y = hem; y < R; y++) g[y][x] = y > hem + 10 ? 'n' : 't'; g[hem][x] = 'n'; g[hem + 10][x] = x % 2 ? 't' : 'n'; g[hem + 12][x] = x % 4 < 2 ? 'y' : 'n'; const q = x % 8; for (const [dx, dy] of [[1, 3], [2, 2], [2, 4], [3, 1], [3, 5], [4, 2], [4, 4], [5, 3], [3, 3]]) if (q === dx) g[hem + 2 + dy][x] = 'w'; if (q === 7) for (const y of [2, 3, 4]) g[hem + 2 + y][x] = 'y'; }
fs.writeFileSync(process.argv[2], png(g, 10, 8));
