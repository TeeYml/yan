// What the server and the page both need to know. The name lives here and nowhere else.
export const NAME = 'Yan';
export const HANDLE = 'yantheyeti'; // the bot's account on X, without the @
export const WATER = '0xb1a99b2135e594ed62506352a79362a146dda11398cacb187cb42533b66ce69c'; // published on donate.lofifoundation.com
export const COINS = {
  SUI: { decimals: 9, type: '0x2::sui::SUI', gecko: 'sui' },
  LOFI: { decimals: 9, type: '0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI', gecko: 'lofi-2', mainnetOnly: true },
};
export const GIFT_DAYS = 14;
// Small on purpose: real money, and the owner can raise them
export const RULES = { SUI: { gift: '1', week: '5' }, LOFI: { gift: '200', week: '1000' } };

// '2.5' becomes 2500000000n and back. No floats near money.
export function units(text, decimals = 9) {
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(String(text).trim());
  if (!m || (m[2] || '').length > decimals) return null;
  return BigInt(m[1] + (m[2] || '').padEnd(decimals, '0'));
}
export function amount(n, decimals = 9) {
  const s = BigInt(n).toString().padStart(decimals + 1, '0'), a = s.slice(0, -decimals), b = s.slice(-decimals).replace(/0+$/, '');
  return a.replace(/\B(?=(\d{3})+$)/g, ',') + (b ? '.' + b : '');
}
// What the owner of a wallet signs to say "this X account is me"
export const promise = (x, wallet, once) => `${NAME}\n\nI am @${x.name} on X (${x.id}) and this is my wallet:\n${wallet}\n\nGifts for @${x.name} will go here. This costs nothing and moves nothing.\n\n${once}`;
