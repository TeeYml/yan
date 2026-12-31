import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import zlib from 'node:zlib'; import crypto from 'node:crypto';
import { brain, ai } from './brain.js'; import { price, week, day } from './price.js'; import { Refused } from './ledger.js'; import { say } from './lines.js'; import { store } from './store.js'; import { bot } from './bot.js'; import { pin } from './walrus.js'; import { COINS, HANDLE } from '../shared.js';
const here = path.join(import.meta.dirname, '..'), dist = path.join(here, 'dist'), PORT = Number(process.env.PORT || 5190);
const E = process.env, DATA = path.join(here, 'data'), KEYS = path.join(DATA, 'keys.json'), read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
const write = (f, o) => { fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); fs.writeFileSync(f + '.new', JSON.stringify(o), { mode: 0o600 }); fs.renameSync(f + '.new', f); };
try { process.loadEnvFile(path.join(here, '.env')); } catch { /* the setup page keeps the keys in data/, a hosted Yan gets them from its host */ }
const HOME = () => E.HOME_URL || `http://127.0.0.1:${PORT}`, back = () => HOME() + '/auth/x/back'; // X wants 127.0.0.1, not localhost

// ---- the real side. Every part wakes up as soon as it has what it needs.
let think = brain(null), chain = null, door = null, key = null, sponsorKey = null, yan = null, quit = null, C = {}; const ear = {};
const soon = { soon: true, now: Date.now, async linked() { throw new Refused('soon'); }, async account() { throw new Refused('soon'); }, async totals() { return { water: {}, people: [] }; }, async waiting() { return []; }, async undo() { throw new Refused('soon'); }, async postBounty() { throw new Refused('soon'); }, async awardBounty() { throw new Refused('soon'); }, async refundBounty() { throw new Refused('soon'); } };
async function wake() {
  const own = read(path.join(DATA, 'sui.json')), kept = read(KEYS); C = {}; for (const k of ['X_CLIENT_ID', 'X_CLIENT_SECRET', 'AI_URL', 'AI_MODEL', 'AI_KEY', 'ONLY', 'PACKAGE', 'YETI', 'SUI_NETWORK', 'WALRUS_PUBLISHER_URL', 'WALRUS_PUBLISHER_URLS', 'WALRUS_AGGREGATOR_URL', 'SPONSOR_PRIVATE_KEY']) C[k] = E[k] || kept[k] || own[k] || '';
  think = brain(C.AI_KEY && C.AI_MODEL ? { url: C.AI_URL || 'https://api.openai.com/v1', key: C.AI_KEY, model: C.AI_MODEL } : null);
  const db = (wake.db ||= store(path.join(DATA, 'yan.json')));
  if (C.PACKAGE && C.YETI && !chain) try { const { Chain, botKey } = await import('./chain.js'); key = botKey(path.join(DATA, 'bot.key'), E.BOT_KEY); chain = new Chain({ network: C.SUI_NETWORK === 'mainnet' ? 'mainnet' : 'testnet', pkg: C.PACKAGE, yeti: C.YETI, key, db }); wake.tidy ||= setInterval(() => chain?.giveBack(), 600000).unref(); console.log('On Sui. Yan pays fees from', key.toSuiAddress()); } catch (e) { console.error('Sui did not start:', e.message); }
  sponsorKey = null;
  if (C.SPONSOR_PRIVATE_KEY) try { const { Ed25519Keypair } = await import('@mysten/sui/keypairs/ed25519'); sponsorKey = Ed25519Keypair.fromSecretKey(C.SPONSOR_PRIVATE_KEY.trim()); console.log('Sponsored gas enabled from', sponsorKey.toSuiAddress()); } catch (e) { console.error('Sponsor key invalid:', e.message); }
  const x = await import('./x.js'); door = C.X_CLIENT_ID && C.X_CLIENT_SECRET ? x.signIn({ id: C.X_CLIENT_ID, secret: C.X_CLIENT_SECRET, back: back() }) : null;
  await quit?.(); quit = null; const f = path.join(DATA, 'x.json'); yan = read(f); if (!yan.t && E.X_BOT_JSON) try { yan = JSON.parse(E.X_BOT_JSON); } catch { /* ignore invalid env json */ }
  const walrus = async (buf, opts) => { const got = await pin(buf, { publisherUrl: C.WALRUS_PUBLISHER_URL, publisherUrls: C.WALRUS_PUBLISHER_URLS, aggregatorUrl: C.WALRUS_AGGREGATOR_URL, ...opts }); return got && { blobId: got.id, url: got.link }; };
  if (door && yan.t) { Object.assign(ear, { ok: null, say: '' }); quit = x.listen({ token: door.keeper(yan.t, (t) => { yan.t = t; write(f, yan); }), me: yan.who.id, db, state: ear, only: () => C.ONLY.toLowerCase().split(/[\s,@]+/).filter(Boolean), answer: bot({ think: (p) => think(p), chain: chain || soon, find: x.find, price, week, day, walrus }) }); console.log(`Listening on X as @${yan.who.name}.`); }
}
// A new contract, perhaps on the other network. Wallets, balances and gifts belong to one contract, so those notes are put away; what he answered on X stays.
async function move(network, { pkg, yeti }) {
  await quit?.(); quit = null; const f = path.join(DATA, 'yan.json'), d = wake.db.data;
  if (C.PACKAGE) { wake.db.save(); fs.copyFileSync(f, path.join(DATA, `yan-before-${Date.now()}.json`)); Object.assign(d, { links: {}, accounts: {}, gifts: {}, bounties: {}, pending: {}, water: { SUI: '0', LOFI: '0' } }); wake.db.save(); }
  write(path.join(DATA, 'sui.json'), { PACKAGE: pkg, YETI: yeti, SUI_NETWORK: network }); chain = null; await wake();
}
const live = () => !!(chain && door);

// ---- visitors
const people = new Map(), hand = new Map();
function visitor(q, r) {
  let id = /(?:^|; )yan=([\w-]{32})(?:;|$)/.exec(q.headers.cookie || '')?.[1];
  if (!id || !people.has(id)) { id = crypto.randomBytes(24).toString('base64url'); r.setHeader('set-cookie', `yan=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${(E.HOME_URL || '').startsWith('https') ? '; Secure' : ''}`); if (people.size > 800) people.delete(people.keys().next().value); people.set(id, {}); }
  const v = people.get(id); people.delete(id); people.set(id, v); return v;
}
const body = (q) => new Promise((ok, no) => { let s = ''; q.on('data', (d) => { s += d; if (s.length > 8000) { no(new Refused('what')); q.destroy(); } }); q.on('end', () => { try { const b = JSON.parse(s || '{}'); ok(b && typeof b === 'object' ? b : {}); } catch { no(new Refused('what')); } }); q.on('error', no); });
const nice = (e) => e.say || ({ nobody: `There is no @${e.h} on X.`, busy: 'Too many searches just now. Try again in a while.', who: 'Who is it for? Type an X name, like @lofitheyeti.', self: 'That is you.', gone: 'Too late, it is not waiting any more.', link: 'Make a wallet and connect your X first.', soon: 'Yan is not on Sui yet, so this has to wait.', purse: 'There is not that much in the wallet.', late: 'Too late, it went back.' })[e.why] || (typeof say.refused[e.why] === 'function' ? say.refused[e.why](e.h) : say.refused[e.why] ? say.refused[e.why] : say.unsure[e.why] || 'That did not work.');

// One pretend post, to see whether the AI really answers
let aiSay = null; const tryAi = async () => { try { const [o] = await ai({ url: C.AI_URL || 'https://api.openai.com/v1', key: C.AI_KEY, model: C.AI_MODEL })({ text: `abeg @${HANDLE} dash @friend 2 sui`, replyTo: null }); aiSay = o?.act === 'send' && String(o.amount) === '2' ? { ok: true, say: 'He read "abeg dash @friend 2 sui" correctly.' } : { ok: false, say: 'It answers, but misread the test post. Try another model.' }; } catch (e) { aiSay = { ok: false, say: 'Not working yet: ' + e.message + '.' }; } };
const near = (q) => /^(::1|(::ffff:)?127\.0\.0\.1)$/.test(q.socket.remoteAddress) && /^(localhost|127\.0\.0\.1):/.test(q.headers.host || '') && !q.headers['x-forwarded-for'];
async function api(p, q, r, v) {
  if (p === 'health') return { ok: true, live: live(), network: chain?.network || (C.SUI_NETWORK === 'mainnet' ? 'mainnet' : 'testnet') };
  if (p === 'info') return { live: live(), owner: near(q), x: !!(yan?.t && ear.ok !== false), network: chain?.network || (C.SUI_NETWORK === 'mainnet' ? 'mainnet' : 'testnet'), pkg: C.PACKAGE, yeti: C.YETI, sponsored: !!sponsorKey, sponsorAddress: sponsorKey ? sponsorKey.toSuiAddress() : null };
  const post = q.method === 'POST';
  const sameHost = (o) => { try { const h = new URL(o).host; return h === q.headers.host || h === q.headers['x-forwarded-host'] || (E.HOME_URL && h === new URL(E.HOME_URL).host); } catch { return false; } };
  if (post && (!/^application\/json/.test(q.headers['content-type'] || '') || (q.headers.origin && !sameHost(q.headers.origin)))) throw new Refused('what');
  const b = post ? await body(q) : {};
  if (p === 'sponsor-claim' && !post) {
    return { sponsored: !!sponsorKey, sponsorAddress: sponsorKey ? sponsorKey.toSuiAddress() : null };
  }
  if (p === 'sponsor-claim' && post) {
    if (!live()) throw new Refused('soon');
    if (!v.x) throw new Refused('link');
    if (!sponsorKey) throw Object.assign(new Refused('soon'), { say: 'Gas sponsorship is not enabled on this server.' });
    const claimed = await chain.sponsorClaim(v.x, { giftId: b.giftId, txBytes: b.txBytes, userSignature: b.userSignature, sponsorKey });
    return { ok: true, claimed };
  }
  if (p === 'setup' || p === 'setup/sui') { // only from this very computer. Keys go in and never come out again.
    if (!near(q)) return null;
    if (p === 'setup/sui') {
      const { botKey } = await import('./chain.js').catch(() => { throw Object.assign(new Refused('what'), { say: 'Some parts are missing. Close Yan and start him again with internet on.' }); }); if (C.PACKAGE && C.SUI_NETWORK === 'mainnet') throw Object.assign(new Refused('what'), { say: 'It is published on mainnet already.' });
      fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); const address = botKey(path.join(DATA, 'bot.key')).toSuiAddress();
      if (post) { if (![b.pkg, b.yeti].every((i) => /^0x[0-9a-f]{64}$/.test(i))) throw new Refused('what'); await move(b.network === 'mainnet' ? 'mainnet' : 'testnet', b); } return { bot: address, now: C.PACKAGE ? C.SUI_NETWORK || 'testnet' : null };
    }
    if (post) { const k = read(KEYS); for (const i of ['X_CLIENT_ID', 'X_CLIENT_SECRET', 'AI_URL', 'AI_MODEL', 'AI_KEY']) if (typeof b[i] === 'string' && b[i].trim()) k[i] = b[i].trim().slice(0, 400); if (typeof b.ONLY === 'string') k.ONLY = b.ONLY.replace(/[^\w,@ ]/g, '').slice(0, 300); if (k.AI_URL && !/^https:\/\//.test(k.AI_URL)) throw Object.assign(new Refused('what'), { say: 'The AI address must start with https://' }); write(KEYS, k); await wake(); if (b.AI_KEY || b.AI_MODEL) await tryAi(); }
    return { handle: HANDLE, back: back(), keys: !!door, yan: yan?.who?.name || null, ear: { ok: ear.ok ?? null, say: ear.say || '' }, ai: C.AI_KEY && C.AI_MODEL ? C.AI_MODEL : null, aiSay: aiSay, pictures: /media/.test(yan?.t?.scope || ''), sui: C.PACKAGE || null, network: C.SUI_NETWORK || null, only: C.ONLY, home: HOME(), site: E.HOME_URL || `http://localhost:${PORT}`, wrong: v.wrong || null };
  }
  if (p === 'price') return Object.fromEntries(await Promise.all(Object.keys(COINS).map(async (c) => [c, await price(c)])));
  // The wallet works by itself. Before the contract is on Sui there is only no Yan in it yet.
  if (p.startsWith('live') && !live()) { if (p === 'live/out' && post) v.x = null; else if (p !== 'live') throw new Refused('soon'); return { me: v.x || null }; }
  if (p.startsWith('live')) {
    const x = v.x;
    if (p === 'live/once' && post && x) { v.once = crypto.randomBytes(12).toString('hex'); return { once: v.once }; }
    if (p === 'live/link' && post && x) { const once = v.once; v.once = null; if (!once) throw new Refused('link'); await chain.link(x, String(b.wallet), String(b.signature), once); chain.claim(x.id).catch((e) => console.error(e.message)); }
    else if (p === 'live/account' && post && x) await chain.meet(x.id, Object.hasOwn(COINS, b.coin) ? b.coin : 'SUI', String(b.id)); else if (p === 'live/seen' && post && x) await chain.seen(x, String(b.digest));
    else if (p === 'live/find' && post && x) { // each look at X costs a cent, so a visitor gets a fair number and we remember the answers
      const name = String(b.name || '').replace(/^@/, '').toLowerCase(), d = chain.db.data; if (!/^\w{1,15}$/.test(name)) throw new Refused('who'); d.known ||= {}; d.names ||= {};
      if (!d.known[name]) { v.finds = (v.finds || []).filter((t) => Date.now() - t < 3600000); if (v.finds.length >= 15 || !quit) throw new Refused('busy'); v.finds.push(Date.now()); const u = await quit.find(name); if (!u) throw Object.assign(new Refused('nobody'), { h: name }); d.known[name] = u.id; d.names[u.id] = u.name; chain.db.save(); }
      return { id: d.known[name], name };
    } else if (p === 'live/claim' && post && x) await chain.claim(x.id); else if (p === 'live/out' && post) v.x = null; else if (p !== 'live') return null;
    if (!v.x) return { me: null, water: chain.db.data.water };
    const accounts = {}; for (const c of Object.keys(COINS)) accounts[c] = await chain.account(x.id, c);
    return JSON.parse(JSON.stringify({ me: x, linked: await chain.linked(x.id), accounts, waiting: await chain.waiting(x.id), history: await chain.about(x.id), water: chain.db.data.water, now: Date.now() }, (k, n) => (typeof n === 'bigint' ? n.toString() : n)));
  }
  return null;
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }, packed = {};
http.createServer(async (q, r) => {
  const p = q.url.split('?')[0]; r.setHeader('x-content-type-options', 'nosniff'); r.setHeader('referrer-policy', 'same-origin'); r.setHeader('x-frame-options', 'DENY');
  const json = (code, o) => { r.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify(o)); };
  try {
    if (p.startsWith('/api/')) { const o = await api(p.slice(5), q, r, visitor(q, r)); return json(o ? 200 : 404, o || { say: 'Nothing here.' }); }
    if (p === '/auth/x' && door) { const v = visitor(q, r), sp = new URL(q.url, 'http://x').searchParams, me = sp.get('yan') === '1', k = sp.get('key') || '', adminOk = !!(E.ADMIN_KEY && k.length === E.ADMIN_KEY.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(E.ADMIN_KEY))); if (me && !near(q) && !adminOk) return json(404, { say: 'Nothing here.' });
      // On your own computer X only comes back to 127.0.0.1 and passkeys only work on localhost, so this walks over and back
      if (!me && !E.HOME_URL && near(q) && /^localhost:/.test(q.headers.host)) { const t = crypto.randomBytes(24).toString('base64url'); hand.clear(); hand.set(t, v); r.writeHead(302, { location: `${HOME()}/auth/x?from=${t}` }); return r.end(); }
      const t = sp.get('from'), from = near(q) && hand.get(t); hand.delete(t); v.door = door.start(me); if (from) v.door.from = from; r.writeHead(302, { location: v.door.url }); return r.end(); }
    if (p === '/auth/x/back' && door) {
      const v = visitor(q, r), s = v.door, u = new URL(q.url, 'http://x').searchParams; v.door = null; v.wrong = null; let to = s?.yan && near(q) ? '/setup.html' : '/#wallet';
      if (s && u.get('state') === s.state && u.get('code')) try {
        const { who, t } = await door.finish(u.get('code'), s.verifier);
        if (!s.yan) (s.from || v).x = who; else if (who.name.toLowerCase() !== HANDLE.toLowerCase()) v.wrong = `You were signed in as @${who.name}. Switch to @${HANDLE} on X, then connect again.`; else { write(path.join(DATA, 'x.json'), { who, t }); await wake(); }
      } catch (e) { if (!s.yan) throw e; v.wrong = e.message; } else if (s?.yan) v.wrong = 'X sent you back without a yes. Try again.';
      if (s?.from) to = `http://localhost:${PORT}${to}`;
      r.writeHead(302, { location: to }); return r.end();
    }
  } catch (e) { if (e instanceof Refused) return json(400, { say: nice(e) }); console.error(e); return json(500, { say: 'Something froze on our side. Nothing moved twice, try again in a minute.' }); }
  let file; try { file = path.join(dist, decodeURIComponent(p)); } catch { file = dist; } if (file.endsWith(path.sep)) file += 'index.html';
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); return r.end('Not found'); }
  const ext = path.extname(file), zip = /html|js|css|svg/.test(ext) && /gzip/.test(q.headers['accept-encoding'] || ''), head = { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': file.includes(path.sep + 'assets' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (zip) { const at = fs.statSync(file).mtimeMs; if (packed[file]?.at !== at) packed[file] = { at, zip: zlib.gzipSync(fs.readFileSync(file)) }; r.writeHead(200, { ...head, 'content-encoding': 'gzip' }); return r.end(packed[file].zip); }
  r.writeHead(200, head); fs.createReadStream(file).pipe(r);
}).on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'Yan is already running in another window.' : e.message); process.exit(1); }).listen(PORT, '0.0.0.0', () => { wake().catch((e) => console.error('Yan did not wake up:', e.message)); console.log(`Yan: http://localhost:${PORT}` ); for (const n of Object.values(os.networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`On your phone, same Wi-Fi: http://${n.address}:${PORT}`); });
