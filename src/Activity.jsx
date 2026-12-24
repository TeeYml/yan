import { HANDLE } from '../shared.js';
import { ask, useYan } from './useYan.js';
import { Face } from './Knitted.jsx';
import { short } from './money.jsx';
const STATE = { waiting: 'Not claimed yet', claimed: 'Arrived', water: 'Given', returned: 'Came back', 'taken back': 'Taken back', 'turned into water': 'Became clean water', open: 'Bounty open', awarded: 'Bounty paid', refunded: 'Bounty refunded' };

export default function Activity() {
  const { history, me, info, busy, act } = useYan();
  if (!history.length) return <p className="lead">Nothing yet. What you send with @{HANDLE} shows up here.</p>;
  return <ul className="log">{history.slice(0, 10).map((g) => {
    const mine = g.from.id === me.id, who = g.to && (mine ? g.to.name : g.from.name);
    const title = g.kind === 'bounty'
      ? (who ? `Bounty ${mine ? 'to' : 'from'} @${who}` : (g.topic ? `Bounty: ${g.topic}` : 'Community bounty'))
      : (who ? `${mine ? 'To' : 'From'} @${who}` : 'Clean water');
    return (
      <li key={g.id}><Face name={who || (g.kind === 'bounty' ? 'bounty' : 'water')} />
        <div>
          <b>{title}</b>
          {g.digest ? <a href={`https://suiscan.xyz/${info.network}/tx/${g.digest}`} target="_blank" rel="noopener">{STATE[g.state] || g.state}</a> : <span>{STATE[g.state] || g.state}</span>}
          {g.walrusUrl && <>{' · '}<a href={g.walrusUrl} target="_blank" rel="noopener">Walrus proof</a></>}
        </div>
        <div><b>{mine ? '-' : '+'}{short(g.amount)} {g.coin}</b>{mine && g.to && g.state === 'waiting' && <button disabled={busy} onClick={() => act(async (w) => { await ask('live/seen', { digest: await w.takeBack(g.coin, g.id) }); })}>Take back</button>}</div>
      </li>
    );
  })}</ul>;
}
