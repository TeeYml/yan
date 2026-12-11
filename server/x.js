// The real X: who tagged us, our replies and "Sign in with X"
import crypto from 'node:crypto';
const API = 'https://api.x.com/2/', esc = encodeURIComponent;

// X's shape to ours. Two traps live here:
// an edited post gets a new number, so orders are counted under its first one;
// a reply starts with the names of everybody in the thread, and nobody typed those.
export function toPost(t, users) {
  const who = (id) => { const u = users.find((q) => q.id === id); return u && { id: u.id, name: u.username }; }, refs = t.referenced_tweets || [];
  if (refs.some((r) => r.type === 'retweeted')) return null;
  const text = t.note_tweet?.text || t.text, m = (t.note_tweet?.entities || t.entities)?.mentions || [];
  return { id: t.edit_history_tweet_ids?.[0] || t.id, replyId: t.id, author: who(t.author_id), text: t.in_reply_to_user_id ? text.replace(/^(\s*@\w+)+\s*/, '') : text, replyTo: t.in_reply_to_user_id ? who(t.in_reply_to_user_id) || null : null, mentions: m.filter((p) => p.id).map((p) => ({ id: p.id, name: p.username })) };
}
export const find = async (h, post) => [...(post.mentions || []), ...(post.replyTo ? [post.replyTo] : [])].find((p) => p.name.toLowerCase() === h) || null;

// "stop" means stop: he never answers that person again until they tag him with "start"
export const hush = (text) => { const t = text.replace(/@\w+/g, '').toLowerCase().replace(/[^a-z ]/g, '').trim(); return /^(please )?(stop|unsubscribe|opt out|leave me alone|go away|stop replying|stop tagging me)( please)?$/.test(t) ? 'stop' : /^start$/.test(t) ? 'start' : null; };
const PLAIN = { 401: 'X no longer knows Yan. Connect him again.', 402: 'The X credit is used up. Add some in the X developer console.', 403: 'X does not allow this yet. Check the app has "Read and write", then connect Yan again.', 429: 'X says slow down. Yan waits and tries again.' };

export function listen({ token, me, db, answer, log = console.log, every = 10000, state = {}, only = () => [] }) {
  const call = async (method, path, body, again = true) => {
    const r = await fetch(API + path, { method, signal: AbortSignal.timeout(20000), headers: { authorization: 'Bearer ' + (await token(!again)), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    if (r.status === 401 && again) return call(method, path, body, false);
    if (!r.ok) { const o = await r.json().catch(() => ({})), why = String(o.detail || o.title || o.errors?.[0]?.message || '').slice(0, 200); throw Object.assign(new Error((PLAIN[r.status] || 'X did not answer as expected.') + ` (X said ${r.status}${why && ': ' + why})`), { status: r.status }); } return r.json();
  };
  // A picture needs one more leave from X ("media.write"). Without it he sends the words alone.
  const show = async (png) => { if (!png) return null; try { return (await call('POST', 'media/upload', { media: png.toString('base64'), media_category: 'tweet_image' })).data.id; } catch (e) { log('No picture this time:', e.message); return null; } };
  const recent = new Map(), TALK = ['chat', 'help', 'unsure'];
  const pics = new Map();
  async function round() {
    const d = db.data, first = !d.since; let page = '', all = [], users = [];
    do { const r = await call('GET', `users/${me}/mentions?max_results=${first ? 5 : 100}${first ? '' : '&since_id=' + d.since}${page && '&pagination_token=' + page}&tweet.fields=entities,in_reply_to_user_id,referenced_tweets,edit_history_tweet_ids,note_tweet&expansions=author_id,in_reply_to_user_id&user.fields=username`); all.push(...(r.data || [])); users.push(...(r.includes?.users || [])); page = r.meta?.next_token || ''; } while (page && !first && all.length < 800);
    if (first) { d.since = all[0]?.id || '1'; db.save(); return; } // the past is not ours to answer
    for (const t of all.reverse()) {
      const p = toPost(t, users), s = p && (d.posts[p.id] ||= {});
      const h = p?.author && hush(p.text), quiet = (d.quiet ||= {}); if (h === 'stop') quiet[p.author.id] = 1; else if (h) delete quiet[p.author.id];
      const hidden = only().length && !only().includes(p?.author?.name.toLowerCase()); // test mode: he sees nobody but the people on the list
      if (hidden && s) s.replied = 1;
      if (p?.author && p.author.id !== me && !hidden && !s.replied && !h && !quiet[p.author.id]) {
        const times = (recent.get(p.author.id) || []).filter((x) => Date.now() - x < 3600000);
        if (s.text === undefined && times.length < 20) { recent.set(p.author.id, [...times, Date.now()]); try { const a = await answer(p); s.text = a.text; s.talk = !!a.orders?.every((o) => TALK.includes(o.act)); if (a.walrusBlobId) { s.walrusBlobId = a.walrusBlobId; s.walrusUrl = a.walrusUrl; } pics.set(p.id, a.picture); } catch (e) { s.tries = (s.tries || 0) + 1; db.save(); if (s.tries < 40) throw e; s.replied = 1; log('Giving up on post', p.id); } db.save(); } // throws when Sui is away: the same post comes back next round
        // X lets an unverified account reply 200 times a day. Near that, small talk waits so that orders and prices still get their answer.
        d.said = (d.said || []).filter((x) => Date.now() - x < 86400000);
        if (s.text && !(s.talk && d.said.length >= 150)) { try { const pic = await show(pics.get(p.id)); await call('POST', 'tweets', { text: s.text, reply: { in_reply_to_tweet_id: p.replyId }, ...(pic && { media: { media_ids: [pic] } }) }); d.said.push(Date.now()); } catch (e) { s.refused = e.message; if (!e.status || [401, 402, 429].includes(e.status) || e.status >= 500) throw e; log('X did not take the reply:', e.message); } s.replied = 1; } else if (s.text) s.replied = 1;
        pics.delete(p.id);
      }
      d.since = t.id; db.save();
    }
  }
  let on = true, slow = 1, up = () => {}; const life = (async () => { while (on) { try { await round(); Object.assign(state, { ok: true, say: '', at: Date.now() }); slow = 1; } catch (e) { Object.assign(state, { ok: false, say: e.message, at: Date.now() }); log(e.message); slow = Math.min(12, slow * 2); } if (on) await new Promise((r) => { up = r; setTimeout(r, every * slow); }); } })();
  const stop = () => { on = false; up(); return life; }; // resolves when the round in hand is done, so two listeners never answer the same post
  stop.find = async (name) => { try { const { data } = await call('GET', 'users/by/username/' + name); return data ? { id: data.id, name: data.username } : null; } catch (e) { if (e.status === 404) return null; throw e; } };
  return stop;
}

// Sign in with X. Visitors only tell us who they are and their token is dropped at once.
// Yan himself also gives leave to post, and a key to renew that every two hours.
const VISITOR = 'users.read tweet.read', YAN = 'tweet.read tweet.write users.read offline.access media.write';
export function signIn({ id, secret, back }) {
  const trade = async (what) => { const r = await fetch(API + 'oauth2/token', { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(esc(id) + ':' + esc(secret)).toString('base64') }, body: new URLSearchParams(what) }); if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'X does not accept the Client ID and Secret. Check both.' : 'X did not let you in.'), { status: r.status }); const t = await r.json(); return { access: t.access_token, refresh: t.refresh_token, until: Date.now() + t.expires_in * 1000, scope: t.scope || '' }; };
  return {
    start(yan) { const verifier = crypto.randomBytes(32).toString('base64url'), state = crypto.randomBytes(16).toString('hex'); return { yan, verifier, state, url: 'https://x.com/i/oauth2/authorize?' + new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: back, scope: yan ? YAN : VISITOR, state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }) }; },
    async finish(code, verifier) {
      const t = await trade({ grant_type: 'authorization_code', code, redirect_uri: back, code_verifier: verifier }), u = await fetch(API + 'users/me', { headers: { authorization: 'Bearer ' + t.access } }); if (!u.ok) throw new Error(PLAIN[u.status] || 'X did not say who you are.');
      const { data } = await u.json(); return { who: { id: data.id, name: data.username }, t };
    },
    // Renews when needed. X gives a new renewal key each time and forgets the old one, so it is saved before it is used.
    keeper(t, save) { let busy = null; return async (force) => { if (!force && Date.now() < t.until - 300000) return t.access; busy ||= trade({ grant_type: 'refresh_token', refresh_token: t.refresh }).then((n) => { t = { ...n, refresh: n.refresh || t.refresh }; save(t); }).catch((e) => { throw e.status === 400 ? new Error(PLAIN[401]) : e; }).finally(() => { busy = null; }); await busy; return t.access; }; },
  };
}
