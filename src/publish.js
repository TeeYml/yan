// Only for the person who runs Yan: puts the contract on Sui with their own wallet app. Visitors never load this.
import './style.css';
import code from '../move/bytecode.json';
import { getWallets, signTransaction } from '@mysten/wallet-standard';
import { registerSlushWallet } from '@mysten/slush-wallet';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { fromBase64 } from '@mysten/sui/utils';

const $ = (i) => document.getElementById(i), say = (t) => { $('out').textContent = t; };
const ABOUT = { testnet: 'Play money. Set your wallet to Testnet and take free test SUI from faucet.sui.io.', mainnet: 'Real SUI. Do a full round on the test network first. Everybody who made a wallet or set money aside there starts fresh here.' };
let net = 'testnet', now = null, client;

async function ask(b) {
  const r = await fetch('/api/setup/sui', b && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), o = await r.json();
  if (!r.ok) throw new Error(o.say === 'Nothing here.' ? 'Open this page on the computer that runs Yan, at localhost:5190.' : o.say); return o;
}
function choose(n) {
  net = n; client = new SuiGrpcClient({ network: net, baseUrl: `https://fullnode.${net}.sui.io:443` });
  for (const b of $('net').children) b.setAttribute('aria-pressed', String(b.dataset.net === net)); $('about').textContent = ABOUT[net]; list();
}
const list = () => $('w').replaceChildren(...getWallets().get().filter((w) => w.features['standard:connect'] && w.chains.includes('sui:' + net)).map((w) => Object.assign(document.createElement('button'), { className: 'btn', textContent: `Publish with ${w.name}`, onclick: () => go(w) })));
const lock = (on) => { for (const b of [...$('w').children, ...$('net').children]) b.disabled = on; };

async function send(w, account, tx) {
  tx.setSender(account.address); const { bytes, signature } = await signTransaction(w, { account, chain: 'sui:' + net, transaction: { toJSON: () => tx.toJSON({ client }) } });
  const sent = await client.executeTransaction({ transaction: fromBase64(bytes), signatures: [signature] }), { digest } = sent.Transaction ?? sent.FailedTransaction, r = await client.waitForTransaction({ digest, include: { effects: true, objectTypes: true } }), t = r.Transaction ?? r.FailedTransaction;
  if (!t.status.success) throw new Error('Sui turned it down: ' + (t.status.error?.message || 'no reason given')); return t;
}
async function go(w) {
  if (net === 'mainnet' && !confirm('This uses real SUI from your wallet. Go on?')) return; lock(true);
  try {
    const { bot } = await ask(), account = (await w.features['standard:connect'].connect()).accounts[0], a = new Transaction();
    say('Approve the first one: publish.'); a.transferObjects([a.publish({ modules: code.modules, dependencies: code.dependencies })], account.address);
    const t = await send(w, account, a), made = t.effects.changedObjects.filter((o) => o.idOperation === 'Created'), of = (s) => made.find((o) => (t.objectTypes[o.objectId] || '').endsWith(s))?.objectId, pkg = made.find((o) => o.outputState === 'PackageWrite').objectId, yeti = of('::gifts::Yeti'), boss = of('::gifts::Boss');
    say(`Published: ${pkg}\n\nApprove the second one: introduce Yan.`); const b = new Transaction(); b.moveCall({ target: `${pkg}::gifts::change_bot`, arguments: [b.object(boss), b.object(yeti), b.pure.address(bot)] }); b.transferObjects([b.splitCoins(b.gas, [300000000])], bot); await send(w, account, b);
    await ask({ pkg, yeti, network: net }); say(`Done. Yan is on ${net === 'mainnet' ? 'mainnet, with real money' : 'the test network'}.\n\nContract: ${pkg}\nYan's own wallet: ${bot}`);
  } catch (e) { say(e?.message || 'That did not work.'); lock(false); }
}
try { registerSlushWallet('Yan'); } catch { /* the browser's own wallets still work */ }
getWallets().on('register', list); for (const b of $('net').children) b.onclick = () => choose(b.dataset.net);
try { now = (await ask()).now; choose(now ? 'mainnet' : 'testnet'); if (now) say('He is on the test network now.'); } catch (e) { say(e.message); $('net').hidden = true; }
