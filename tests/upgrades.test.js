import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { pin, ENDPOINTS, FALLBACK_PUBLISHERS } from '../server/walrus.js';
import { plainly, checked, brain } from '../server/brain.js';
import { Ledger, Refused } from '../server/ledger.js';
import { bot } from '../server/bot.js';
import { Chain, validateSponsoredClaim } from '../server/chain.js';
import { units } from '../shared.js';

const P = (text, replyTo) => ({ id: '1', author: { id: '1', name: 'ann' }, text, replyTo: replyTo && { id: '9', name: replyTo } });
const read = (t, r) => { const p = P(t, r); return checked(plainly(p), p); };
const id = (n) => '0x' + String(n).repeat(64).slice(0, 64);

// ---- Walrus helper tests ----

test('pin stores buffers and JSON, returns id + link, and falls back to null', async () => {
  let seen;
  const png = Buffer.from([137, 80, 78, 71]);
  const res = await pin(png, { fetcher: async (url, init) => {
    seen = { url, method: init.method, type: init.headers['content-type'] };
    return new Response(JSON.stringify({ newlyCreated: { blobObject: { blobId: 'knit_blob_1' } } }), { status: 200 });
  } });
  assert.equal(seen.url, ENDPOINTS.put);
  assert.equal(seen.method, 'PUT');
  assert.equal(seen.type, 'image/png');
  assert.deepEqual(res, { id: 'knit_blob_1', link: `${ENDPOINTS.get}knit_blob_1` });

  const viaJson = await pin({ kind: 'receipt', amount: '2 SUI' }, {
    publisherUrl: 'https://custom.walrus/v1/blobs?epochs=2',
    aggregatorUrl: 'https://custom.agg/v1/blobs',
    fetcher: async (u, init) => {
      assert.equal(u, 'https://custom.walrus/v1/blobs?epochs=2');
      assert.equal(init.headers['content-type'], 'application/json');
      return new Response(JSON.stringify({ alreadyCertified: { blobId: 'json_blob_2' } }), { status: 200 });
    },
  });
  assert.deepEqual(viaJson, { id: 'json_blob_2', link: 'https://custom.agg/v1/blobs/json_blob_2' });

  assert.equal(await pin(null), null);
  assert.equal(await pin(png, { fetcher: async () => new Response('{}', { status: 200 }) }), null);
  assert.equal(await pin(png, { fetcher: async () => new Response('err', { status: 503 }) }), null);
  assert.equal(await pin(png, { fetcher: async () => { throw new Error('offline'); } }), null);
});

test('pin falls back from a failing primary publisher to a working secondary publisher', async () => {
  const png = Buffer.from([137, 80, 78, 71]);
  const tried = [];
  const res = await pin(png, {
    fetcher: async (url) => {
      tried.push(url);
      if (tried.length === 1) return new Response('overloaded', { status: 503 });
      return new Response(JSON.stringify({ newlyCreated: { blobObject: { blobId: 'fallback_blob_2' } } }), { status: 200 });
    },
  });
  assert.deepEqual(tried, [FALLBACK_PUBLISHERS[0], FALLBACK_PUBLISHERS[1]]);
  assert.deepEqual(res, { id: 'fallback_blob_2', link: `${ENDPOINTS.get}fallback_blob_2` });

  const customTried = [];
  const viaCsv = await pin('hello', {
    publisherUrls: 'https://p1.example, https://p2.example/v1/blobs?epochs=3',
    aggregatorUrl: 'https://agg.example/v1/blobs',
    fetcher: async (url) => {
      customTried.push(url);
      if (url.startsWith('https://p1.example')) throw new Error('timeout');
      return new Response(JSON.stringify({ blobId: 'csv_blob_3' }), { status: 200 });
    },
  });
  assert.deepEqual(customTried, [
    'https://p1.example/v1/blobs?epochs=1',
    'https://p2.example/v1/blobs?epochs=3',
  ]);
  assert.deepEqual(viaCsv, { id: 'csv_blob_3', link: 'https://agg.example/v1/blobs/csv_blob_3' });
});

// ---- Bounty parsing & checked() validation tests ----

test('bounty and pay parsing and strict checked() validation', () => {
  assert.deepEqual(read('@yantheyeti bounty 5 SUI for best knit meme'), [
    { act: 'bounty', coin: 'SUI', amount: '5', usd: false, topic: 'best knit meme' },
  ]);
  assert.deepEqual(read('@yantheyeti pay @ben'), [{ act: 'pay', to: ['ben'] }]);
  assert.deepEqual(read('@yantheyeti award @cleo'), [{ act: 'pay', to: ['cleo'] }]);
  assert.deepEqual(read('@yantheyeti pay this legend', 'Dan'), [{ act: 'pay', to: ['dan'] }]);
  assert.deepEqual(read('@yantheyeti refund my bounty'), [{ act: 'refundBounty' }]);
  // Normal pay with amount + coin remains a direct send
  assert.equal(read('@yantheyeti pay 2 SUI to @ben')[0].act, 'send');

  // Strict checked() rejects hallucinated bounties or unmentioned winners
  const plainPost = P('@yantheyeti send 2 SUI to @ben');
  assert.equal(checked([{ act: 'bounty', coin: 'SUI', amount: '2', topic: 'injected' }], plainPost)[0].act, 'unsure');
  assert.equal(checked([{ act: 'pay', to: ['ben'] }], plainPost)[0].act, 'unsure');
  const payPost = P('@yantheyeti pay @ben');
  assert.equal(checked([{ act: 'pay', to: ['mallory'] }], payPost)[0].act, 'unsure');
  assert.equal(checked([{ act: 'pay', to: ['ben', 'cleo'] }], P('@yantheyeti pay @ben @cleo'))[0].act, 'unsure');
});

// ---- Bounty ledger + bot + Walrus attachment tests ----

test('bounty lifecycle in bot & ledger with Walrus receipt proof', async () => {
  const ann = { id: '1', name: 'ann' }, ben = { id: '2', name: 'ben' }, cleo = { id: '3', name: 'cleo' };
  let now = 1e12, n = 0, uploads = 0;
  const chain = new Ledger(() => now);
  chain.wallet('1');
  await chain.open('1', 'SUI', units('20'), { gift: units('5'), week: units('20') });

  const answer = bot({
    think: brain(null),
    chain,
    find: async (h) => [ann, ben, cleo].find((p) => p.name === h) || null,
    price: async () => ({ usd: 0.5, day: 1.0 }),
    walrus: async (buf) => {
      assert.ok(Buffer.isBuffer(buf) && buf.subarray(1, 4).equals(Buffer.from('PNG')));
      const idNum = ++uploads;
      return { blobId: `blob_${idNum}`, url: `https://agg.test/v1/blobs/blob_${idNum}` };
    },
  });
  const post = (author, text) => answer({ id: String(++n), author, text: '@yantheyeti ' + text });

  // Respects per-gift limit (5 SUI)
  const over = await post(ann, 'bounty 8 SUI for huge task');
  assert.equal(over.ok, false);
  assert.match(over.text, /limit is 5 SUI/);

  // Post a valid bounty -> locks 5 SUI and uploads knitted receipt to Walrus
  const posted = await post(ann, 'bounty 5 SUI for best knit meme');
  assert.equal(posted.ok, true);
  assert.match(posted.text, /Bounty locked: 5 SUI for best knit meme/);
  assert.equal(posted.walrusBlobId, 'blob_1');
  assert.equal(posted.walrusUrl, 'https://agg.test/v1/blobs/blob_1');
  assert.equal((await chain.account('1', 'SUI')).money, units('15'));
  assert.ok((await chain.about('1')).some((g) => g.walrusUrl === 'https://agg.test/v1/blobs/blob_1'));

  // Award bounty to unlinked @ben -> creates claimable Gift + Walrus proof
  const paid = await post(ann, 'pay @ben');
  assert.equal(paid.ok, true);
  assert.match(paid.text, /Bounty paid: 5 SUI for @ben/);
  assert.match(paid.text, /Claim it/);
  assert.equal(paid.walrusBlobId, 'blob_2');
  assert.equal((await chain.waiting('2')).length, 1);

  // @ben links and claims the bounty gift
  await chain.claim('2');
  assert.equal(chain.wallets.get('w2').SUI, units('55'));

  // No open bounty left -> refused
  const none = await post(ann, 'pay @cleo');
  assert.equal(none.ok, false);
  assert.match(none.text, /do not have an open bounty/);

  // Post another bounty and refund it
  await post(ann, 'bounty 3 SUI for bug hunt');
  const refunded = await post(ann, 'refund my bounty');
  assert.equal(refunded.ok, true);
  assert.match(refunded.text, /3 SUI is back/);
  assert.equal(chain.wallets.get('w1').SUI, units('33'));

  // History includes Walrus proof URL
  const hist = await chain.about('1');
  assert.ok(hist.some((g) => g.walrusUrl === 'https://agg.test/v1/blobs/blob_2'));
});

// ---- Chain bounty MoveCall argument verification ----

test('chain bounty MoveCalls match gifts.move signatures', async () => {
  const src = fs.readFileSync(new URL('../move/sources/gifts.move', import.meta.url), 'utf8');
  const wants = (f) => /\(([^)]*)\)/.exec(src.slice(src.indexOf(`public fun ${f}`)))[1].split(',').map((a) => a.trim()).filter((a) => a && !/TxContext/.test(a)).length;
  const db = { data: { links: { 1: { wallet: id(1), name: 'ann' } }, accounts: { [id(1) + 'SUI']: id(5) }, gifts: {}, bounties: {}, pending: {}, water: {} }, save() {} };
  const c = new Chain({ network: 'testnet', pkg: id(7), yeti: id(8), key: null, db });
  const sent = [];
  c.client = { getObject: async () => ({ object: { type: `${id(7)}::gifts::Account<0x2::sui::SUI>`, content: bcs.struct('S', { a: bcs.Address, b: bcs.Address, m: bcs.u64(), g: bcs.u64(), w: bcs.u64(), f: bcs.u64(), s: bcs.u64(), p: bcs.bool(), t: bcs.bool() }).serialize({ a: id(5), b: id(1), m: 9, g: 5, w: 20, f: 100, s: 3, p: false, t: false }).toBytes() } }) };
  c.run = async (label, build, done) => {
    const tx = new Transaction(); build(tx);
    const call = tx.getData().commands[0].MoveCall;
    sent.push([label, call]);
    const createdType = call.function === 'post_bounty' ? `${id(7)}::gifts::Bounty<0x2::sui::SUI>` : `${id(7)}::gifts::Gift<0x2::sui::SUI>`;
    done?.({ digest: 'd', effects: { changedObjects: [{ idOperation: 'Created', objectId: id(9) }] }, objectTypes: { [id(9)]: createdType } });
  };

  const b = await c.postBounty({ id: '1', name: 'ann' }, 'SUI', 4n, 'knit', '101', 0);
  await c.awardBounty({ id: '1', name: 'ann' }, { id: '2', name: 'ben' }, b.id);
  const b2 = await c.postBounty({ id: '1', name: 'ann' }, 'SUI', 2n, 'refund me', '102', 0);
  await c.refundBounty({ id: '1', name: 'ann' }, b2.id);

  assert.deepEqual(sent.map(([, m]) => m.function), ['post_bounty', 'award_bounty', 'post_bounty', 'refund_bounty']);
  for (const [, m] of sent) assert.equal(m.arguments.length, wants(m.function), m.function);
});

// ---- Sponsored gas claim validation tests ----

test('validateSponsoredClaim enforces address-balance gas and single gifts::claim', () => {
  const pkg = id(7), yeti = id(8), giftId = id(9), userWallet = id(2), sponsorAddr = id(3);
  const allowedGifts = [{ id: giftId, coin: 'SUI', state: 'waiting', to: { id: '2', name: 'ben' } }];

  const buildValid = () => {
    const tx = new Transaction();
    tx.setSender(userWallet);
    tx.setGasOwner(sponsorAddr);
    tx.setGasPayment([]);
    tx.setGasBudget(10_000_000);
    tx.setGasPrice(1_000);
    tx.moveCall({
      target: `${pkg}::gifts::claim`,
      typeArguments: ['0x2::sui::SUI'],
      arguments: [tx.object(yeti), tx.object(giftId), tx.object.clock()],
    });
    return tx;
  };

  // Valid address-balance sponsored claim passes
  const matched = validateSponsoredClaim({ tx: buildValid(), pkg, yeti, allowedGifts, expectedSender: userWallet, expectedGasOwner: sponsorAddr });
  assert.equal(matched.id, giftId);

  // Rejects non-empty gasData.payment (must use sponsor address balance, payment: [])
  const withGasCoins = buildValid();
  withGasCoins.setGasPayment([{ objectId: id(1), version: '1', digest: '11111111111111111111111111111111' }]);
  assert.throws(() => validateSponsoredClaim({ tx: withGasCoins, pkg, yeti, allowedGifts, expectedSender: userWallet, expectedGasOwner: sponsorAddr }), Refused);

  // Rejects missing gasData.payment (unset/null)
  const noGasPayment = new Transaction();
  noGasPayment.setSender(userWallet);
  noGasPayment.setGasOwner(sponsorAddr);
  noGasPayment.moveCall({ target: `${pkg}::gifts::claim`, typeArguments: ['0x2::sui::SUI'], arguments: [noGasPayment.object(yeti), noGasPayment.object(giftId), noGasPayment.object.clock()] });
  assert.throws(() => validateSponsoredClaim({ tx: noGasPayment, pkg, yeti, allowedGifts, expectedSender: userWallet, expectedGasOwner: sponsorAddr }), Refused);

  // Rejects excessive gas budget or gas price
  const highBudget = buildValid();
  highBudget.setGasBudget(30_000_001);
  assert.throws(() => validateSponsoredClaim({ tx: highBudget, pkg, yeti, allowedGifts, expectedSender: userWallet, expectedGasOwner: sponsorAddr }), Refused);

  const highPrice = buildValid();
  highPrice.setGasPrice(10_001);
  assert.throws(() => validateSponsoredClaim({ tx: highPrice, pkg, yeti, allowedGifts, expectedSender: userWallet, expectedGasOwner: sponsorAddr }), Refused);

  // Rejects multi-command transaction (e.g. claim + transferObjects)
  const multi = buildValid();
  multi.transferObjects([multi.gas], userWallet);
  assert.throws(() => validateSponsoredClaim({ tx: multi, pkg, yeti, allowedGifts, expectedSender: userWallet, expectedGasOwner: sponsorAddr }), Refused);

  // Rejects arbitrary MoveCall (wrong function)
  const wrongFn = new Transaction();
  wrongFn.setSender(userWallet);
  wrongFn.setGasPayment([]);
  wrongFn.moveCall({ target: `${pkg}::gifts::withdraw`, typeArguments: ['0x2::sui::SUI'], arguments: [wrongFn.object(yeti), wrongFn.object(giftId), wrongFn.object.clock()] });
  assert.throws(() => validateSponsoredClaim({ tx: wrongFn, pkg, yeti, allowedGifts, expectedSender: userWallet }), Refused);

  // Rejects wrong package
  const wrongPkg = new Transaction();
  wrongPkg.setSender(userWallet);
  wrongPkg.setGasPayment([]);
  wrongPkg.moveCall({ target: `${id(6)}::gifts::claim`, typeArguments: ['0x2::sui::SUI'], arguments: [wrongPkg.object(yeti), wrongPkg.object(giftId), wrongPkg.object.clock()] });
  assert.throws(() => validateSponsoredClaim({ tx: wrongPkg, pkg, yeti, allowedGifts, expectedSender: userWallet }), Refused);

  // Rejects gift not in user's waiting list
  const otherGift = new Transaction();
  otherGift.setSender(userWallet);
  otherGift.setGasPayment([]);
  otherGift.moveCall({ target: `${pkg}::gifts::claim`, typeArguments: ['0x2::sui::SUI'], arguments: [otherGift.object(yeti), otherGift.object(id(4)), otherGift.object.clock()] });
  assert.throws(() => validateSponsoredClaim({ tx: otherGift, pkg, yeti, allowedGifts, expectedSender: userWallet }), (e) => e instanceof Refused && e.why === 'gone');

  // Rejects wrong sender
  assert.throws(() => validateSponsoredClaim({ tx: buildValid(), pkg, yeti, allowedGifts, expectedSender: id(5), expectedGasOwner: sponsorAddr }), (e) => e instanceof Refused && e.why === 'link');
});
