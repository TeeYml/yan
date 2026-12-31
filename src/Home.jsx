import { HANDLE } from '../shared.js';
import { useYan } from './useYan.js';
import { Hero } from './Knitted.jsx';
import { Bar } from './App.jsx';

const EXAMPLES = [
  ['send 2 SUI to @friend', 'Held for them until they sign in with X. No wallet needed.'],
  ['lofi price?', 'Replies with the live price and a knitted chart.'],
  ['give 1 SUI to water', 'Sent straight to the Lofi Foundation clean water fund.'],
];
const SKILLS = ['Send crypto to anybody on X', 'Split a bill', 'Check LOFI', 'Give clean water'];

export default function Home() {
  const { address } = useYan();
  return <>
    <div className="top"><Hero /><h1 className="hide">Yan, an AI agent on X. Tag me.</h1><Bar><a className="go" href="#wallet">Wallet</a></Bar></div>
    <main>
      <section className="tagline">
        <p className="say">
          Tag <a className="handle" href={`https://x.com/${HANDLE}`} target="_blank" rel="noopener">@{HANDLE}</a> and he works out what you mean.
        </p>
        <ul className="cando" aria-label="What Yan can do">
          {SKILLS.map((item) => <li key={item}>{item}</li>)}
        </ul>
        <p className="guard">He can only touch what you set aside for him. Running on Sui Testnet (clean-water donations verify on Sui Mainnet).</p>
        <div className="ways">
          <a className="btn" href="#wallet">{address ? 'Open your wallet' : 'Get your wallet'}</a>
          <a className="btn b" href={'https://x.com/intent/post?text=' + encodeURIComponent(`@${HANDLE} lofi price?`)} target="_blank" rel="noopener">Ask him the LOFI price</a>
        </div>
      </section>
      <section className="onx" aria-label="What to write">
        {EXAMPLES.map(([text, note]) => <div className="label" key={text}><p className="tweet"><b>@{HANDLE}</b> {text}</p><p className="note">{note}</p></div>)}
      </section>
    </main>
  </>;
}
