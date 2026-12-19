// Client-side Sui wallet operations signed via WebAuthn passkeys.
// Private keys remain in the OS/browser authenticator; only public keys and signatures leave the device.
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction, TransactionDataBuilder, coinWithBalance } from '@mysten/sui/transactions';
import { fromBase64, toBase64 } from '@mysten/sui/utils';
import { BrowserPasskeyProvider, PasskeyKeypair, findCommonPublicKey } from '@mysten/sui/keypairs/passkey';
import { COINS, NAME, RULES, WATER, units } from '../shared.js';

const STORAGE_KEY = 'yan-passkey';
const SESSION_KEY = 'yan-open';
let info, client, session = null;

const storage = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, val) {
    try {
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, val);
    } catch { /* ignore storage errors in restricted/private browsing contexts */ }
  },
};

export function start(config) {
  if (info) return;
  info = config;
  client = new SuiGrpcClient({ network: config.network, baseUrl: `https://fullnode.${config.network}.sui.io:443` });
}

// WebAuthn passkey session management
export const canPasskey = () => isSecureContext && !!window.PublicKeyCredential;

const createProvider = () => new BrowserPasskeyProvider(NAME, {
  rp: { id: location.hostname },
  user: { name: `${NAME} wallet`, displayName: `${NAME} wallet` },
  authenticatorSelection: { authenticatorAttachment: undefined, residentKey: 'required', userVerification: 'required' },
});

function saveSession(keypair) {
  const credId = keypair.getCredentialId();
  storage.set(STORAGE_KEY, JSON.stringify([toBase64(keypair.getPublicKey().toRawBytes()), credId ? toBase64(credId) : null]));
  storage.set(SESSION_KEY, '1');
  session = { key: keypair, address: keypair.getPublicKey().toSuiAddress() };
}

function loadStoredKeypair() {
  try {
    const [pk, credId] = JSON.parse(storage.get(STORAGE_KEY));
    return new PasskeyKeypair(fromBase64(pk), createProvider(), credId ? fromBase64(credId) : undefined);
  } catch {
    return null;
  }
}

const formatPasskeyError = (err) => {
  console.error(err);
  return new Error(/NotAllowed|Abort/.test(err?.name)
    ? 'Passkey prompt was cancelled. Try again when ready.'
    : 'Passkey authentication failed in this browser.');
};

export const knowsPasskey = () => !!loadStoredKeypair();

export async function openWallet() {
  const existing = loadStoredKeypair();
  if (existing) return saveSession(existing);
  try {
    saveSession(await PasskeyKeypair.getPasskeyInstance(createProvider()));
  } catch (err) {
    throw formatPasskeyError(err);
  }
}

// Recover an existing passkey on a new device by intersecting the secp256r1 public key candidates from two signatures
export async function findWallet() {
  const provider = createProvider();
  const signChallenge = (idx) => PasskeyKeypair.signAndRecover(provider, new TextEncoder().encode(`${NAME}, find my wallet ${idx}`));
  try {
    const recovered = findCommonPublicKey(await signChallenge(1), await signChallenge(2));
    saveSession(new PasskeyKeypair(recovered.toRawBytes(), provider));
  } catch (err) {
    throw formatPasskeyError(err);
  }
}

export function again() {
  const existing = storage.get(SESSION_KEY) && loadStoredKeypair();
  if (existing) saveSession(existing);
}

export function leave() {
  storage.set(SESSION_KEY, null);
  session = null;
}

export const address = () => session?.address;

export const sign = async (text) => (
  await session.key.signPersonalMessage(new TextEncoder().encode(text)).catch((err) => { throw formatPasskeyError(err); })
).signature;

// Fetch on-chain coin balances for the active wallet address
export async function fetchBalances() {
  const balances = {};
  await Promise.all(Object.entries(COINS).map(async ([symbol, meta]) => {
    if (!(meta.mainnetOnly && info.network !== 'mainnet')) {
      balances[symbol] = (await client.getBalance({ owner: session.address, coinType: meta.type })).balance.balance;
    }
  }));
  return balances;
}

// Build, sign, submit and confirm a Sui transaction
async function submitTx(build) {
  const tx = new Transaction();
  tx.setSender(session.address);
  build(tx);

  let built;
  try {
    built = await tx.build({ client });
  } catch (err) {
    console.error(err);
    throw /insufficient|balance|gas/i.test(err?.message)
      ? new Error('Insufficient balance. Make sure you have enough SUI to cover gas fees.')
      : new Error('Could not reach the Sui network. Nothing was sent.');
  }

  const { bytes, signature } = await session.key.signTransaction(built).catch((err) => { throw formatPasskeyError(err); });
  const digest = TransactionDataBuilder.getDigestFromBytes(built);

  let execErr;
  try {
    await client.executeTransaction({ transaction: fromBase64(bytes), signatures: [signature] });
  } catch (err) {
    execErr = err;
  }

  let res;
  try {
    res = await client.waitForTransaction({ digest, timeout: execErr ? 15000 : 60000, include: { effects: true, objectTypes: true } });
  } catch {
    throw new Error('Transaction confirmation timed out. Refresh in a minute to check if it landed.');
  }

  const result = res.Transaction ?? res.FailedTransaction;
  if (!result.status.success) throw new Error('Transaction failed on-chain. Only the gas fee was spent.');
  return result;
}

const coinInput = (c, n) => coinWithBalance({ type: COINS[c].type, balance: n });
const moveTarget = (fn) => `${info.pkg}::gifts::${fn}`;
const coinTypeArg = (c) => [COINS[c].type];

export const toAddress = (c, n, to) => submitTx((tx) => tx.transferObjects([coinInput(c, n)], to));
export const toWater = (c, n) => toAddress(c, n, WATER);
export const toX = async (c, n, id) => (await submitTx((tx) => tx.moveCall({ target: moveTarget('gift'), typeArguments: coinTypeArg(c), arguments: [coinInput(c, n), tx.pure.u64(id), tx.pure.bool(false), tx.object.clock()] }))).digest;
export const takeBack = async (c, id) => (await submitTx((tx) => tx.moveCall({ target: moveTarget('take_back'), typeArguments: coinTypeArg(c), arguments: [tx.object(id)] }))).digest;

// Bot tipping allowance contract calls
export async function open(c, n) {
  const t = await submitTx((tx) => tx.moveCall({ target: moveTarget('open'), typeArguments: coinTypeArg(c), arguments: [coinInput(c, n), tx.pure.u64(units(RULES[c].gift)), tx.pure.u64(units(RULES[c].week)), tx.pure.bool(false), tx.object.clock()] }));
  return t.effects.changedObjects.find((o) => o.idOperation === 'Created' && /::gifts::Account</.test(t.objectTypes[o.objectId] || '')).objectId;
}
export const fill = (c, id, n) => submitTx((tx) => tx.moveCall({ target: moveTarget('add'), typeArguments: coinTypeArg(c), arguments: [tx.object(id), coinInput(c, n)] }));
export const take = (c, id, n) => submitTx((tx) => tx.transferObjects([tx.moveCall({ target: moveTarget('withdraw'), typeArguments: coinTypeArg(c), arguments: [tx.object(id), tx.pure.u64(n)] })], session.address));
export const rules = (c, id, r) => submitTx((tx) => tx.moveCall({ target: moveTarget('set_limits'), typeArguments: coinTypeArg(c), arguments: [tx.object(id), tx.pure.u64(r.gift), tx.pure.u64(r.week), tx.pure.bool(r.toWater), tx.pure.bool(r.paused)] }));

async function postSponsorClaim(payload) {
  let r;
  try {
    r = await fetch('/api/sponsor-claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Network error. Check your connection and try again.');
  }
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(o.say || 'Sponsored claim failed.');
  return o;
}

async function resolveSponsorAddress() {
  if (info?.sponsorAddress) return info.sponsorAddress;
  try {
    const r = await fetch('/api/sponsor-claim');
    const o = await r.json().catch(() => ({}));
    return o.sponsorAddress || null;
  } catch {
    return null;
  }
}

// Sponsored claim for zero-SUI newcomers using Sui address-balance gas (payment: []).
export async function sponsoredClaim(target) {
  const gifts = Array.isArray(target)
    ? target.filter((g) => g && typeof g === 'object' && g.id && g.coin)
    : target && typeof target === 'object' && target.id && target.coin
      ? [target]
      : [];

  if (gifts.length && session?.address && info?.pkg && info?.yeti) {
    const sponsorAddr = await resolveSponsorAddress();
    if (sponsorAddr) {
      const claimed = [];
      for (const gift of gifts) {
        const tx = new Transaction();
        tx.setSender(session.address);
        tx.setGasOwner(sponsorAddr);
        tx.setGasPayment([]);
        tx.moveCall({
          target: moveTarget('claim'),
          typeArguments: coinTypeArg(gift.coin),
          arguments: [tx.object(info.yeti), tx.object(gift.id), tx.object.clock()],
        });
        let built;
        try {
          built = await tx.build({ client });
        } catch (err) {
          console.error(err);
          throw new Error('Could not reach the Sui network. Nothing was sent.');
        }
        const { bytes, signature } = await session.key.signTransaction(built).catch((err) => { throw formatPasskeyError(err); });
        const res = await postSponsorClaim({ giftId: gift.id, txBytes: bytes, userSignature: signature });
        if (Array.isArray(res.claimed)) claimed.push(...res.claimed);
      }
      return { ok: true, claimed };
    }
  }

  const giftId = typeof target === 'string' ? target : gifts[0]?.id;
  return postSponsorClaim(giftId ? { giftId } : {});
}
