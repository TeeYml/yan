import { useEffect, useState } from 'react';
import { HANDLE, NAME } from '../shared.js';
import { Yan, useYan, useYanState } from './useYan.js';
import { Band, Peek } from './Knitted.jsx';
import Home from './Home.jsx';
import Wallet from './Wallet.jsx';

const here = () => (location.hash === '#wallet' ? 'wallet' : 'home');

export default function App() {
  const yan = useYanState(), [page, setPage] = useState(here);
  useEffect(() => { const go = () => { setPage(here()); scrollTo(0, 0); }; addEventListener('hashchange', go); return () => removeEventListener('hashchange', go); }, []);
  useEffect(() => { document.title = page === 'wallet' ? `Wallet, ${NAME}` : `${NAME}, the AI agent for sending crypto on X`; }, [page]);
  return (
    <Yan.Provider value={yan}>
      <div className={'page ' + page}>
        {page === 'home' ? <Home /> : <>
          <div className="top"><Bar><a className="go" href={`https://x.com/${HANDLE}`} target="_blank" rel="noopener">@{HANDLE}</a></Bar><Band /></div>
          <main><div className="column"><Peek /><Wallet /></div></main>
        </>}
        <footer><p>{NAME} is an independent community-built X tipping bot on Sui for the CLAY Hackathon, not affiliated with X or the Lofi Foundation.</p></footer>
      </div>
    </Yan.Provider>
  );
}
export const Bar = ({ children }) => {
  const { info } = useYan();
  const isTestnet = !info || info.network !== 'mainnet';
  return (
    <nav className="bar">
      <a className="logo" href="#">{NAME}</a>
      {isTestnet && <span className="net-pill" title="Connected to Sui Testnet">Sui Testnet</span>}
      {children}
    </nav>
  );
};
