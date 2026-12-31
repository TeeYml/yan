// One post in, one reply out
import { COINS, amount, units } from '../shared.js';
import { say } from './lines.js';
import { money } from './price.js';
import { chart, receipt } from './picture.js';
import { Refused } from './ledger.js';

export function bot({ think, chain, find, price, week = async () => null, day = async () => null, walrus = null }) {
  const usd = async (coin, n) => { const p = await price(coin); if (!p) throw new Refused('noPrice'); return units((Number(n) / p.usd).toFixed(p.usd < 0.1 ? 0 : 3)); };
  // Everybody is looked up and everything is added up before anything moves: a post happens completely or not at all
  async function prepare(orders, post) {
    const plan = new Map(), need = {}, x = post.author.id; if (!orders.length) return plan;
    if (!(await chain.linked(x))) throw new Refused('link');
    for (const o of orders) {
      if (chain.has && !chain.has(o.coin)) throw new Refused('coin');
      if (!(await chain.account(x, o.coin))) throw Object.assign(new Refused('account'), { h: o.coin });
      const all = o.usd ? await usd(o.coin, o.amount) : units(o.amount), n = o.split ? all / BigInt(o.to.length) : all, people = [];
      for (const h of o.act === 'send' ? o.to : []) { const who = await find(h, post); if (!who) throw Object.assign(new Refused('nobody'), { h }); if (who.id === x) throw new Refused('self'); people.push(who); }
      plan.set(o, { n, what: `${amount(n)} ${o.coin}`, people }); const c = (need[o.coin] ||= { sum: 0n, most: 0n }); c.sum += n * BigInt(people.length || 1); if (n > c.most) c.most = n;
    }
    if (await chain.begun(post.id)) return plan; // a restart in the middle: part of it is spent already, and Sui still checks every step
    for (const [coin, { sum, most }] of Object.entries(need)) {
      const k = await chain.account(x, coin), spent = chain.now() >= k.from + 604800000 ? 0n : k.spent, left = k.week > spent ? k.week - spent : 0n, t = (v) => `${amount(v)} ${coin}`;
      if (k.paused) throw new Refused('paused');
      const [why, has, wants] = k.money < sum ? ['empty', k.money, sum] : most > k.gift ? ['gift', k.gift, most] : sum > left ? ['week', left, sum] : [];
      if (why) throw Object.assign(new Refused(why), { full: say.short[why]({ has: has > 0n && t(has), needs: t(wants), coin }) });
    }
    return plan;
  }
  return async function answer(post) {
    const { orders, by } = await think(post), s = post.id, out = [];
    let part = 0, done = 0, picture = null;
    const createdIds = [];
    const total = orders.reduce((n, o) => n + (o.act === 'send' ? o.to.length : o.act === 'water' || o.act === 'bounty' ? 1 : 0), 0);
    const step = async (f) => { try { await f(part++); } catch (e) { if (!(e instanceof Refused && e.why === 'served')) throw e; } done++; }; // served before: a restart in the middle, so it did happen
    try {
      const plan = await prepare(orders.filter((o) => o.act === 'send' || o.act === 'bounty' || (o.act === 'water' && chain.network !== 'testnet')), post);
      for (const o of orders) {
        if (o.act === 'price') { const p = await price(o.coin), hours = p && (await day(o.coin)); if (hours) picture = chart(o.coin, [...hours, p.usd], '24 HOURS', p.day ?? undefined); out.push(p ? say.price(s, { coin: o.coin, usd: money(p.usd), day: p.day }) : say.noPrice()); }
        else if (o.act === 'help') out.push(chain.soon ? say.hello(s) : say.help(s));
        else if (o.act === 'start') out.push(say.start());
        else if (o.act === 'waiting') { const w = await chain.waiting(post.author.id); out.push(say.waiting(s, { list: w.map((g) => `${amount(g.amount)} ${g.coin} from ${g.from.name}`), linked: !!(await chain.linked(post.author.id)) })); }
        else if (o.act === 'undo') { const g = await chain.undo(post.author); out.push(say.undone(s, { what: `${amount(g.amount)} ${g.coin}` })); }
        else if (o.act === 'refundBounty') { const b = await chain.refundBounty(post.author); out.push(say.bountyRefunded(s, { what: `${amount(b.amount)} ${b.coin}` })); }
        else if (o.act === 'pay') {
          const winner = await find(o.to[0], post);
          if (!winner) throw Object.assign(new Refused('nobody'), { h: o.to[0] });
          if (winner.id === post.author.id) throw new Refused('self');
          const b = await chain.awardBounty(post.author, winner);
          if (b?.id) createdIds.push(b.id);
          if (b?.giftId) createdIds.push(b.giftId);
          const what = `${amount(b.amount)} ${b.coin}`;
          picture = receipt(what, post.author.name, winner.name);
          out.push(say.paid(s, { what, to: '@' + winner.name, home: !!b.direct }));
        }
        else if (o.act === 'chat') out.push(say.chat(s, o.topic));
        else if (o.act === 'week') {
          const w = await week(o.coin); if (!w) { out.push(say.noPrice()); continue; }
          const a = w[0], b = w.at(-1), change = (b / a - 1) * 100; picture = chart(o.coin, w, '7 DAYS'); out.push(say.week(s, { coin: o.coin, from: money(a), to: money(b), low: money(Math.min(...w)), high: money(Math.max(...w)), change }));
        } else if (o.act === 'given' || o.act === 'top') {
          const { water, people } = await chain.totals(), has = (w) => Object.entries(w).filter(([, n]) => n > 0n).map(([c, n]) => `${amount(n)} ${c}`);
          if (o.act === 'given') { out.push(say.given(s, { list: has(water) })); continue; }
          const worth = {}; for (const c of Object.keys(COINS)) worth[c] = (await price(c))?.usd || 0; // different coins, one list: by what they are worth today
          const sum = (w) => Object.entries(w).reduce((n, [c, v]) => n + (Number(v) / 1e9) * worth[c], 0);
          out.push(say.top(s, { list: people.sort((x, y) => sum(y.water) - sum(x.water)).slice(0, 5).map((p) => `${p.name}, ${has(p.water).join(' and ')}`) })); // no @: a list should not ring five phones
        }
        else if (o.act === 'unsure') out.push(chain.soon && ['amount', 'coin', 'who', 'many'].includes(o.why) ? say.refused.soon : say.unsure[o.why]);
        else if (o.act === 'balance') {
          const list = [];
          for (const c of Object.keys(COINS)) { const k = await chain.account(post.author.id, c); if (k) { const spent = chain.now() >= k.from + 604800000 ? 0n : k.spent, may = k.week > spent ? k.week - spent : 0n; list.push([`${amount(k.money)} ${c}`, `${amount(may < k.money ? may : k.money)} ${c}`]); } }
          out.push(list.length ? say.balance(s, { list }) : say.refused.link);
        } else {
          if (o.act === 'water' && chain.network === 'testnet') { out.push(say.waterTestnet()); continue; }
          const { n, what, people } = plan.get(o);
          if (o.act === 'water') { await step(async (p) => { const g = await chain.give(post.author, o.coin, n, s, p); if (g?.id) createdIds.push(g.id); }); out.push(say.water(s, { what })); picture = receipt(what, post.author.name, null); continue; }
          if (o.act === 'bounty') { await step(async (p) => { const b = await chain.postBounty(post.author, o.coin, n, o.topic, s, p); if (b?.id) createdIds.push(b.id); }); out.push(say.bounty(s, { what, topic: o.topic })); picture = receipt(what, post.author.name, 'bounty'); continue; }
          const home = []; for (const who of people) await step(async (p) => { const g = await chain.send(post.author, who, o.coin, n, s, p); if (g?.id) createdIds.push(g.id); if (g.state === 'claimed') home.push(who); });
          picture = receipt(what, post.author.name, people.length === 1 ? people[0].name : people.map((p) => p.name));
          out.push(say.sent(s, { what, to: people.map((p) => '@' + p.name), home, many: people.length > 1 }));
        }
      }
    } catch (e) {
      if (!(e instanceof Refused)) throw e; // the network, not the rules: leave the post for the next round
      const why = e.full ? e.full : e.why === 'noPrice' ? say.noPrice() : typeof say.refused[e.why] === 'function' ? say.refused[e.why](e.h) : say.refused[e.why] || say.unsure.what;
      return { text: (done ? say.partly(s, { done, of: total }) : '') + why, by, orders, ok: false };
    }
    let walrusBlobId = null, walrusUrl = null;
    if (picture && walrus) {
      const uploaded = await walrus(picture, { contentType: 'image/png' }).catch(() => null);
      if (uploaded?.blobId) {
        walrusBlobId = uploaded.blobId;
        walrusUrl = uploaded.url;
        if (createdIds.length) chain.attachWalrus?.(createdIds, uploaded);
      }
    }
    return { text: out.join('\n\n').slice(0, 280), by, orders, picture, ...(walrusBlobId && { walrusBlobId, walrusUrl }), ok: orders[0].act !== 'unsure' };
  };
}
