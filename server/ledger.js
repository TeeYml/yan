// The pretend chain: the same rules as move/sources/gifts.move, in memory, for trying things out without money
import { COINS, GIFT_DAYS, RULES, units } from '../shared.js';
const WEEK = 604800000;
// Who gave how much water. A gift that nobody claimed and turned into water counts for the one who sent it.
export function totals(gifts) {
  const water = {}, by = new Map();
  for (const g of gifts) if (g.state === 'water' || g.state === 'turned into water') { const n = BigInt(g.amount); water[g.coin] = (water[g.coin] || 0n) + n; const p = by.get(g.from.id) || { name: g.from.name, water: {} }; p.water[g.coin] = (p.water[g.coin] || 0n) + n; by.set(g.from.id, p); }
  return { water, people: [...by.values()] };
}
export class Refused extends Error { constructor(why) { super(why); this.why = why; } }

export class Ledger {
  constructor(now = Date.now) { this.now = now; this.links = new Map(); this.wallets = new Map(); this.accounts = new Map(); this.gifts = new Map(); this.bounties = new Map(); this.served = new Set(); this.water = { SUI: 0n, LOFI: 0n }; this.n = 0; }
  // Everybody in the pretend world starts with some pretend money
  wallet(x) { if (!this.links.has(x)) this.links.set(x, 'w' + x); const w = this.links.get(x); if (!this.wallets.has(w)) this.wallets.set(w, { SUI: units('50'), LOFI: units('20000') }); return w; }
  begun(post) { return [...this.served].some((k) => k.startsWith(post + ':')); }
  async linked(x) { return this.links.get(x) || null; }
  async account(x, coin) { return this.accounts.get(x + coin) || null; }
  async open(x, coin, n, rules) {
    if (!this.links.has(x)) throw new Refused('link');
    const w = this.wallet(x), p = this.wallets.get(w); if (this.accounts.has(x + coin)) return this.fill(x, coin, n);
    if (n <= 0n || p[coin] < n) throw new Refused('purse'); p[coin] -= n;
    this.accounts.set(x + coin, { owner: w, coin, money: n, gift: units(RULES[coin].gift), week: units(RULES[coin].week), from: this.now(), spent: 0n, paused: false, toWater: false, ...rules });
  }
  async fill(x, coin, n) { const p = this.wallets.get(this.wallet(x)), s = this.accounts.get(x + coin); if (!s) throw new Refused('account'); if (n <= 0n || p[coin] < n) throw new Refused('purse'); p[coin] -= n; s.money += n; }
  async takeOut(x, coin, n) { const s = this.accounts.get(x + coin); if (!s) throw new Refused('account'); if (n <= 0n || s.money < n) throw new Refused('empty'); s.money -= n; this.wallets.get(s.owner)[coin] += n; }
  async rules(x, coin, r) { const s = this.accounts.get(x + coin); if (!s) throw new Refused('account'); Object.assign(s, r); }
  take(x, coin, n, post, part) {
    const s = this.accounts.get(x + coin), k = post + ':' + part;
    if (!s) throw new Refused('account'); if (this.served.has(k)) throw new Refused('served'); if (s.paused) throw new Refused('paused'); if (n <= 0n) throw new Refused('amount'); if (n > s.gift) throw new Refused('gift');
    const fresh = this.now() >= s.from + WEEK, spent = fresh ? 0n : s.spent;
    if (spent + n > s.week) throw new Refused('week'); if (s.money < n) throw new Refused('empty');
    if (fresh) s.from = this.now(); s.spent = spent + n; s.money -= n; this.served.add(k); return s;
  }
  async send(from, to, coin, n, post, part) {
    const s = this.take(from.id, coin, n, post, part), g = { id: 'g' + ++this.n, from, to, coin, amount: n, at: this.now(), until: this.now() + GIFT_DAYS * 86400000, toWater: s.toWater, state: 'waiting', post };
    this.gifts.set(g.id, g); if (this.links.has(to.id) && this.wallets.has(this.links.get(to.id))) await this.claimOne(g.id); return g;
  }
  async give(from, coin, n, post, part) { this.take(from.id, coin, n, post, part); this.water[coin] += n; const g = { id: 'g' + ++this.n, from, to: null, coin, amount: n, at: this.now(), state: 'water', post }; this.gifts.set(g.id, g); return g; }
  async postBounty(from, coin, n, topic, post, part) {
    const s = this.take(from.id, coin, n, post, part), b = { id: 'b' + ++this.n, kind: 'bounty', from, to: null, coin, amount: n, topic: topic || '', at: this.now(), toWater: s.toWater, state: 'open', post };
    this.bounties.set(b.id, b); this.gifts.set(b.id, b); return b;
  }
  async awardBounty(from, winner, id) {
    const b = id ? this.bounties.get(id) : [...this.bounties.values()].reverse().find((q) => q.from.id === from.id && q.state === 'open');
    if (!b || b.state !== 'open' || b.from.id !== from.id) throw new Refused('noBounty');
    if (winner.id === from.id) throw new Refused('self');
    b.state = 'awarded'; b.to = winner;
    const w = this.links.get(winner.id);
    if (w && this.wallets.has(w)) { this.wallets.get(w)[b.coin] += b.amount; b.direct = true; }
    else {
      const g = { id: 'g' + ++this.n, from, to: winner, coin: b.coin, amount: b.amount, at: this.now(), until: this.now() + GIFT_DAYS * 86400000, toWater: b.toWater, state: 'waiting', post: b.post, bountyId: b.id };
      this.gifts.set(g.id, g); b.giftId = g.id; b.direct = false;
    }
    return b;
  }
  async refundBounty(from, id) {
    const b = id ? this.bounties.get(id) : [...this.bounties.values()].reverse().find((q) => q.from.id === from.id && q.state === 'open');
    if (!b || b.state !== 'open' || b.from.id !== from.id) throw new Refused('noBounty');
    b.state = 'refunded'; this.wallets.get(this.links.get(from.id))[b.coin] += b.amount; return b;
  }
  attachWalrus(ids, walrus) {
    if (!walrus?.blobId) return;
    for (const id of ids) {
      const g = this.gifts.get(id); if (g) { g.walrusBlobId = walrus.blobId; g.walrusUrl = walrus.url; }
      const b = this.bounties.get(id); if (b) { b.walrusBlobId = walrus.blobId; b.walrusUrl = walrus.url; }
    }
  }
  // From the wallet itself, no bot and no limits
  async gift(from, to, coin, n) {
    const p = this.wallets.get(this.links.get(from.id)); if (!p) throw new Refused('link'); if (n <= 0n || p[coin] < n) throw new Refused('purse'); p[coin] -= n;
    const g = { id: 'g' + ++this.n, from, to, coin, amount: n, at: this.now(), until: this.now() + GIFT_DAYS * 86400000, toWater: false, state: 'waiting' }; this.gifts.set(g.id, g); if (this.links.has(to.id)) await this.claimOne(g.id); return g;
  }
  async pour(from, coin, n) { const p = this.wallets.get(this.links.get(from.id)); if (!p) throw new Refused('link'); if (n <= 0n || p[coin] < n) throw new Refused('purse'); p[coin] -= n; this.water[coin] += n; const id = 'g' + ++this.n; this.gifts.set(id, { id, from, to: null, coin, amount: n, at: this.now(), state: 'water' }); }
  async back(x, id) { const g = this.gifts.get(id); if (g?.state !== 'waiting' || g.from.id !== x) throw new Refused('gone'); this.wallets.get(this.links.get(x))[g.coin] += g.amount; g.state = 'taken back'; return g; }
  async undo(from) { const g = [...this.gifts.values()].reverse().find((q) => q.from.id === from.id && q.state === 'waiting'); if (!g) throw new Refused('gone'); return this.back(from.id, g.id); }
  async claimOne(id) { const g = this.gifts.get(id); if (g?.state !== 'waiting') return; const w = this.links.get(g.to.id); if (!w) throw new Refused('link'); if (this.now() >= g.until) throw new Refused('late'); this.wallets.get(w)[g.coin] += g.amount; g.state = 'claimed'; }
  async claim(x) { this.wallet(x); for (const g of await this.waiting(x)) await this.claimOne(g.id); }
  async waiting(x) { return [...this.gifts.values()].filter((g) => g.state === 'waiting' && g.to.id === x && this.now() < g.until); }
  async about(x) { return [...this.gifts.values()].filter((g) => g.from.id === x || g.to?.id === x).reverse().slice(0, 40); }
  async totals() { return totals(this.gifts.values()); }
  async giveBack() { for (const g of this.gifts.values()) if (g.state === 'waiting' && this.now() >= g.until) { if (g.toWater) { this.water[g.coin] += g.amount; g.state = 'turned into water'; } else { this.wallets.get(this.links.get(g.from.id))[g.coin] += g.amount; g.state = 'returned'; } } }
}
void COINS;
