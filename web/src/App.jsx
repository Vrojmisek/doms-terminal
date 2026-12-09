import React, { useEffect, useState } from 'react';
import { Panel, PanelGroup } from 'react-resizable-panels';
import { Toaster } from 'sonner';
import * as Tooltip from '@radix-ui/react-tooltip';
import { checkSession, connect, send } from './server.js';
import { useData, useUi, LAYOUTS } from './store.js';
import { TopBar } from './components/TopBar.jsx';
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
import { WatchlistOverlay } from './components/WatchlistOverlay.jsx';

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
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e) => {
      if (useUi.getState().welcomeOpen) return;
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

export default function App() {
  const session = useData((s) => s.session);
  useEffect(() => {
    checkSession();
  }, []);
  if (!session) return null; // checking (a few ms on this PC)
  return <Terminal />;
}

function Terminal() {
  const mobile = useIsMobile();
  const theme = useUi((s) => s.theme);
  const newsScale = useUi((s) => s.newsScale);
  const tradeScale = useUi((s) => s.tradeScale);
  const watchOpen = useUi((s) => s.watchOpen);

  useEffect(() => connect(), []);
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
            </div>
          </Panel>
        </PanelGroup>
        <StatusBar />
      </div>
      )}
      <>
        <WelcomeDialog />
        <CoinPicker />
        <SettingsDialog />
        <PnlDashboard />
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
