// Manage the on-chain tipping allowance and per-tip / weekly spending caps for Yan.
import { useState } from 'react';
import { ask, useYan } from './useYan.js';
import { CoinPick, full, read, short } from './money.jsx';
const WEEK = 604800000;

export default function Allowance({ onConnect }) {
  const { info, linked, allowance, coins, now, busy, act } = useYan(), [coin, setCoin] = useState('SUI'), [much, setMuch] = useState('');
  if (!info.live) return <><p className="lead">On-chain tipping isn't live yet. Once deployed, you can fund your bot allowance here.</p>{info.owner && <a className="btn q" href="/setup.html">Finish setup</a>}</>;
  if (!linked) return <><p className="lead">Connect your X account first so Yan knows which posts belong to you.</p><button className="btn" onClick={onConnect}>Connect X</button></>;
  const k = allowance[coin], spent = k && now < k.from + WEEK ? BigInt(k.spent) : 0n, part = k && BigInt(k.week) ? Number((spent * 100n) / BigInt(k.week)) : 0;
  const move = (kind) => act(async (w) => {
    const u = read(much); if (kind !== 'take' && u > BigInt(coins[coin] || 0)) throw new Error(`Not enough ${coin} in your wallet.`); if (kind === 'take' && u > BigInt(k.money)) throw new Error(`Only ${short(k.money)} ${coin} is in your Yan allowance.`);
    if (kind === 'open') await ask('live/account', { coin, id: await w.open(coin, u) }); else await w[kind](coin, k.id, u); setMuch('');
  });
  return <>
    <CoinPick coin={coin} onPick={setCoin} />
    {k ? <>
      <div className="aside"><strong>{short(k.money)} {coin}</strong><span>{k.paused ? 'Tipping balance is paused.' : 'Available for Yan to tip when you tag him.'}</span></div>
      <div className="used"><div style={{ width: Math.min(100, part) + '%' }} /></div><p className="note">{short(spent)} of {short(k.week)} used this week</p>
    </> : <p className="lead">Top up a separate balance for Yan to spend when you tag him on X. Your main wallet stays untouched, and you can withdraw anytime.</p>}
    <form className="line" onSubmit={(e) => { e.preventDefault(); move(k ? 'fill' : 'open'); }}>
      <input type="text" inputMode="decimal" value={much} onChange={(e) => setMuch(e.target.value)} placeholder={coin} aria-label={`Amount in ${coin}`} autoComplete="off" />
      <button className="btn" disabled={busy}>{k ? 'Top up' : 'Deposit'}</button>{k && <button type="button" className="btn q" disabled={busy} onClick={() => move('take')}>Withdraw</button>}
    </form>
    {k && <Limits key={[coin, k.gift, k.week, k.toWater, k.paused].join()} coin={coin} k={k} />}
  </>;
}
function Limits({ coin, k }) {
  const { busy, act } = useYan(), [gift, setGift] = useState(full(k.gift)), [week, setWeek] = useState(full(k.week)), [toWater, setToWater] = useState(k.toWater), [paused, setPaused] = useState(k.paused);
  return (
    <details><summary>Spending caps</summary>
      <form className="rules" onSubmit={(e) => { e.preventDefault(); act((w) => w.rules(coin, k.id, { gift: read(gift), week: read(week), toWater, paused })); }}>
        <label>Max per tip<input type="text" inputMode="decimal" value={gift} onChange={(e) => setGift(e.target.value)} /></label>
        <label>Max per week<input type="text" inputMode="decimal" value={week} onChange={(e) => setWeek(e.target.value)} /></label>
        <label className="full"><input type="checkbox" checked={toWater} onChange={(e) => setToWater(e.target.checked)} />Donate unclaimed tips to clean water</label>
        <label className="full"><input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} />Pause Yan</label>
        <button className="btn b" disabled={busy}>Save limits</button>
      </form>
    </details>
  );
}
