// The real thing: the same questions as the pretend ledger, answered by Sui
import fs from 'node:fs';
import { SuiGrpcClient } from '@mysten/sui/grpc'; import { Transaction, TransactionDataBuilder } from '@mysten/sui/transactions'; import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519'; import { verifyPersonalMessageSignature } from '@mysten/sui/verify'; import { bcs } from '@mysten/sui/bcs'; import { fromBase64, normalizeSuiAddress, normalizeStructTag, isValidSuiAddress } from '@mysten/sui/utils';
import { COINS, GIFT_DAYS, promise } from '../shared.js';
import { Refused, totals } from './ledger.js';

const ACCOUNT = bcs.struct('Account', { id: bcs.Address, owner: bcs.Address, money: bcs.u64(), gift: bcs.u64(), week: bcs.u64(), from: bcs.u64(), spent: bcs.u64(), paused: bcs.bool(), toWater: bcs.bool() });
const GIFT = bcs.struct('Gift', { id: bcs.Address, from: bcs.Address, to: bcs.u64(), money: bcs.u64(), until: bcs.u64(), toWater: bcs.bool() });
const WHY = { 2: 'paused', 3: 'gift', 4: 'week', 5: 'empty', 6: 'served', 7: 'link', 9: 'amount', 12: 'gone' }; // the numbers in gifts.move
const CLOCK_ID = normalizeSuiAddress('0x6');
const MAX_SPONSOR_BUDGET = 30_000_000n;
const MAX_SPONSOR_PRICE = 10_000n;

function resolveObjectArg(data, arg) {
  if (!arg || arg.$kind !== 'Input') return null;
  const input = data.inputs?.[arg.Input];
  if (!input) return null;
  if (input.$kind === 'UnresolvedObject' && input.UnresolvedObject?.objectId) {
    return normalizeSuiAddress(input.UnresolvedObject.objectId);
  }
  if (input.$kind !== 'Object') return null;
  const obj = input.Object;
  const raw = obj?.SharedObject?.objectId || obj?.ImmOrOwnedObject?.objectId || obj?.Receiving?.objectId;
  return raw ? normalizeSuiAddress(raw) : null;
}

// Gate for /api/sponsor-claim: only a single `gifts::claim` paid from sponsor address balance.
export function validateSponsoredClaim({ tx, pkg, yeti, allowedGifts, expectedSender, expectedGasOwner }) {
  if (!tx || !pkg || !yeti) throw new Refused('what');
  const data = tx.getData();
  if (expectedSender && normalizeSuiAddress(data.sender || '') !== normalizeSuiAddress(expectedSender)) throw new Refused('link');
  const gas = data.gasData || {};
  if (expectedGasOwner && (!gas.owner || normalizeSuiAddress(gas.owner) !== normalizeSuiAddress(expectedGasOwner))) throw new Refused('what');
  if (!Array.isArray(gas.payment) || gas.payment.length !== 0) throw new Refused('what');
  if (gas.budget != null) {
    let budget; try { budget = BigInt(gas.budget); } catch { throw new Refused('what'); }
    if (budget <= 0n || budget > MAX_SPONSOR_BUDGET) throw new Refused('what');
  }
  if (gas.price != null) {
    let price; try { price = BigInt(gas.price); } catch { throw new Refused('what'); }
    if (price <= 0n || price > MAX_SPONSOR_PRICE) throw new Refused('what');
  }
  const commands = data.commands || [];
  if (commands.length !== 1 || commands[0].$kind !== 'MoveCall') throw new Refused('what');
  const call = commands[0].MoveCall;
  if (normalizeSuiAddress(call.package) !== normalizeSuiAddress(pkg) || call.module !== 'gifts' || call.function !== 'claim') throw new Refused('what');
  if (!Array.isArray(call.typeArguments) || call.typeArguments.length !== 1 || !Array.isArray(call.arguments) || call.arguments.length !== 3) throw new Refused('what');
  const yetiArg = resolveObjectArg(data, call.arguments[0]);
  const giftArg = resolveObjectArg(data, call.arguments[1]);
  const clockArg = resolveObjectArg(data, call.arguments[2]);
  if (yetiArg !== normalizeSuiAddress(yeti) || clockArg !== CLOCK_ID || !giftArg) throw new Refused('what');
  const gift = (allowedGifts || []).find((g) => g.state === 'waiting' && normalizeSuiAddress(g.id) === giftArg);
  if (!gift) throw new Refused('gone');
  const coinMeta = COINS[gift.coin];
  if (!coinMeta || normalizeStructTag(call.typeArguments[0]) !== normalizeStructTag(coinMeta.type)) throw new Refused('coin');
  return gift;
}

export function botKey(file, given) {
  if (given) return Ed25519Keypair.fromSecretKey(given.trim()); // a host that has no disk of its own
  if (!fs.existsSync(file)) fs.writeFileSync(file, Ed25519Keypair.generate().getSecretKey(), { mode: 0o600 });
  return Ed25519Keypair.fromSecretKey(fs.readFileSync(file, 'utf8').trim());
}

export class Chain {
  constructor({ network, pkg, yeti, key, db }) { this.client = new SuiGrpcClient({ network, baseUrl: `https://fullnode.${network}.sui.io:443` }); Object.assign(this, { pkg, yeti, key, db, network }); this.now = Date.now; this.line = Promise.resolve(); }
  has(coin) { return !(COINS[coin].mainnetOnly && this.network !== 'mainnet'); }
  begun(post) { const d = this.db.data; return Object.keys(d.pending).some((k) => k.startsWith(post + ':')) || Object.values(d.gifts).some((g) => g.post === post); }
  async linked(x) { return this.db.data.links[x]?.wallet || null; }
  async account(x, coin) {
    const l = this.db.data.links[x], id = l && this.db.data.accounts[l.wallet + coin]; if (!id) return null;
    const { object } = await this.client.getObject({ objectId: id, include: { content: true } }), k = ACCOUNT.parse(object.content);
    return { id, owner: k.owner, coin, money: BigInt(k.money), gift: BigInt(k.gift), week: BigInt(k.week), from: Number(k.from), spent: BigInt(k.spent), paused: k.paused, toWater: k.toWater };
  }
  // The app tells us about a new account. We only believe what is on Sui.
  async meet(x, coin, id) {
    const l = this.db.data.links[x]; if (!l || !this.has(coin) || !isValidSuiAddress(id)) throw new Refused('link');
    const { object } = await this.client.getObject({ objectId: id, include: { content: true } });
    if (normalizeStructTag(object.type) !== normalizeStructTag(`${this.pkg}::gifts::Account<${COINS[coin].type}>`) || normalizeSuiAddress(ACCOUNT.parse(object.content).owner) !== l.wallet) throw new Refused('account');
    this.db.data.accounts[l.wallet + coin] = id; this.db.save();
  }
  // Serialize bot transactions so they don't collide on gas coins from the bot wallet
  run(label, build, done) { const go = this.line.then(() => this.#run(label, build, done)); this.line = go.catch(() => {}); return go; }
  async #run(label, build, done) {
    const p = this.db.data.pending; let it = p[label];
    if (!it) {
      const tx = new Transaction(); tx.setSender(this.key.toSuiAddress()); build(tx);
      let bytes; try { bytes = await tx.build({ client: this.client }); } catch (e) { throw this.#why(e.executionError) || e; }
      it = { digest: TransactionDataBuilder.getDigestFromBytes(bytes), ...(await this.key.signTransaction(bytes)), at: Date.now() };
      p[label] = it; this.db.save(); // written down before it is sent: after a crash the very same bytes go out again, and Sui takes them once
    }
    let no; try { await this.client.executeTransaction({ transaction: fromBase64(it.bytes), signatures: [it.signature] }); } catch (e) { no = e; }
    let r; try { r = await this.client.waitForTransaction({ digest: it.digest, timeout: 45000, include: { effects: true, objectTypes: true } }); }
    catch (e) { if (no && Date.now() - it.at > 86400000 * 2) { delete p[label]; this.db.save(); } throw no || e; }
    const t = r.Transaction ?? r.FailedTransaction; delete p[label];
    if (!t.status.success) { this.db.save(); throw this.#why(t.status.error) || new Error('Sui said no: ' + t.status.error?.message); }
    done?.(t); this.db.save(); return t;
  }
  #why(e) { const c = e?.MoveAbort?.abortCode; return c !== undefined && WHY[c] ? new Refused(WHY[c]) : null; }
  #args(tx, k, from, coin, n, post, part, to) { return [tx.object(this.yeti), tx.object(k.id), tx.pure.u64(from.id), ...(to ? [tx.pure.u64(to.id)] : []), tx.pure.u64(n), tx.pure.u64(post), tx.pure.u8(part), tx.object.clock()]; }

  async send(from, to, coin, n, post, part) {
    if (!this.has(coin)) throw new Refused('coin');
    const k = await this.account(from.id, coin); if (!k) throw new Refused('account'); let id;
    await this.run(`${post}:${part}`, (tx) => tx.moveCall({ target: `${this.pkg}::gifts::send`, typeArguments: [COINS[coin].type], arguments: this.#args(tx, k, from, coin, n, post, part, to) }), (t) => {
      id = t.effects.changedObjects.find((o) => o.idOperation === 'Created' && /::gifts::Gift</.test(t.objectTypes[o.objectId] || '')).objectId;
      this.db.data.gifts[id] = { id, from, to, coin, amount: String(n), at: Date.now(), until: Date.now() + GIFT_DAYS * 86400000, toWater: k.toWater, state: 'waiting', post, digest: t.digest };
    });
    if (this.db.data.links[to.id]) await this.claimOne(id).catch((e) => console.error('It is sent, claiming comes later:', e.message));
    return this.db.data.gifts[id];
  }
  async give(from, coin, n, post, part) {
    if (!this.has(coin)) throw new Refused('coin');
    const k = await this.account(from.id, coin); if (!k) throw new Refused('account'); let id;
    await this.run(`${post}:${part}`, (tx) => tx.moveCall({ target: `${this.pkg}::gifts::to_water`, typeArguments: [COINS[coin].type], arguments: this.#args(tx, k, from, coin, n, post, part) }), (t) => {
      const d = this.db.data; id = t.digest; d.water[coin] = String(BigInt(d.water[coin] || 0) + n); d.gifts[id] = { id, from, to: null, coin, amount: String(n), at: Date.now(), state: 'water', post, digest: t.digest };
    });
    return this.db.data.gifts[id];
  }
  async postBounty(from, coin, n, topic, post, part) {
    if (!this.has(coin)) throw new Refused('coin');
    const k = await this.account(from.id, coin); if (!k) throw new Refused('account'); let id;
    const topicBytes = Array.from(new TextEncoder().encode(topic || ''));
    await this.run(`${post}:${part}`, (tx) => tx.moveCall({
      target: `${this.pkg}::gifts::post_bounty`,
      typeArguments: [COINS[coin].type],
      arguments: [tx.object(this.yeti), tx.object(k.id), tx.pure.u64(from.id), tx.pure.u64(n), tx.pure.vector('u8', topicBytes), tx.pure.u64(post), tx.pure.u8(part), tx.object.clock()],
    }), (t) => {
      const d = this.db.data; d.bounties ||= {};
      id = t.effects.changedObjects.find((o) => o.idOperation === 'Created' && /::gifts::Bounty</.test(t.objectTypes[o.objectId] || ''))?.objectId || t.digest;
      const b = { id, kind: 'bounty', from, to: null, coin, amount: String(n), topic: topic || '', at: Date.now(), toWater: k.toWater, state: 'open', post, digest: t.digest };
      d.bounties[id] = b; d.gifts[id] = b;
    });
    return this.db.data.bounties[id];
  }
  async awardBounty(from, winner, bountyId) {
    const d = this.db.data; d.bounties ||= {};
    const b = bountyId ? d.bounties[bountyId] : Object.values(d.bounties).filter((q) => q.from.id === from.id && q.state === 'open').sort((a, c) => c.at - a.at)[0];
    if (!b || b.state !== 'open' || b.from.id !== from.id) throw new Refused('noBounty');
    if (winner.id === from.id) throw new Refused('self');
    await this.run('award:' + b.id, (tx) => tx.moveCall({
      target: `${this.pkg}::gifts::award_bounty`,
      typeArguments: [COINS[b.coin].type],
      arguments: [tx.object(this.yeti), tx.object(b.id), tx.pure.u64(from.id), tx.pure.u64(winner.id), tx.object.clock()],
    }), (t) => {
      const createdGift = t.effects.changedObjects.find((o) => o.idOperation === 'Created' && /::gifts::Gift</.test(t.objectTypes[o.objectId] || ''));
      b.state = 'awarded'; b.to = winner; b.awardDigest = t.digest;
      if (createdGift) {
        b.direct = false; b.giftId = createdGift.objectId;
        d.gifts[createdGift.objectId] = { id: createdGift.objectId, from, to: winner, coin: b.coin, amount: b.amount, at: Date.now(), until: Date.now() + GIFT_DAYS * 86400000, toWater: b.toWater, state: 'waiting', post: b.post, bountyId: b.id, digest: t.digest };
      } else {
        b.direct = true;
      }
      if (d.gifts[b.id]) Object.assign(d.gifts[b.id], { state: 'awarded', to: winner, direct: b.direct, awardDigest: t.digest });
    });
    return b;
  }
  async refundBounty(from, bountyId) {
    const d = this.db.data; d.bounties ||= {};
    const b = bountyId ? d.bounties[bountyId] : Object.values(d.bounties).filter((q) => q.from.id === from.id && q.state === 'open').sort((a, c) => c.at - a.at)[0];
    if (!b || b.state !== 'open' || b.from.id !== from.id) throw new Refused('noBounty');
    await this.run('refund:' + b.id, (tx) => tx.moveCall({
      target: `${this.pkg}::gifts::refund_bounty`,
      typeArguments: [COINS[b.coin].type],
      arguments: [tx.object(this.yeti), tx.object(b.id), tx.pure.u64(from.id)],
    }), (t) => {
      b.state = 'refunded'; b.refundDigest = t.digest;
      if (d.gifts[b.id]) Object.assign(d.gifts[b.id], { state: 'refunded', refundDigest: t.digest });
    });
    return b;
  }
  attachWalrus(ids, walrus) {
    if (!walrus?.blobId) return;
    const d = this.db.data; let changed = false;
    for (const id of ids) {
      if (d.gifts?.[id]) { d.gifts[id].walrusBlobId = walrus.blobId; d.gifts[id].walrusUrl = walrus.url; changed = true; }
      if (d.bounties?.[id]) { d.bounties[id].walrusBlobId = walrus.blobId; d.bounties[id].walrusUrl = walrus.url; changed = true; }
    }
    if (changed) this.db.save();
  }
  async sponsorClaim(x, { giftId, txBytes, userSignature, sponsorKey } = {}) {
    if (!sponsorKey) throw new Refused('soon');
    const wallet = await this.linked(x.id);
    if (!wallet) throw new Refused('link');
    const allowed = await this.waiting(x.id);
    if (!allowed.length) throw new Refused('gone');
    const sponsorAddress = sponsorKey.toSuiAddress();

    // Path A: user submitted a pre-built, user-signed sponsored transaction to co-sign & execute
    if (txBytes) {
      if (typeof txBytes !== 'string' || typeof userSignature !== 'string' || !userSignature) throw new Refused('what');
      const raw = fromBase64(txBytes);
      let tx; try { tx = Transaction.from(raw); } catch { throw new Refused('what'); }
      const gift = validateSponsoredClaim({ tx, pkg: this.pkg, yeti: this.yeti, allowedGifts: allowed, expectedSender: wallet, expectedGasOwner: sponsorAddress });
      const { bytes, signature: sponsorSig } = await sponsorKey.signTransaction(raw);
      const digest = TransactionDataBuilder.getDigestFromBytes(raw);
      await this.client.executeTransaction({ transaction: fromBase64(bytes), signatures: [userSignature, sponsorSig] });
      const r = await this.client.waitForTransaction({ digest, timeout: 45000, include: { effects: true } });
      const t = r.Transaction ?? r.FailedTransaction;
      if (!t.status.success) throw this.#why(t.status.error) || new Error('Sponsored claim failed');
      gift.state = 'claimed'; gift.claimDigest = t.digest; this.db.save();
      return [{ giftId: gift.id, digest: t.digest }];
    }

    // Path B: server builds & sponsors the `gifts::claim` call(s) directly for the verified X account's waiting gift(s)
    const targets = giftId ? allowed.filter((g) => normalizeSuiAddress(g.id) === normalizeSuiAddress(giftId)) : allowed;
    if (!targets.length) throw new Refused('gone');
    const claimed = [];
    for (const gift of targets) {
      const tx = new Transaction();
      tx.setSender(sponsorAddress);
      tx.setGasOwner(sponsorAddress);
      tx.setGasPayment([]);
      tx.moveCall({ target: `${this.pkg}::gifts::claim`, typeArguments: [COINS[gift.coin].type], arguments: [tx.object(this.yeti), tx.object(gift.id), tx.object.clock()] });
      validateSponsoredClaim({ tx, pkg: this.pkg, yeti: this.yeti, allowedGifts: allowed, expectedSender: sponsorAddress, expectedGasOwner: sponsorAddress });
      const bytes = await tx.build({ client: this.client });
      const { bytes: b64, signature } = await sponsorKey.signTransaction(bytes);
      const digest = TransactionDataBuilder.getDigestFromBytes(bytes);
      await this.client.executeTransaction({ transaction: fromBase64(b64), signatures: [signature] });
      const r = await this.client.waitForTransaction({ digest, timeout: 45000, include: { effects: true } });
      const t = r.Transaction ?? r.FailedTransaction;
      if (!t.status.success) throw this.#why(t.status.error) || new Error('Sponsored claim failed');
      gift.state = 'claimed'; gift.claimDigest = t.digest; this.db.save();
      claimed.push({ giftId: gift.id, digest: t.digest });
    }
    return claimed;
  }
  // Things a wallet did by itself: we are told the number of the transaction and read the rest on Sui
  async seen(x, digest) {
    const w = this.db.data.links[x.id]?.wallet; if (!w || !/^[1-9A-HJ-NP-Za-km-z]{40,50}$/.test(digest)) throw new Refused('link');
    const r = await this.client.waitForTransaction({ digest, timeout: 20000, include: { effects: true, objectTypes: true, transaction: true, events: true } }), t = r.Transaction ?? r.FailedTransaction; if (!t.status.success || normalizeSuiAddress(t.transaction.sender) !== w) throw new Refused('gone');
    const d = this.db.data, ours = (t.events || []).filter((e) => normalizeSuiAddress(e.packageId) === normalizeSuiAddress(this.pkg)); let fresh = null;
    for (const o of t.effects.changedObjects) {
      const coin = Object.keys(COINS).find((c) => normalizeStructTag(t.objectTypes[o.objectId] || '0x0::a::a') === normalizeStructTag(`${this.pkg}::gifts::Gift<${COINS[c].type}>`));
      if (o.idOperation === 'Deleted' && d.gifts[o.objectId]?.state === 'waiting' && ours.some((e) => e.eventType.endsWith('::gifts::Returned'))) d.gifts[o.objectId].state = 'taken back';
      if (o.idOperation === 'Created' && coin && !d.gifts[o.objectId]) { const { object } = await this.client.getObject({ objectId: o.objectId, include: { content: true } }), g = GIFT.parse(object.content), to = d.names?.[g.to] || Object.entries(d.links).filter(([i]) => i === g.to).map(([, l]) => l.name)[0]; d.gifts[o.objectId] = fresh = { id: o.objectId, from: { id: x.id, name: x.name }, to: { id: g.to, name: to || 'someone' }, coin, amount: g.money, at: Date.now(), until: Number(g.until), toWater: g.toWater, state: 'waiting', digest }; }
    }
    this.db.save(); if (fresh && d.links[fresh.to.id]) await this.claimOne(fresh.id).catch((e) => console.error('Claiming comes later:', e.message));
  }
  async undo(from) {
    const g = Object.values(this.db.data.gifts).filter((q) => q.from.id === from.id && q.state === 'waiting').sort((a, b) => b.at - a.at)[0]; if (!g) throw new Refused('gone');
    await this.run('undo:' + g.id, (tx) => tx.moveCall({ target: `${this.pkg}::gifts::undo`, typeArguments: [COINS[g.coin].type], arguments: [tx.object(this.yeti), tx.object(g.id), tx.pure.u64(from.id)] }), () => { g.state = 'taken back'; }); return g;
  }
  async claimOne(id) { const g = this.db.data.gifts[id]; if (g?.state !== 'waiting') return; await this.run('claim:' + id, (tx) => tx.moveCall({ target: `${this.pkg}::gifts::claim`, typeArguments: [COINS[g.coin].type], arguments: [tx.object(this.yeti), tx.object(id), tx.object.clock()] }), () => { g.state = 'claimed'; }); }
  async claim(x) { for (const g of await this.waiting(x)) await this.claimOne(g.id); }
  async waiting(x) { return Object.values(this.db.data.gifts).filter((g) => g.state === 'waiting' && g.to.id === x && Date.now() < g.until); }
  async about(x) { return Object.values(this.db.data.gifts).filter((g) => g.from.id === x || g.to?.id === x).sort((a, b) => b.at - a.at).slice(0, 40); }
  async totals() { return totals(Object.values(this.db.data.gifts)); }
  async giveBack() { for (const g of Object.values(this.db.data.gifts)) if (g.state === 'waiting' && Date.now() > g.until + 60000) await this.run('back:' + g.id, (tx) => tx.moveCall({ target: `${this.pkg}::gifts::give_back`, typeArguments: [COINS[g.coin].type], arguments: [tx.object(g.id), tx.object.clock()] }), () => { g.state = g.toWater ? 'turned into water' : 'returned'; if (g.toWater) this.db.data.water[g.coin] = String(BigInt(this.db.data.water[g.coin] || 0) + BigInt(g.amount)); }).catch((e) => console.error('Giving back comes later:', e.message)); }

  async link(x, wallet, signature, once) {
    if (!isValidSuiAddress(wallet)) throw new Refused('link'); wallet = normalizeSuiAddress(wallet);
    await verifyPersonalMessageSignature(new TextEncoder().encode(promise(x, wallet, once)), signature, { address: wallet, client: this.client });
    const old = this.db.data.links[x.id]; if (old?.wallet === wallet) return;
    await this.run('link:' + x.id + ':' + wallet, (tx) => tx.moveCall({ target: `${this.pkg}::gifts::link`, arguments: [tx.object(this.yeti), tx.pure.u64(x.id), tx.pure.address(wallet)] }), () => { this.db.data.links[x.id] = { wallet, name: x.name }; });
  }
}
