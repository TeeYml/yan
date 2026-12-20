// Shared React context for app config, linked X session, on-chain balances and price feeds.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export const Yan = createContext(null);
export const useYan = () => useContext(Yan);

export async function ask(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('Network error. Check your connection and try again.'); }
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(o.say || 'Request failed. Please try again.');
  return o;
}

export function useYanState() {
  const [info, setInfo] = useState(null), [live, setLive] = useState({}), [coins, setCoins] = useState({}), [prices, setPrices] = useState({});
  const [address, setAddress] = useState(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const W = useRef(null), working = useRef(false);

  const fresh = useCallback(async () => {
    const a = W.current?.address() || null, [l, c] = await Promise.allSettled([ask('live'), a ? W.current.fetchBalances() : {}]);
    setAddress(a); if (l.value) setLive(l.value); if (c.value) setCoins(c.value);
    if (l.reason) throw l.reason;
    if (c.reason) { console.error(c.reason); throw new Error('Could not refresh balances from Sui. Try reloading in a moment.'); }
  }, []);
  // Serialize wallet mutations so only one action runs at a time. Returns true on success.
  const act = useCallback(async (f) => {
    if (working.current) return false; working.current = true; setBusy(true); setErr('');
    try { await f(W.current); await fresh(); return true; } catch (e) { setErr(e?.message || 'Something went wrong.'); return false; } finally { working.current = false; setBusy(false); }
  }, [fresh]);

  useEffect(() => { (async () => {
    try {
      const i = await ask('info'), w = await import('./wallet.js'); w.start(i); W.current = w; setInfo(i);
      w.again(); await fresh();
    } catch (e) { setErr(e.message); } setReady(true);
  })(); }, [fresh]);
  useEffect(() => {
    const get = () => !document.hidden && ask('price').then((p) => setPrices(Object.fromEntries(Object.entries(p).filter(([, q]) => q)))).catch(() => {});
    get(); const t = setInterval(get, 60000); return () => clearInterval(t);
  }, []);

  return { info, me: live.me || null, linked: !!address && live.linked === address, taken: !!address && !!live.linked && live.linked !== address, allowance: live.accounts || {}, waiting: live.waiting || [], history: live.history || [], now: live.now || Date.now(), coins, prices, address, ready, busy, err, setErr, act, wallet: W.current };
}
