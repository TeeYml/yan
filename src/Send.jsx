import { useEffect, useRef, useState } from 'react';
import qr from 'qrcode-generator';
import { GIFT_DAYS } from '../shared.js';
import { ask, useYan } from './useYan.js';
import { CoinPick, Copy, Wrong, full, read, short, useCoins } from './money.jsx';

// Parse a recipient input as either a 64-hex Sui address or an X handle.
function target(raw) {
  raw = raw.trim(); if (/^0x[0-9a-f]{64}$/i.test(raw)) return { address: raw, say: raw.slice(0, 6) + '…' + raw.slice(-4) };
  const m = /^@?(\w{1,15})$/.exec(raw); if (!m || /^0x/i.test(raw)) throw new Error('Enter an X handle or a full Sui address.'); return { name: m[1].toLowerCase(), say: '@' + m[1] };
}

// Two-step transfer form (enter details -> review & confirm).
export function Send({ water, onDone }) {
  const { coins, info, linked, busy, act, setErr } = useYan(), list = useCoins(), [coin, setCoin] = useState('SUI'), [to, setTo] = useState(''), [much, setMuch] = useState(''), [sure, setSure] = useState(null);
  const next = (e) => { e.preventDefault(); act(async () => {
    const t = water ? { say: 'clean water' } : target(to), amount = read(much); if (amount > BigInt(coins[coin] || 0)) throw new Error(`Not enough ${coin} in your wallet.`);
    if (t.name) { if (!info.live) throw new Error('Tipping by X handle is not enabled yet. You can still send to a Sui address.'); if (!linked) throw new Error('Connect your X account first to tip by handle, or use a Sui address.'); t.id = (await ask('live/find', { name: t.name })).id; }
    setSure({ ...t, amount, coin });
  }); };
  const pay = async () => { const ok = await act(async (w) => { if (water) await w.toWater(sure.coin, sure.amount); else if (sure.address) await w.toAddress(sure.coin, sure.amount, sure.address); else await ask('live/seen', { digest: await w.toX(sure.coin, sure.amount, sure.id) }); setSure(null); setMuch(''); }); if (ok) onDone(); };

  if (sure) return (
    <div className="panel">
      <p className="sure">{full(sure.amount)} {sure.coin} to {sure.say}?</p>
      <p className="note">{sure.name ? `If they haven't connected a wallet yet, the tip stays claimable for ${GIFT_DAYS} days and can be cancelled anytime before they claim.` : water ? 'Direct to the Lofi Foundation clean-water fund.' + (info.network !== 'mainnet' ? ' Testnet funds have no real value.' : '') : 'On-chain transfers are final once confirmed.'}</p>
      <div className="stack"><button className="btn" disabled={busy} onClick={pay}>{busy ? 'Sending…' : 'Confirm & send'}</button><button className="btn q" disabled={busy} onClick={() => { setErr(''); setSure(null); }}>Edit</button></div>
      <Wrong />
    </div>
  );
  return (
    <form className="panel" onSubmit={next}>
      {!water && <label>Recipient<input type="text" value={to} onChange={(e) => setTo(e.target.value)} placeholder="@handle or Sui address" autoCapitalize="none" autoComplete="off" spellCheck={false} /></label>}
      <label>Amount<div className="line"><input type="text" inputMode="decimal" value={much} onChange={(e) => setMuch(e.target.value)} placeholder="0" autoComplete="off" />{list.length > 1 ? <CoinPick coin={coin} onPick={setCoin} /> : <span className="unit">{coin}</span>}</div></label>
      <p className="note">Available: {short(coins[coin])} {coin}</p>
      <button className="btn" disabled={busy}>Review</button><Wrong />
    </form>
  );
}

export function Receive() {
  const { address, linked, me } = useYan(), ref = useRef();
  useEffect(() => {
    const q = qr(0, 'M'); q.addData(address); q.make(); const c = ref.current, k = q.getModuleCount(), x = c.getContext('2d'); c.width = c.height = (k + 4) * 6; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#121a47';
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (q.isDark(i, j)) x.fillRect((j + 2) * 6, (i + 2) * 6, 6, 6);
  }, [address]);
  return <div className="panel"><p className="lead">{linked ? `On X, people just send to @${me.name}. ` : ''}From an exchange or another wallet, send SUI or LOFI on the Sui network to this address.</p><canvas ref={ref} className="qr" role="img" aria-label="Your address as a QR code" /><code>{address}</code><Copy text={address}>Copy address</Copy></div>;
}
