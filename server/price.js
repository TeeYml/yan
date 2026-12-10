import { COINS } from '../shared.js';
const LLAMA = 'https://coins.llama.fi/', DEX = 'https://api.dexscreener.com/latest/dex/tokens/';
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(u.slice(0, 40) + ' ' + r.status); return r.json(); };

async function llama() {
  const ids = Object.values(COINS).map((c) => 'coingecko:' + c.gecko).join(','), [p, d] = await Promise.all([get(LLAMA + 'prices/current/' + ids), get(LLAMA + 'percentage/' + ids).catch(() => ({ coins: {} }))]), out = {};
  for (const [k, c] of Object.entries(COINS)) { const q = p.coins['coingecko:' + c.gecko]; if (q?.price > 0 && Date.now() / 1000 - q.timestamp < 7200) out[k] = { usd: q.price, day: d.coins['coingecko:' + c.gecko] ?? null }; }
  return out;
}
// The deepest pool, straight from the exchanges
async function dex(k) {
  const { pairs } = await get(DEX + COINS[k].type), best = (pairs || []).filter((p) => p.chainId === 'sui' && p.baseToken.address === COINS[k].type).sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];
  if (!(Number(best?.priceUsd) > 0)) throw new Error('no pool'); return { usd: Number(best.priceUsd), day: best.priceChange?.h24 ?? null };
}
let last = {}, at = 0, busy = null;
export async function price(coin) {
  if (Date.now() - at > 45000) busy ||= (async () => { const [a, b] = await Promise.allSettled([llama(), dex('LOFI')]), now = { ...(a.value || {}), ...(b.value ? { LOFI: b.value } : {}) }; last = now; at = Object.keys(now).length ? Date.now() : Date.now() - 35000; })().finally(() => { busy = null; });
  if (busy) await busy;
  return last[coin] || null; // nothing is better than an old or invented number
}
// A day by the hour or a week by six hours, for the knitted charts
const kept = {}, SPAN = { day: 'span=25&period=1h&searchWidth=30m', week: 'span=29&period=6h&searchWidth=3h' };
export const day = (coin) => past(coin, 'day'), week = (coin) => past(coin, 'week');
async function past(coin, span) {
  const w = kept[coin + span]; if (w && Date.now() - w.at < 600000) return w.list;
  try { const id = 'coingecko:' + COINS[coin].gecko, { coins } = await get(`${LLAMA}chart/${id}?${SPAN[span]}`), list = coins[id].prices.map((p) => p.price).filter((p) => p > 0); if (list.length < 8) return null; kept[coin + span] = { at: Date.now(), list }; return list; } catch { return null; }
}
export const money = (n) => '$' + (n >= 1 ? n.toFixed(2) : n.toPrecision(3).replace(/0+$/, ''));
