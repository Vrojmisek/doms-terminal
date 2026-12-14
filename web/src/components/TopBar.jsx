import React, { useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import * as Popover from '@radix-ui/react-popover';
import {
  Activity,
  AlertTriangle,
  Eye,
  EyeOff,
  Pencil,
  Settings,
  Bell,
  BellOff,
  Check,
  Columns2,
  FlaskConical,
  LayoutGrid,
  Palette,
  Rows2,
  Square,
} from 'lucide-react';
import { HelpButton } from './WelcomeDialog.jsx';
import { send, setNewsSound, addScenario, WATCH_LIMIT } from '../server.js';
import { LEVERAGE_OPTIONS } from '../demo/paper.mjs';
import { useData, useUi } from '../store.js';
import { fmtSize, fmtUsd } from '../format.js';
import { computeTodayStats, evaluateDiscipline, fmtSignedUsd } from '../discipline.js';
import { useWatchHot } from './WatchlistOverlay.jsx';

export const THEMES = [
  { id: 'graphite', name: 'Grafit', swatch: ['#16181c', '#e8a33d'] },
  { id: 'charcoal', name: 'Uhel', swatch: ['#0f1012', '#ef8a4a'] },
  { id: 'slate', name: 'Břidlice', swatch: ['#1c1e22', '#d9bd78'] },
];

const LAYOUT_OPTIONS = [
  { id: '1', icon: Square, label: 'Jeden graf' },
  { id: '2h', icon: Columns2, label: 'Dva grafy vedle sebe' },
  { id: '2v', icon: Rows2, label: 'Dva grafy pod sebou' },
  { id: '4', icon: LayoutGrid, label: 'Čtyři grafy' },
];

function Tip({ text, children }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" sideOffset={6}>
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function QuickSizeInput({ index, value, max }) {
  const setQuickSize = useUi((s) => s.setQuickSize);
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const v = Math.round(Number(draft));
    if (v > 0) setQuickSize(index, Math.min(v, max));
    else setDraft(String(value));
  };
  return (
    <label className="quick-size">
      <span>{index + 1}.</span>
      <span className="quick-size-input">
        $
        <input
          inputMode="numeric"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          aria-label={`Rychlá velikost ${index + 1} v USD`}
        />
      </span>
    </label>
  );
}

function SizeControl() {
  const max = useData((s) => s.settings.maxOrderUsd);
  const quickSizes = useUi((s) => s.quickSizes);
  const size = useUi((s) => s.size);
  const setSize = useUi((s) => s.setSize);
  return (
    <div className="field">
      <span className="field-label">Velikost</span>
      <Tip text="Výchozí velikost pro příkazy z kontextové nabídky grafu">
        <div className="segmented" role="radiogroup" aria-label="Výchozí velikost pozice v USD">
          {quickSizes.map((s, i) => (
            <button key={i} role="radio" aria-checked={size === s} className={size === s ? 'on' : ''} onClick={() => setSize(s)}>
              {fmtSize(s)}
            </button>
          ))}
        </div>
      </Tip>
      <Popover.Root>
        <Tip text="Upravit 4 rychlé velikosti">
          <Popover.Trigger asChild>
            <button className="icon-button small" aria-label="Upravit rychlé velikosti">
              <Pencil size={14} />
            </button>
          </Popover.Trigger>
        </Tip>
        <Popover.Portal>
          <Popover.Content className="popover" align="end" sideOffset={8}>
            <div className="popover-title">Rychlé velikosti</div>
            <p className="popover-text">
              Čtyři částky v USD pro tlačítka Long a Short ve zprávách a grafech. Maximum virtuálního příkazu je $
              {max}.
            </p>
            <div className="quick-sizes">
              {quickSizes.map((v, i) => (
                <QuickSizeInput key={`${i}-${v}`} index={i} value={v} max={max} />
              ))}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

function ThemeMenu() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  return (
    <DropdownMenu.Root>
      <Tip text="Vzhled">
        <DropdownMenu.Trigger asChild>
          <button className="icon-button" aria-label="Vzhled">
            <Palette size={16} />
          </button>
        </DropdownMenu.Trigger>
      </Tip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" sideOffset={6}>
          <DropdownMenu.Label className="menu-label">Vzhled</DropdownMenu.Label>
          {THEMES.map((t) => (
            <DropdownMenu.Item key={t.id} className="menu-item" onSelect={() => setTheme(t.id)}>
              <span className="swatch" style={{ background: t.swatch[0] }}>
                <span style={{ background: t.swatch[1] }} />
              </span>
              {t.name}
              {theme === t.id && <Check size={14} className="menu-check" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function OrderTypeBadge() {
  const orderType = useUi((s) => s.orderType);
  const slippage = useUi((s) => s.slippage);
  const setPref = useUi((s) => s.setPref);
  const limit = orderType === 'Limit';
  return (
    <div className="field">
      <span className="field-label">Příkaz</span>
      <Tip text={limit ? `Pro otevření i zavření: limit IOC, max ${String(slippage).replace('.', ',')} % od ceny. Demo plní virtuálně za aktuální veřejnou cenu. Odchylku změníš v Nastavení.` : 'Market pro otevření i zavření. Demo plní virtuálně za aktuální veřejnou cenu s modelovým poplatkem.'}>
        <div className="segmented" role="radiogroup" aria-label="Typ příkazu">
          <button role="radio" aria-checked={limit} className={limit ? 'on' : ''} onClick={() => setPref({ orderType: 'Limit' })}>
            Limit {String(slippage).replace('.', ',')}%
          </button>
          <button role="radio" aria-checked={!limit} className={!limit ? 'on' : ''} onClick={() => setPref({ orderType: 'Market' })}>
            Market
          </button>
        </div>
      </Tip>
    </div>
  );
}

/** Today's closed PnL, win rate and soft discipline status (click opens PnL dashboard). */
function TodayStatsPill() {
  const hasKeys = useData((s) => s.connected); // the virtual account exists while the demo runs
  const closedPnl = useData((s) => s.closedPnl);
  const showTodayPill = useUi((s) => s.showTodayPill);
  const givebackWarn = useUi(s => s.givebackWarn);
  const dailyLossLimit = useUi((s) => s.dailyLossLimit);
  const lossStreakWarn = useUi((s) => s.lossStreakWarn);
  const cooldownMin = useUi((s) => s.cooldownMin);
  const setPref = useUi((s) => s.setPref);

  const day = useUi(s => s.todayClock);
  const stats = React.useMemo(() => computeTodayStats(closedPnl), [closedPnl, day]);
  const disc = evaluateDiscipline(stats, { givebackWarn, dailyLossLimit, lossStreakWarn, cooldownMin });

  if (!hasKeys) return null;
  if (!showTodayPill) {
    return (
      <Tip text="Zobrazit dnešní PnL a hlídač disciplíny">
        <button
          type="button"
          className={`icon-button small today-toggle ${disc.alert ? 'warn' : ''}`}
          onClick={() => setPref({ showTodayPill: true })}
          aria-label="Zobrazit dnešní PnL"
          aria-pressed={false}
        >
          <EyeOff size={13} />
        </button>
      </Tip>
    );
  }
  const tone = disc.alert ? 'warn' : stats.pnl > 0 ? 'up' : stats.pnl < 0 ? 'down' : 'flat';
  const wr = stats.winRate != null ? `${Math.round(stats.winRate)} %` : '–';
  const pnlText = stats.trades ? fmtSignedUsd(stats.pnl, fmtUsd) : '$0.00';

  return (
    <div className={`today-wrap ${tone}`}>
      <Tooltip.Root delayDuration={150}>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            className={`today-pill ${tone}`}
            onClick={() => setPref({ pnlOpen: true })}
            aria-label={`Dnešní PnL ${pnlText}, úspěšnost ${wr}${disc.alert ? `, upozornění: ${disc.reason}` : ''}`}
          >
            {disc.alert && <AlertTriangle size={12} aria-hidden="true" />}
            <span className="today-label">Dnes</span>
            <b className="today-pnl">{pnlText}</b>
            {stats.trades > 0 && <span className="today-wr">{stats.wins}/{stats.trades} ({wr})</span>}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip mood-tooltip" side="bottom" align="start" sideOffset={6}>
            <b>Dnešní uzavřené obchody</b> · kliknutím otevřeš přehled PnL<br />
            Čisté PnL: <b>{pnlText}</b> · Obchodů: <b>{stats.trades}</b> (výhry {stats.wins}, ztráty {stats.losses}, WR {wr})<br />
            {stats.peak > 0 && <>Denní maximum <b>{fmtSignedUsd(stats.peak,fmtUsd)}</b> · pokles <b>{fmtUsd(stats.giveback)}</b>{givebackWarn>0 && ' z '+fmtUsd(givebackWarn)}<br /></>}
            {stats.lossStreak > 0 && <>Aktuální série ztrát: <b>{stats.lossStreak}×</b><br /></>}
            {disc.alert
              ? <span className="down"><b>Hlídač disciplíny:</b> {disc.reason}.</span>
              : <span className="muted">Měkký hlídač ({dailyLossLimit > 0 ? `limit −$${dailyLossLimit}` : 'denní limit vypnutý'}, {lossStreakWarn > 0 ? `série ${lossStreakWarn}×` : 'série vypnutá'}). Upravíš v Nastavení.</span>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Tip text="Skrýt dnešní PnL">
        <button
          type="button"
          className="today-hide"
          onClick={() => setPref({ showTodayPill: false })}
          aria-label="Skrýt dnešní PnL"
        >
          <EyeOff size={12} />
        </button>
      </Tip>
    </div>
  );
}

/** Breadth of the demo equities over the last 15 minutes. */
function MarketMoodPill() {
  const mood = useData((s) => s.mood);
  if (!mood) return null;
  const tone = mood.mood === 'risk-on' ? 'up' : mood.mood === 'risk-off' ? 'down' : 'mixed';
  const arrow = tone === 'up' ? '▲' : tone === 'down' ? '▼' : '◆';
  const med = `${mood.median > 0 ? '+' : mood.median < 0 ? '−' : ''}${Math.abs(mood.median).toFixed(2)} %`;
  const label = tone === 'up' ? 'Trh roste' : tone === 'down' ? 'Trh padá' : 'Trh smíšeně';
  return <Tooltip.Root delayDuration={150}>
    <Tooltip.Trigger asChild>
      <span className={`mood-pill ${tone}`} tabIndex={0} aria-label={`${label}: ${mood.up} z ${mood.total} roste, medián ${med} za ${mood.minutes} min`}>
        <span className="mood-arrow">{arrow}</span> Trh <b>{mood.up}/{mood.total}</b> <span className="mood-med">{med}</span>
      </span>
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content className="tooltip mood-tooltip" side="bottom" align="start" sideOffset={6}>
        <b>{label}</b> · posledních {mood.minutes} min<br />
        Roste {mood.up} a klesá {mood.down} z {mood.total} akcií v demu (trade[XYZ] na Hyperliquid), medián {med}.<br />
        <span className="muted">Když roste skoro všechno, pohyb jednotlivých akcií často táhne celý trh, ne jejich vlastní zpráva.</span>
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>;
}

function WatchlistButton() {
  const count = useData((s) => s.watchlist.symbols.length);
  const open = useUi((s) => s.watchOpen);
  const setOpen = useUi((s) => s.setWatchOpen);
  const hot = useWatchHot();
  const hotList = Object.entries(hot);
  const label = hotList.length
    ? `Watchlist · teď se hýbe: ${hotList.map(([s, h]) => `${s} ${h.dir === 'up' ? '▲' : '▼'}`).join(', ')}`
    : 'Otevřít watchlist přes grafy';
  return <button type="button" className={`watch-button ${open ? 'on' : ''}`} aria-pressed={open} title={label} onClick={() => setOpen(!open)}>
    <Eye size={14} />
    <span>Watchlist</span>
    <span className="watch-count">{count}/{WATCH_LIMIT}</span>
    {hotList.length > 0 && <span className={`watch-dot ${hotList.some(([, h]) => h.dir === 'down') && !hotList.some(([, h]) => h.dir === 'up') ? 'down' : 'up'}`} aria-hidden="true" />}
  </button>;
}

function SpaghettiButton() {
  const open = useUi((s) => s.spaghettiOpen);
  const setOpen = useUi((s) => s.setSpaghettiOpen);
  return (
    <button
      type="button"
      className={`watch-button spaghetti-button ${open ? 'on' : ''}`}
      aria-pressed={open}
      title="Relativní síla akcií (Spaghetti) přes grafy nebo v samostatném okně"
      onClick={() => setOpen(!open)}
    >
      <Activity size={14} />
      <span>Síla</span>
    </button>
  );
}

export function TopBar() {
  const settings = useData((s) => s.settings);
  const wallet = useData((s) => s.wallet);
  const layout = useUi((s) => s.layout);
  const setLayout = useUi((s) => s.setLayout);
  const sound = useUi((s) => s.sound);

  return (
    <header className="topbar">
      <div className="brand">
        DOM´s <b>Terminal</b><span className="env demo-badge" title="Virtuální účet · 10 000 USD · žádné skutečné příkazy">DEMO</span>
      </div>
      <MarketMoodPill />

      <div className="topbar-spacer" />

      <TodayStatsPill />
      <SizeControl />
      <WatchlistButton />
      <SpaghettiButton />

      <label className="field">
        <span className="field-label">Páka</span>
        <select
          className="input"
          aria-label="Virtuální páka"
          value={settings.leverage}
          onChange={(e) => send({ t: 'leverage', value: Number(e.target.value) })}
        >
          {LEVERAGE_OPTIONS.map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </label>

      <OrderTypeBadge />

      <div className="wallet">
        <div>
          <span>Equity</span>
          <b>{fmtUsd(wallet?.equity)}</b>
        </div>
        <div>
          <span>Volné</span>
          <b>{fmtUsd(wallet?.available)}</b>
        </div>
      </div>

      <div className="segmented icons" role="radiogroup" aria-label="Rozložení grafů">
        {LAYOUT_OPTIONS.map(({ id, icon: Icon, label }) => (
          <Tip key={id} text={label}>
            <button role="radio" aria-checked={layout === id} aria-label={label} className={layout === id ? 'on' : ''} onClick={() => setLayout(id)}>
              <Icon size={15} />
            </button>
          </Tip>
        ))}
      </div>

      <HelpButton />
      <ThemeMenu />
      <Tip text="Nastavení">
        <button className="icon-button" aria-label="Nastavení" onClick={() => useUi.getState().setSettingsOpen(true)}>
          <Settings size={16} />
        </button>
      </Tip>
      <Tip text={`${sound ? 'Zvuk zpráv zapnutý' : 'Zvuk zpráv vypnutý'}. Platí i pro zvuk watchlistu.`}>
        <button className="icon-button" aria-label="Zvuk zpráv" aria-pressed={sound} onClick={() => setNewsSound(!sound)}>
          {sound ? <Bell size={16} /> : <BellOff size={16} />}
        </button>
      </Tip>
      <Tip text="Vložit testovací zprávu">
        <button
          className="icon-button"
          aria-label="Vložit testovací zprávu"
          onClick={addScenario}
        >
          <FlaskConical size={16} />
        </button>
      </Tip>
    </header>
  );
}
