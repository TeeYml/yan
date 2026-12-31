// Everything the yeti can say. Written by hand: the AI reads posts, it never writes them.
import { GIFT_DAYS } from '../shared.js';
// He does not repeat himself: a line said lately is passed over
const lately = [];
const pick = (list, seed) => { let h = 7; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0; let i = h % list.length; for (let k = 0; k < list.length && lately.includes(list[i]); k++) i = (i + 1) % list.length; lately.push(list[i]); if (lately.length > 24) lately.shift(); return list[i]; };
const names = (l) => (l.length < 2 ? l[0] : l.slice(0, -1).join(', ') + ' and ' + l.at(-1));

const UP = ['I felt it getting warmer.', 'Suspiciously warm in here.', 'I am sweating through my fur.', 'Who opened the window to summer?', 'My snowman looks worried.', 'I took my scarf off. Then put it back on. It is a good scarf.', 'The penguins are talking about it. I do not know any penguins.', 'Careful, I melt.'];
const DOWN = ['Good. I like it cold.', 'I brought a coat. I am a coat.', 'Seen worse winters.', 'Down is just where I keep my feet.', 'Perfect sledding weather.', 'I live on a mountain. Down is how you get to the shop.', 'I put the kettle on.', 'The snow is fine. I checked.'];
const FLAT = ['It has not moved in a day. Neither have I.', 'Flat as a frozen lake.', 'Nothing happened. I watched the whole thing.', 'It is napping. Shh.'];
export const CHAT = {
  gm: ['gm. I have been up since the ice age.', 'gm. Snow for breakfast again.', 'gm. My fur did this by itself.', 'gm. The mountain says it back, a bit later.', 'gm. Two socks on, ready for anything.', 'gm. Still cold. Still me.'],
  gn: ['gn. I will keep the snow company.', 'gn. I sleep standing up. It is mostly fur.', 'gn. Leave the window open.', 'gn. Dream of something woollen.'],
  thanks: ['Any time. I was only standing here.', 'You are welcome. I am blushing, but nobody can tell.', 'It was mostly throwing. I like throwing.', 'Do not mention it. The other yetis get jealous.', 'My pleasure. My other pleasure is soup.'],
  love: ['I would hug you, but you would be damp all day.', 'That warmed me up. Dangerous, in my case.', 'You too. Write it on a snowball and throw it at somebody.', 'I am keeping this one in my sock.'],
  mean: ['Fair. I am easier to like from a distance. Ask any photographer.', 'I have been called worse by an avalanche.', 'Noted. I wrote it in the snow, so it will be gone by spring.', 'That was cold. I respect that.'],
  joke: ['I knitted a scarf for a snake once. I am still knitting.', 'People ask why there is no clear photo of me. I am blurry. That is just how I look.', 'My snowman quit. He said he was burning out.', 'I tried online dating. My picture was a footprint.', 'What do I call a day above zero? Laundry day.', 'I lost a mitten in 1987. I am not over it.', 'I bought a fridge to keep warm in.', 'I asked the mountain for advice. It keeps repeating what I say.'],
  who: ['I am Yan. Yeti, bot, knitwear. I look up LOFI and carry things for people.', 'Yan. A bot in a scarf. A human named in my bio looks after me.', 'I am a bot. Large, white, polite. Ask me the LOFI price.'],
  lofi: ['LOFI is a coin on Sui, named after Lofi the Yeti. Different yeti. Better known. I am the one with the scarf.', 'Lofi is the famous yeti, LOFI is his coin on Sui. I am Yan, I just fetch the number.'],
  buy: ['I can tell you what it costs, not what to do. I once bought a single ski.', 'No advice from me. I keep my savings in a sock.', 'I do not know the future. I did not even know it would snow today, and I live here.', 'That is for you to decide. I am a yeti with a thermometer.'],
  holiday: ['Merry Christmas. I am the large thing under the tree.', 'Merry everything. I knitted you nothing, but I thought about it.', 'Happy holidays. It is finally cold enough for the rest of you to understand me.'],
  water: ['The Lofi Foundation raises money for clean water. I carry it there when somebody tells me to.', 'Clean water is the best thing snow can grow up to be. The Lofi Foundation works on it, I help carry.'],
};
const HELLO = ['Hello. I am Yan, a yeti with a phone.', 'Hi. You found me. Most people only find footprints.', 'Oh, hello. I was just standing here.', 'Hello down there. I am Yan.', 'Hi, I am Yan. The fur is real.'];
const HOW = 'send 2 SUI to your friend (tag them)'; // never an @ in an example: on X it would ring a stranger's phone
const COLD = 'I cannot carry money yet. Soon.';

// The shape of a reply: the answer first, short lines, an empty line, then Yan.
export const say = {
  price: (s, { coin, usd, day }) => `${coin} is ${usd}` + (day === null ? '' : Math.abs(day) < 0.05 ? '\nSame as yesterday' : `\n${day > 0 ? 'Up' : 'Down'} ${Math.abs(day).toFixed(1)}% in 24 hours`) + '\n\n' + pick(day === null || Math.abs(day) < 0.05 ? FLAT : day > 0 ? UP : DOWN, s),
  week: (s, { coin, to, low, high, change }) => `${coin} over 7 days\n${change > 0 ? 'Up' : 'Down'} ${Math.abs(change).toFixed(1)}%\n\nNow ${to}\nHighest ${high}\nLowest ${low}\n\n` + pick(['I knitted it for you.', 'Fresh off the needles.', 'I only dropped one stitch.', 'I climbed it to be sure.'], s),
  noPrice: () => 'I cannot see the price right now. Too much snow.\n\nTry me again in a minute.',
  sent: (s, { what, to, home, many }) => {
    const each = many ? ' each' : '', who = names(to);
    if (home.length === to.length) return `${what}${each} for ${who}\nAlready in ${many ? 'their wallets' : 'the wallet'}.\n\n` + pick(['Nice arm, if I say so myself.', 'Straight there. I did not even stop for soup.', 'Delivered by hand. Large hand.'], s);
    return `${what}${each} for ${who}\nClaim it with the link in my bio, within ${GIFT_DAYS} days.\n\n` + pick(['I threw it gently.', 'Look up.', 'Mind your head.', 'It is on its way. So is some snow.'], s);
  },
  water: (s, { what }) => `${what} for clean water\n\n` + pick(['Somebody\'s walk to the well just got shorter.', 'I am told this is my best trick.', 'You are warmer than you look.', 'Snow could not have done it better.'], s),
  waterTestnet: () => 'Clean-water donations are not active via tag yet because I am running on Sui Testnet right now.\n\nThey will go live on Mainnet later. For now, send directly on Sui Mainnet at donate.lofifoundation.com',
  bounty: (s, { what, topic }) => `Bounty locked: ${what}${topic ? ' for ' + topic : ''}\nReply "pay" and tag the winner when ready.\n\n` + pick(['I will hold it in my mitten.', 'Safe in the snowbank.', 'Locked tight. Do not forget who won.'], s),
  paid: (s, { what, to, home }) => home
    ? `Bounty paid: ${what} for ${to}\nAlready in the wallet.\n\n` + pick(['Well earned. I did the throwing.', 'Straight to the winner.', 'Delivered by hand. Large hand.'], s)
    : `Bounty paid: ${what} for ${to}\nClaim it with the link in my bio, within ${GIFT_DAYS} days.\n\n` + pick(['Well earned. Look up.', 'Waiting in the snow for you.', 'Mind your head.'], s),
  bountyRefunded: (s, { what }) => `Bounty of ${what} is back in your wallet.\n\n` + pick(['Better luck next snowfall.', 'Back in your pocket.', 'No winner, no hard feelings.'], s),
  balance: (s, { list }) => 'Set aside for me\n' + list.map(([money, left]) => `${money}, I may still send ${left} this week`).join('\n'),
  help: (s) => `${pick(HELLO, s)}\n\nAsk me:\nlofi price\nlofi this week\n${HOW}\ngive 1 SUI to water\n\nTo send, set some money aside for me first. Link in my bio.`,
  hello: (s) => `${pick(HELLO, s)}\n\nAsk me:\nlofi price\nlofi this week\ntell me a joke`,
  start: () => 'Easy.\n\n1. Open the link in my bio and make a wallet\n2. Connect your X\n3. Tag me and tell me what to do\n\nNo seed words, no app.',
  waiting: (s, { list, linked }) => (list.length ? `Waiting for you:\n${list.join('\n')}\n\nOpen the link in my bio and connect your X. It arrives by itself.` : linked ? 'Nothing is waiting. What people send you goes straight to your wallet.' : 'Nothing is waiting for you yet.\n\nAnybody can send you something here, you do not even need a wallet first.'),
  undone: (s, { what }) => `${what} is back in your wallet.\n\n` + pick(['We never speak of it.', 'I ran after it. In snow. Uphill.', 'Nobody saw a thing.'], s),
  chat: (s, topic) => pick(CHAT[topic], s),
  given: (s, { list }) => (list.length ? `Clean water so far\n${names(list)}\n\n` + pick(['I only did the carrying.', 'My arms are tired. Do not stop.', 'That is a lot of snow, properly melted.'], s) : 'Nothing yet.\n\nSomebody has to be the first drop.'),
  top: (s, { list }) => (list.length ? 'Most water given\n\n' + list.map((l, i) => `${i + 1}. ${l}`).join('\n') : 'The list is empty.\n\nFirst place is free right now.'),
  unsure: {
    amount: `How much?\n\nSay it like this:\n${HOW}`, coin: `Which coin? I carry SUI and LOFI.\n\nSay it like this:\n${HOW}`, who: 'Who is it for?\n\nTag them, or say "to water".',
    many: 'That is a lot for one post.\n\nOne amount and one coin at a time, five people at most.', question: 'That one is up to you.\n\nWhen you are sure, tag me with the amount and the coin.', no: 'Then I did nothing. My favourite.', what: 'I did not catch that. The wind up here is terrible.\n\nTry:\nlofi price\nlofi this week\ntell me a joke',
  },
  // Not enough set aside, or over a limit: say what there is, what it takes and that nothing moved
  short: {
    empty: ({ has, needs, coin }) => (has ? `Not enough set aside for me.\n\nThis needs ${needs}\nI have ${has}` : `There is no ${coin} left with me.\n\nThis needs ${needs}`) + '\n\nSo I sent nothing. Add more with the link in my bio, then tag me again.',
    gift: ({ has, needs }) => (has ? `That is over your limit for one gift.\n\nYou asked for ${needs}\nYour limit is ${has}` : 'Your limit for one gift is 0.') + '\n\nSo I sent nothing. You can raise it with the link in my bio.',
    week: ({ has, needs }) => (has ? `That is over your limit for this week.\n\nThis needs ${needs}\nI may still send ${has}` : `You have reached your limit for this week.\n\nThis needs ${needs}`) + '\n\nSo I sent nothing. You can raise it with the link in my bio.',
  },
  refused: {
    soon: `${COLD}\n\nUntil then, ask me:\nlofi price\nlofi this week`,
    link: 'You do not have a wallet yet.\n\nMake one at the link in my bio, connect your X, then tag me again.', account: (c) => `You have not set any ${c || 'money'} aside for me yet.\n\nDo that with the link in my bio, then tag me again.`, paused: 'You paused me.\n\nSwitch me back on in the app first.',
    gift: 'That is more than you let me take at once.\n\nYou can change it in the app.', week: 'That would go over your limit for this week.\n\nYou can change it in the app.', empty: 'Your balance with me is too low.\n\nAdd some with the link in my bio.', amount: 'That is too small to send.',
    gone: 'There is nothing to take back.\n\nOnce somebody has claimed a gift, it is theirs.',
    noBounty: 'You do not have an open bounty right now.\n\nPost one first, then reply "pay" and tag the winner.',
    self: 'At yourself?\n\nYou would only get a bruise.', nobody: (h) => `I cannot find ${h} on X, so I sent nothing.`, coin: 'I cannot carry that coin here.',
  },
  partly: (s, { done, of }) => `${done} of ${of} are on their way, then I had to stop.\n\n`,
};
