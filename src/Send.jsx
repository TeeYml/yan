import { useEffect, useRef, useState } from 'react';
import qr from 'qrcode-generator';
import { GIFT_DAYS, WATER, amount as fmtAmount } from '../shared.js';
import { ask, useYan } from './useYan.js';
import { CoinPick, Copy, Wrong, full, read, short, useCoins } from './money.jsx';

const MAINNET_RPC = 'https://fullnode.mainnet.sui.io:443';

function parseDigest(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /\/tx\/([1-9A-HJ-NP-Za-km-z]{32,64})/.exec(s) || /^([1-9A-HJ-NP-Za-km-z]{32,64})$/.exec(s);
  return m ? m[1] : '';
}

async function verifyMainnetWaterTx(raw) {
  const digest = parseDigest(raw);
  if (!digest) throw new Error('Paste a valid Sui Mainnet transaction digest or SuiScan link.');
  const r = await fetch(MAINNET_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sui_getTransactionBlock', params: [digest, { showEffects: true, showBalanceChanges: true }] }),
  });
  const o = await r.json();
  const tx = o?.result;
  if (!tx) throw new Error('Transaction not found on Sui Mainnet.');
  if (tx.effects?.status?.status !== 'success') throw new Error('That Mainnet transaction did not succeed.');
  const target = WATER.toLowerCase();
  const hit = (tx.balanceChanges || []).find((c) => {
    const owner = typeof c.owner === 'string' ? c.owner : c.owner?.AddressOwner;
    return owner && owner.toLowerCase() === target && BigInt(c.amount || 0) > 0n;
  });
  if (!hit) throw new Error('No transfer to the Lofi Foundation clean-water address was found in that Mainnet transaction.');
  const sym = (hit.coinType || '').split('::').pop() || 'SUI';
  const dec = sym.toUpperCase() === 'USDC' ? 6 : 9;
  return { digest, amount: fmtAmount(BigInt(hit.amount), dec), coin: sym };
}

function MainnetWaterSupport() {
  const [txInput, setTxInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [verified, setVerified] = useState(null);
  const [err, setErr] = useState('');

  const onVerify = async (e) => {
    e.preventDefault();
    setErr('');
    setVerified(null);
    setChecking(true);
    try {
      setVerified(await verifyMainnetWaterTx(txInput));
    } catch (ex) {
      setErr(ex.message || 'Could not verify Mainnet transaction.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="panel">
      <p className="lead">Yan is currently on <strong>Sui Testnet</strong>, so clean-water sponsorship never debits your Testnet wallet. Fund clean water on <strong>Sui Mainnet</strong> from your own external wallet first:</p>
      <code>{WATER}</code>
      <div className="stack">
        <Copy text={WATER}>Copy Mainnet water address</Copy>
        <a className="btn q" href="https://donate.lofifoundation.com" target="_blank" rel="noopener">Open donate.lofifoundation.com</a>
      </div>
      <form className="stack" onSubmit={onVerify}>
        <label>Already donated on Sui Mainnet? Verify your tx
          <input type="text" value={txInput} onChange={(e) => setTxInput(e.target.value)} placeholder="suiscan.xyz/mainnet/tx/... or digest" autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </label>
        <button className="btn b" disabled={checking || !txInput.trim()}>{checking ? 'Checking Mainnet…' : 'Verify Mainnet donation'}</button>
      </form>
      {verified && <p className="ok">Verified on Sui Mainnet: {verified.amount} {verified.coin} sent to Lofi Foundation clean water.</p>}
      {err && <p className="err">{err}</p>}
      <p className="note">Read-only check against Sui Mainnet. Your Testnet Passkey wallet is never debited.</p>
    </div>
  );
}

// Parse a recipient input as either a 64-hex Sui address or an X handle.
function target(raw) {
  raw = raw.trim(); if (/^0x[0-9a-f]{64}$/i.test(raw)) return { address: raw, say: raw.slice(0, 6) + '…' + raw.slice(-4) };
  const m = /^@?(\w{1,15})$/.exec(raw); if (!m || /^0x/i.test(raw)) throw new Error('Enter an X handle or a full Sui address.'); return { name: m[1].toLowerCase(), say: '@' + m[1] };
}

// Two-step transfer form (enter details -> review & confirm).
export function Send({ water, onDone }) {
  const { coins, info, linked, busy, act, setErr } = useYan(), list = useCoins(), [coin, setCoin] = useState('SUI'), [to, setTo] = useState(''), [much, setMuch] = useState(''), [sure, setSure] = useState(null);
  if (water && info?.network !== 'mainnet') return <MainnetWaterSupport />;
  const next = (e) => { e.preventDefault(); act(async () => {
    const t = water ? { say: 'clean water' } : target(to), amount = read(much); if (amount > BigInt(coins[coin] || 0)) throw new Error(`Not enough ${coin} in your wallet.`);
    if (t.name) { if (!info.live) throw new Error('Tipping by X handle is not enabled yet. You can still send to a Sui address.'); if (!linked) throw new Error('Connect your X account first to tip by handle, or use a Sui address.'); t.id = (await ask('live/find', { name: t.name })).id; }
    setSure({ ...t, amount, coin });
  }); };
  const pay = async () => { const ok = await act(async (w) => { if (water) await w.toWater(sure.coin, sure.amount); else if (sure.address) await w.toAddress(sure.coin, sure.amount, sure.address); else await ask('live/seen', { digest: await w.toX(sure.coin, sure.amount, sure.id) }); setSure(null); setMuch(''); }); if (ok) onDone(); };

  if (sure) return (
    <div className="panel">
      <p className="sure">{full(sure.amount)} {sure.coin} to {sure.say}?</p>
      <p className="note">{sure.name ? `If they haven't connected a wallet yet, the tip stays claimable for ${GIFT_DAYS} days and can be cancelled anytime before they claim.` : water ? 'Direct to the Lofi Foundation clean-water fund.' : 'On-chain transfers are final once confirmed.'}</p>
      <div className="stack"><button className="btn" disabled={busy} onClick={pay}>{busy ? 'Sending…' : 'Confirm & send'}</button><button className="btn q" disabled={busy} onClick={() => { setErr(''); setSure(null); }}>Edit</button></div>
      <Wrong />
    </div>
  );
  return (
    <form className="panel" onSubmit={next}>
      {!water && <label>Recipient<input type="text" value={to} onChange={(e) => setTo(e.target.value)} placeholder="@handle or Sui address" autoCapitalize="none" autoComplete="off" spellCheck={false} /></label>}
      <label>Amount<div className="line"><input type="text" inputMode="decimal" value={much} onChange={(e) => setMuch(e.target.value)} placeholder="0" autoComplete="off" />{list.length > 1 ? <CoinPick coin={coin} onPick={setCoin} /> : <span className="unit">{coin}</span>}</div></label>
      <p className="note">Available: {short(coins[coin])} {coin}{info?.network !== 'mainnet' ? ' (Sui Testnet)' : ''}</p>
      <button className="btn" disabled={busy}>Review</button><Wrong />
    </form>
  );
}

export function Receive() {
  const { address, linked, me, info } = useYan(), ref = useRef();
  const isTestnet = !info || info.network !== 'mainnet';
  useEffect(() => {
    const q = qr(0, 'M'); q.addData(address); q.make(); const c = ref.current, k = q.getModuleCount(), x = c.getContext('2d'); c.width = c.height = (k + 4) * 6; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#121a47';
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (q.isDark(i, j)) x.fillRect((j + 2) * 6, (i + 2) * 6, 6, 6);
  }, [address]);
  return (
    <div className="panel">
      <p className="lead">{linked ? `On X, people just send to @${me.name}. ` : ''}{isTestnet ? 'Sui Testnet only. Send Testnet SUI to this address (do not send Mainnet funds here).' : 'From an exchange or another wallet, send SUI or LOFI on the Sui network to this address.'}</p>
      <canvas ref={ref} className="qr" role="img" aria-label="Your address as a QR code" />
      <code>{address}</code>
      <Copy text={address}>Copy address</Copy>
    </div>
  );
}
