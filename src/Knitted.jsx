// Canvases that look like knitting
import { useEffect, useRef } from 'react';
import { Knit } from './knit.js';
import { hem, hero, patch, peek } from './art.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

function Picture({ grid, cell, ratio = 2, className }) {
  const ref = useRef();
  useEffect(() => { const g = grid(); new Knit(ref.current).size(g[0].length, g.length, cell, ratio).draw(g); }, []); // drawn once, the art never changes
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
export const Band = () => <Picture className="band" grid={() => hem(280)} cell={7} ratio={1.5} />;
export const Peek = () => <Picture className="peek" grid={peek} cell={4.4} />;
export const Face = ({ name }) => <Picture key={name} grid={() => patch(name)} cell={44 / 9} />;

// The big one on the front page. It knits itself in, then snows.
export function Hero() {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current, big = new Knit(canvas), none = { act: null, at: 0 }; let tick = 0, rows = still ? 999 : 0, due = 0, frame, seen = true, width = 0;
    const fit = () => {
      const w = document.documentElement.clientWidth; if (w === width) return; width = w;
      const small = w < 860, cols = small ? Math.min(92, Math.max(74, Math.round(w / 5.3))) : 0, cell = small ? w / cols : Math.max(8.2, Math.min(11.5, w / 142)), c = cols || Math.ceil(w / cell);
      big.size(c, small ? 95 : 66, cell); canvas.style.width = c * cell + 'px'; canvas.style.marginLeft = (w - c * cell) / 2 + 'px'; big.draw(hero(big.cols, big.rows, tick, none), rows || 1);
    };
    const loop = (now) => {
      frame = requestAnimationFrame(loop); const knitting = rows < big.rows; if (now < due || (!seen && !knitting) || (still && !knitting)) return;
      due = now + (knitting ? 16 : 90); if (knitting) rows += 2; else tick++; big.draw(hero(big.cols, big.rows, tick, none), rows);
    };
    const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); eye.observe(canvas);
    fit(); addEventListener('resize', fit); frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', fit); eye.disconnect(); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}
