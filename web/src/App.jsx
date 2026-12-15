import { useLanguage } from './useLanguage.js';
import { tr } from './i18n.js';
import React, { useEffect, useMemo, useState } from 'react';
import { Panel, PanelGroup } from 'react-resizable-panels';
import { Toaster } from 'sonner';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AlertTriangle, Clock } from 'lucide-react';
import { checkSession, connect, send } from './server.js';
import { useData, useUi, LAYOUTS } from './store.js';
import { computeTodayStats, evaluateDiscipline, fmtCountdown, fmtSignedUsd } from './discipline.js';
import { fmtUsd } from './format.js';
import { TopBar } from './components/TopBar.jsx';
import { WatchlistOverlay } from './components/WatchlistOverlay.jsx';
import { SPAGHETTI_CHANNEL, SpaghettiOverlay, SpaghettiView } from './components/SpaghettiOverlay.jsx';
import { NewsFeed } from './components/NewsFeed.jsx';
import { ChartGrid } from './components/ChartGrid.jsx';
import { AccountPanel } from './components/AccountPanel.jsx';
import { CoinPicker } from './components/CoinPicker.jsx';
import { ResizeHandle } from './components/ResizeHandle.jsx';
import { StatusBar } from './components/StatusBar.jsx';
import { SettingsDialog } from './components/SettingsDialog.jsx';
import { PnlDashboard } from './components/PnlDashboard.jsx';
import { MobileApp } from './components/MobileApp.jsx';
import { WelcomeDialog } from './components/WelcomeDialog.jsx';

const MOBILE_QUERY = '(max-width: 820px)';

/** Phone-sized screen (also a narrow PC window). */
function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

function useChartSubscriptions(mobile) {
  const connected = useData((s) => s.connected);
  const layout = useUi((s) => s.layout);
  const charts = useUi((s) => s.charts);
  const active = useUi((s) => s.active);
  // A phone shows one chart, so it only streams that one.
  const key = (mobile ? [charts[active]] : charts.slice(0, LAYOUTS[layout]))
    .map((c) => `${c.symbol}:${c.interval}`)
    .join(',');
  useEffect(() => {
    if (!connected) return;
    send({
      t: 'charts',
      charts: key.split(',').map((x) => {
        const [symbol, interval] = x.split(':');
        return { symbol, interval };
      }),
    });
  }, [connected, key, mobile, layout]);
  // Watchlist mini charts are polled by the demo adapter from useUi while the window is open.
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('.limit-entry-dialog') || useUi.getState().welcomeOpen) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if (e.key === ',' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        useUi.getState().setSettingsOpen(true);
        return;
      }
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        const { active, openPicker } = useUi.getState();
        openPicker(active);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function StandaloneSpaghetti() {
  const theme = useUi((s) => s.theme);
  useEffect(() => connect(), []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== 'doms-equity-demo-ui' || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed?.state?.theme) useUi.getState().setTheme(parsed.state.theme);
      } catch { /* ignore */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return (
    <Tooltip.Provider delayDuration={300}>
      <div className="app spag-standalone-app">
        <SpaghettiView standalone={true} />
      </div>
      <CoinPicker />
      <Toaster position="bottom-right" theme="dark" visibleToasts={3} toastOptions={{ className: 'toast', duration: 4000 }} />
    </Tooltip.Provider>
  );
}

export default function App() {
  useLanguage();
  const session = useData((s) => s.session);
  const standaloneSpaghetti = useMemo(
    () => new URLSearchParams(window.location.search).get('view') === 'spaghetti',
    [],
  );
  useEffect(() => {
    checkSession();
  }, []);
  if (!session) return null; // checking (a few ms on this PC)
  if (standaloneSpaghetti) return <StandaloneSpaghetti />;
  return <Terminal />;
}

/** Soft advisory banner when daily loss limit or consecutive-loss streak is reached. Never blocks or closes trades. */
function DisciplineBanner() {
  const hasKeys = useData((s) => s.connected); // the virtual account exists while the demo runs
  const closedPnl = useData((s) => s.closedPnl);
  const givebackWarn = useUi(s => s.givebackWarn);
  const dailyLossLimit = useUi((s) => s.dailyLossLimit);
  const lossStreakWarn = useUi((s) => s.lossStreakWarn);
  const cooldownMin = useUi((s) => s.cooldownMin);
  const dismissedKey = useUi((s) => s.disciplineDismissedKey);
  const setPref = useUi((s) => s.setPref);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => {
      const current = new Date();
      setNow(+current);
      if (useUi.getState().todayClock !== current.toDateString()) setPref({ todayClock: current.toDateString() });
    };
    tick();
    const timer = setInterval(tick, 30000);
    window.addEventListener('focus',tick);
    return () => { clearInterval(timer); window.removeEventListener('focus',tick); };
  },[closedPnl, setPref]);

  const stats = useMemo(() => computeTodayStats(closedPnl, now), [closedPnl, now]);
  const disc = evaluateDiscipline(stats, { givebackWarn, dailyLossLimit, lossStreakWarn, cooldownMin }, now, dismissedKey);

  useEffect(() => {
    if (!disc.cooldownActive) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [disc.cooldownActive]);

  if (!hasKeys || !disc.showBanner) return null;
  const pnlText = fmtSignedUsd(stats.pnl, fmtUsd);
  const wr = stats.winRate != null ? `${Math.round(stats.winRate)} %` : '–';
  return (
    <div className={`discipline-banner ${disc.dailyHit ? 'danger' : 'warn'}`} role="status">
      <AlertTriangle size={14} aria-hidden="true" />
      <span className="discipline-text">
        <b>{tr("Pozor na disciplínu:")}</b> {disc.reason}{tr(" · dnes ")}{pnlText} (WR {wr})
      </span>
      {disc.cooldownActive && (
        <span className="discipline-cooldown">
          <Clock size={12} aria-hidden="true" />{tr("Doporučená pauza ")}{fmtCountdown(disc.cooldownRemainingSec)}
        </span>
      )}
      <button type="button" className="ghost-button discipline-dismiss" onClick={() => setPref({ disciplineDismissedKey: stats.key })}>
        {disc.cooldownActive ? tr("Přeskočit pauzu") : tr("Rozumím")}
      </button>
    </div>
  );
}

function Terminal() {
  const mobile = useIsMobile();
  const theme = useUi((s) => s.theme);
  const newsScale = useUi((s) => s.newsScale);
  const tradeScale = useUi((s) => s.tradeScale);
  const watchOpen = useUi((s) => s.watchOpen);
  const chartEffects = useUi((s) => s.chartEffects);
  useEffect(() => {
    document.documentElement.dataset.chartFx = chartEffects ? 'on' : 'off';
  }, [chartEffects]);

  useEffect(() => connect(), []);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel(SPAGHETTI_CHANNEL);
    ch.onmessage = (e) => {
      if (e.data?.type === 'openSymbol' && typeof e.data.symbol === 'string') {
        useUi.getState().showOnActive(e.data.symbol);
      }
    };
    return () => ch.close();
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--news-scale', String(newsScale));
    root.setProperty('--trade-scale', String(tradeScale));
  }, [newsScale, tradeScale]);
  useChartSubscriptions(mobile);
  useShortcuts();

  return (
    <Tooltip.Provider delayDuration={300}>
      {mobile ? (
        <MobileApp />
      ) : (
      <div className="app">
        <TopBar />
        <DisciplineBanner />
        <PanelGroup direction="horizontal" autoSaveId="nt-main" className="workspace">
          <Panel defaultSize={32} minSize={18} maxSize={60} order={1}>
            <NewsFeed />
          </Panel>
          <ResizeHandle />
          <Panel minSize={30} order={2}>
            <div className={`workspace-right ${watchOpen ? 'watch-open' : ''}`}>
            <PanelGroup direction="vertical" autoSaveId="nt-right">
              <Panel defaultSize={64} minSize={25} order={1}>
                <ChartGrid />
              </Panel>
              <ResizeHandle direction="vertical" />
              <Panel defaultSize={36} minSize={12} order={2}>
                <AccountPanel />
              </Panel>
            </PanelGroup>
            <WatchlistOverlay />
            <SpaghettiOverlay />
            </div>
          </Panel>
        </PanelGroup>
        <StatusBar />
      </div>
      )}
      <>
        <CoinPicker />
        <SettingsDialog />
        <PnlDashboard />
        <WelcomeDialog />
        <Toaster
          position={mobile ? 'top-center' : 'bottom-right'}
          theme="dark"
          visibleToasts={4}
          toastOptions={{ className: 'toast', duration: 4500 }}
        />
      </>
    </Tooltip.Provider>
  );
}
