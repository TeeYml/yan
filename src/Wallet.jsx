// Main wallet flow: passkey onboarding/unlock -> X handle linking -> tabbed wallet dashboard.
import { useState } from 'react';
import { promise } from '../shared.js';
import { ask, useYan } from './useYan.js';
import { Wrong, dollars, short, useCoins, useDollars } from './money.jsx';
import { Receive, Send } from './Send.jsx';
import Allowance from './Allowance.jsx';
import Activity from './Activity.jsx';

export default function Wallet() {
  const { ready, info, address, linked, err } = useYan(), [later, setLater] = useState(false);
  if (!ready || !info) return <section className="label"><p>{err || 'Loading wallet…'}</p></section>;
  if (!address) return <SignIn />;
  if (info.live && !linked && !later) return <ConnectX onLater={() => setLater(true)} />;
  return <WalletPanel onConnect={() => setLater(false)} />;
}

function SignIn() {
  const { wallet, info, busy, act } = useYan(), able = wallet.canPasskey(), known = wallet.knowsPasskey();
  return (
    <section className="label">
      <h2>{known ? 'Unlock your wallet' : 'Create your Passkey wallet'}</h2>
      <p className="lead">Secured by a WebAuthn passkey in your browser or OS keychain, with no seed phrase required. Yan can only spend what you top up for him.{info?.network !== 'mainnet' ? ' Running on Sui Testnet (no real funds needed).' : ''}</p>
      {able ? <div className="stack">
        <button className="btn" disabled={busy} onClick={() => act((w) => w.openWallet())}>{busy ? 'Working…' : known ? 'Unlock with Passkey' : 'Create your Passkey wallet'}</button>
        {!known && <button className="btn q" disabled={busy} onClick={() => act((w) => w.findWallet())}>Recover on this device</button>}
      </div> : <p className="note">WebAuthn passkeys aren't supported in this browser.</p>}
      <p className="note">Keep your passkey backed up via iCloud Keychain or your password manager; it's the sole key to this wallet.</p>
      <Wrong />
    </section>
  );
}

function ConnectX({ onLater }) {
  const { me, taken, busy, act, setErr } = useYan();
  const link = () => act(async (w) => { const { once } = await ask('live/once', {}), wallet = w.address(); await ask('live/link', { wallet, once, signature: await w.sign(promise(me, wallet, once)) }); });
  return (
    <section className="label">
      <h2>{me ? `Link @${me.name}?` : 'Connect your X account'}</h2>
      <p className="lead">{taken ? `@${me.name} is already linked to a different wallet. Sign out and unlock that wallet instead.` : me ? 'Sign once to confirm ownership. Any tips sent to this handle will land straight in this wallet.' : 'Link your X handle so friends can tip you by username and Yan recognizes your commands.'}</p>
      <div className="stack">
        {!me ? <a className="btn" href="/auth/x">Connect X</a> : taken ? <SignOut className="btn" /> : <button className="btn" disabled={busy} onClick={link}>{busy ? 'Linking…' : `Yes, link @${me.name}`}</button>}
        <button className="btn q" onClick={() => { setErr(''); onLater(); }}>Skip for now</button>
      </div>
      <Wrong />
    </section>
  );
}
const SignOut = ({ className }) => { const { act, busy } = useYan(); return <button className={className} disabled={busy} onClick={() => act(async (w) => { await w.leave(); await ask('live/out', {}); })}>Sign out</button>; };

const TITLES = { send: 'Send', receive: 'Receive', water: 'Support clean water' }, TABS = { wallet: 'Wallet', yan: 'Yan', activity: 'Activity' };
function WalletPanel({ onConnect }) {
  const { me, linked, info, coins, allowance, prices, busy, setErr } = useYan(), list = useCoins(), usd = useDollars(), [tab, setTab] = useState('wallet'), [open, setOpen] = useState(null);
  const show = (p) => { setErr(''); setOpen(p); }, all = list.reduce((x, c) => x + usd(c, coins[c]) + usd(c, allowance[c]?.money), 0);
  if (open) return <section className="wallet-card"><header className="back"><button onClick={() => show(null)} disabled={busy}>Back</button><h2>{TITLES[open]}</h2></header>{open === 'receive' ? <Receive /> : <Send water={open === 'water'} onDone={() => show(null)} />}</section>;
  return (
    <section className="wallet-card">
      <div className="front">
        <div className="owner"><b>{linked ? '@' + me.name : 'Your wallet'}</b>{info.network !== 'mainnet' && <span>Testnet</span>}<SignOut /></div>
        <strong>{prices.SUI ? dollars(all) : `${short(coins.SUI)} SUI`}</strong>
      </div>
      <div className="tabs" role="tablist">{Object.entries(TABS).map(([t, name]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setErr(''); setTab(t); }}>{name}</button>)}</div>
      <div className="inside">{tab === 'yan' ? <Allowance onConnect={onConnect} /> : tab === 'activity' ? <Activity /> : <Coins onOpen={show} onConnect={onConnect} />}<Wrong /></div>
    </section>
  );
}
function Coins({ onOpen, onConnect }) {
  const { coins, prices, info, linked, waiting, address, busy, act } = useYan(), usd = useDollars();
  return <>
    <div className="do"><button onClick={() => onOpen('send')}>Send</button><button onClick={() => onOpen('receive')}>Receive</button><button onClick={() => onOpen('water')}>Water</button></div>
    <ul className="coinlist">{useCoins().map((c) => <li key={c}><b className={'c' + c}>{c[0]}</b><div><b>{c}</b></div><div><b>{short(coins[c])}</b>{prices[c] && <span>{dollars(usd(c, coins[c]))}</span>}</div></li>)}</ul>
    {linked && waiting.length > 0 && info.sponsored && !BigInt(coins.SUI || 0) && (
      <button className="btn" disabled={busy} onClick={() => act((w) => w.sponsoredClaim(waiting))}>
        {busy ? 'Claiming…' : `Claim ${waiting.length} waiting gift${waiting.length > 1 ? 's' : ''} (gas-free)`}
      </button>
    )}
    {info.network !== 'mainnet' && !BigInt(coins.SUI || 0) && <a className="btn q" href={'https://faucet.sui.io/?address=' + address} target="_blank" rel="noopener">Get free testnet SUI</a>}
    {info.network === 'mainnet' && !BigInt(coins.SUI || 0) && <button className="btn" onClick={() => onOpen('receive')}>Add SUI to start</button>}
    {info.live && !linked && <button className="btn q" onClick={onConnect}>Connect X account</button>}
  </>;
}
