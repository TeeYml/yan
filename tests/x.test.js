import test from 'node:test'; import assert from 'node:assert/strict'; import { toPost, find, hush, listen, signIn } from '../server/x.js'; import { brain } from '../server/brain.js';
const users = [{ id: '1', username: 'Ann' }, { id: '2', username: 'dan' }];
test('the names X puts in front of a reply are not orders', async () => { const p = toPost({ id: '50', author_id: '1', in_reply_to_user_id: '2', text: '@dan @eve @yantheyeti send 2 SUI to @ben', entities: { mentions: [{ username: 'dan', id: '2' }, { username: 'Ben', id: '4' }] } }, users); assert.equal(p.text, 'send 2 SUI to @ben'); assert.deepEqual((await brain(null)(p)).orders[0].to, ['ben']); assert.equal((await find('ben', p)).id, '4'); assert.equal(await find('eve2', p), null); });
test('an edited post keeps its first number', () => assert.equal(toPost({ id: '60', edit_history_tweet_ids: ['58', '60'], author_id: '1', text: 'x' }, users).id, '58'));
test('reposts are not orders', () => assert.equal(toPost({ id: '1', author_id: '1', text: 'RT @a: @yantheyeti send 1 SUI to @b', referenced_tweets: [{ type: 'retweeted', id: '9' }] }, users), null));
test('stop means stop', () => { for (const t of ['@yantheyeti stop', '@yantheyeti Leave me alone!', 'stop please']) assert.equal(hush(t), 'stop'); for (const t of ['@yantheyeti dont stop, send 1 SUI to @ben', 'stop the count, lofi price?']) assert.equal(hush(t), null); assert.equal(hush('@yantheyeti start'), 'start'); });
test('listening: skips the past, answers once, renews its key', async () => {
  const real = globalThis.fetch, said = []; let round = 0, renewed = 0; const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
  const me = { id: '99', username: 'yantheyeti' }, t = (id, text) => ({ id, text, author_id: '1', edit_history_tweet_ids: [id] });
  globalThis.fetch = async (u, o = {}) => { u = String(u);
    if (u.includes('oauth2/token')) { renewed++; return J({ access_token: 'new', refresh_token: 'r2', expires_in: 7200 }); }
    if (o.headers.authorization !== 'Bearer new') return J({}, 401);
    if (u.includes('media/upload')) { assert.deepEqual(JSON.parse(o.body), { media: 'eA==', media_category: 'tweet_image' }); return J({ data: { id: '55' } }); }
    if (o.method === 'POST') { said.push(JSON.parse(o.body)); return J({ data: { id: '1' } }); }
    round++; return J(round === 1 ? { data: [t('10', '@yantheyeti lofi price')], includes: { users: [...users, me] }, meta: {} } : round === 2 ? { data: [t('13', '@yantheyeti hello again'), t('12', '@yantheyeti stop'), t('11', '@yantheyeti lofi price'), { ...t('115', '@yantheyeti hi'), id: '10', edit_history_tweet_ids: ['105'], author_id: '2' }], includes: { users }, meta: {} } : { data: [], meta: {} }); };
  try {
    const db = { data: { posts: {}, since: null }, save() {} }, kept = [], state = {}, d = signIn({ id: 'i', secret: 's', back: 'b' }), off = listen({ token: d.keeper({ access: 'old', refresh: 'r1', until: Date.now() + 9e6 }, (k) => kept.push(k.refresh)), me: '99', db, every: 5, state, only: () => ['ann'], log() {}, answer: async (p) => ({ text: 'cold, ' + p.author.name, picture: Buffer.from('x') }) });
    await new Promise((r) => setTimeout(r, 120)); await off(); assert.deepEqual(said, [{ text: 'cold, Ann', reply: { in_reply_to_tweet_id: '11' }, media: { media_ids: ['55'] } }]); assert.equal(renewed, 1); assert.deepEqual(kept, ['r2']); assert.equal(state.ok, true); assert.equal(db.data.since, '13');
  } finally { globalThis.fetch = real; }
});
