// Small things every money screen needs
import { useState } from 'react';
import { COINS, amount, units } from '../shared.js';
import { useYan } from './useYan.js';

export const full = (v) => amount(v || 0);
export const short = (v) => { const [a, b] = full(v).split('.'), c = b?.slice(0, a.length > 3 ? 1 : 3).replace(/0+$/, ''); return c ? a + '.' + c : a; };
export const read = (text) => { const u = units(text.trim().replace(/,/g, '')); if (!u) throw new Error('Use a number like 5 or 2.5.'); return u; };
export const useCoins = () => { const { info } = useYan(); return Object.keys(COINS).filter((c) => !(COINS[c].mainnetOnly && info.network !== 'mainnet')); };
export const useDollars = () => { const { prices } = useYan(); return (coin, v) => (prices[coin] ? (Number(v || 0) / 1e9) * prices[coin].usd : 0); };
export const dollars = (x) => '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function CoinPick({ coin, onPick }) {
  const list = useCoins(); if (list.length < 2) return null;
  return <div className="coins" role="group" aria-label="Coin">{list.map((c) => <button key={c} type="button" aria-pressed={c === coin} onClick={() => onPick(c)}>{c}</button>)}</div>;
}
export const Wrong = () => { const { err } = useYan(); return err ? <p className="err" role="alert">{err}</p> : null; };
export function Copy({ text, children }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}>{done ? 'Copied' : children}</button>;
}
