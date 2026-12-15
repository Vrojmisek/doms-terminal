import { LanguageSwitch } from './LanguageSwitch.jsx';
import { tr } from '../i18n.js';
import { useChartTime } from '../useChartTime.js';
import React, { useEffect, useRef, useState } from 'react';
import { CandlestickChart, Newspaper, Settings, Wallet } from 'lucide-react';
import { sizesFor, useData, useUi } from '../store.js';
import { fmtSize, fmtUsd } from '../format.js';
import { NewsFeed } from './NewsFeed.jsx';
import { ChartPane } from './ChartGrid.jsx';
import { AccountPanel } from './AccountPanel.jsx';
import { HelpButton } from './WelcomeDialog.jsx';
import { WatchButton, WatchlistOverlay } from './WatchlistOverlay.jsx';

/** Compact header: account, connection, clock. */
function MobileTop() {
  const chartTime = useChartTime();
  const settings = useData((s) => s.settings);
  const wallet = useData((s) => s.wallet);
  const demo = useData((s) => s.demo);
  const connected = useData((s) => s.connected);
  const rtt = useData((s) => s.localRtt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const tone = !connected ? 'bad' : rtt == null || rtt < 150 ? 'ok' : rtt < 400 ? 'warn' : 'bad';
  return (
    <header className="m-top">
      <span className={`env demo-badge env-${settings.mode}`}>DEMO</span>
      <span className="m-equity">
        <small>Equity</small>
        <b>{fmtUsd(wallet?.equity)}</b>
      </span>
      <span className="m-spacer" />
      <span className={`m-conn ${demo.market === 'live' ? tone : 'warn'}`} title={demo.market === 'live' ? tr("Živá data Hyperliquid · trade[XYZ]; účet pouze virtuální") : tr("Tržní data nejsou aktuální; virtuální obchodování čeká na připojení")}>
        <i />
        <span>{demo.market === 'live' ? 'Hyperliquid' : tr("data · pauza")}</span>
      </span>
      <LanguageSwitch compact />
      <b className="m-clock">{chartTime.clock(now)}</b>
      <WatchButton />
      <HelpButton />
      <button className="icon-button" aria-label={tr("Nastavení")} onClick={() => useUi.getState().setSettingsOpen(true)}>
        <Settings size={18} />
      </button>
    </header>
  );
}

/** Default amount for the chart context menu; quick buttons show all four. */
function MobileSizes({ symbol }) {
  const quickSizes = useUi((s) => s.quickSizes);
  const shown = useUi((s) => sizesFor(s, symbol));
  const size = useUi((s) => s.size);
  const setSize = useUi((s) => s.setSize);
  return (
    <div className="m-sizes segmented" role="radiogroup" aria-label={tr("Výchozí velikost pro nabídku grafu")}>
      {quickSizes.map((s, i) => (
        <button key={i} role="radio" aria-checked={size === s} className={size === s ? 'on' : ''} onClick={() => setSize(s)}>
          ${fmtSize(shown[i] ?? s)}
        </button>
      ))}
    </div>
  );
}

export function MobileApp() {
  const [tab, setTab] = useState('news');
  useEffect(() => {
    const reveal = () => setTab('news');
    window.addEventListener('feed:reveal', reveal);
    return () => window.removeEventListener('feed:reveal', reveal);
  }, []);
  const active = useUi((s) => s.active);
  const symbol = useUi((s) => s.charts[s.active]?.symbol);
  const positions = useData((s) => s.positions.length);
  const watchOpen = useUi((s) => s.watchOpen);
  const newsCount = useData((s) => s.news.length);
  const seenNews = useRef(newsCount);
  const [unseen, setUnseen] = useState(0);

  // Tapping a stock in a headline jumps to its chart.
  const firstSymbol = useRef(true);
  useEffect(() => {
    if (firstSymbol.current) {
      firstSymbol.current = false;
      return;
    }
    setTab('chart');
  }, [symbol]);

  // Badge with headlines that arrived while looking at the chart or positions.
  useEffect(() => {
    if (tab === 'news') {
      seenNews.current = newsCount;
      setUnseen(0);
    } else setUnseen(Math.max(0, newsCount - seenNews.current));
  }, [newsCount, tab]);

  return (
    <div className="m-app">
      <MobileTop />
      <main className={`m-main ${watchOpen ? 'watch-open' : ''}`}>
        {/* Kept mounted (hidden) so switching tabs is instant and the chart keeps its data. */}
        <section className="m-view" hidden={tab !== 'news'}>
          <NewsFeed />
        </section>
        <section className="m-view m-chart" hidden={tab !== 'chart'}>
          <MobileSizes symbol={symbol} />
          <ChartPane index={active} visible={tab === 'chart' && !watchOpen} />
        </section>
        <section className="m-view" hidden={tab !== 'account'}>
          <AccountPanel />
        </section>
        <WatchlistOverlay onSelect={() => setTab('chart')} />
      </main>
      <nav className="m-tabs" aria-label={tr("Sekce")}>
        <button className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>
          <Newspaper size={20} />
          {tr("Zprávy")}
          {unseen > 0 && <span className="m-badge">{unseen > 99 ? '99+' : unseen}</span>}
        </button>
        <button className={tab === 'chart' ? 'on' : ''} onClick={() => setTab('chart')}>
          <CandlestickChart size={20} />
          {tr("Graf")}
        </button>
        <button className={tab === 'account' ? 'on' : ''} onClick={() => setTab('account')}>
          <Wallet size={20} />
          {tr("Pozice")}
          {positions > 0 && <span className="m-badge">{positions}</span>}
        </button>
      </nav>
    </div>
  );
}
