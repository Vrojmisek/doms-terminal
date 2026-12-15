import { tr, onLanguage, decimalPoint } from '../i18n.js';
import { LanguageSwitch } from './LanguageSwitch.jsx';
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

export let THEMES;
onLanguage(() => {
  THEMES = [
    { id: 'graphite', name: tr("Grafit"), swatch: ['#16181c', '#e8a33d'] },
    { id: 'charcoal', name: tr("Uhel"), swatch: ['#0f1012', '#ef8a4a'] },
    { id: 'slate', name: tr("Břidlice"), swatch: ['#1c1e22', '#d9bd78'] },
  ];
});

let LAYOUT_OPTIONS;
onLanguage(() => {
  LAYOUT_OPTIONS = [
    { id: '1', icon: Square, label: tr("Jeden graf") },
    { id: '2h', icon: Columns2, label: tr("Dva grafy vedle sebe") },
    { id: '2v', icon: Rows2, label: tr("Dva grafy pod sebou") },
    { id: '4', icon: LayoutGrid, label: tr("Čtyři grafy") },
  ];
});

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
          aria-label={tr("Rychlá velikost {0} v USD", index + 1)}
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
      <span className="field-label">{tr("Velikost")}</span>
      <Tip text={tr("Výchozí velikost pro příkazy z kontextové nabídky grafu")}>
        <div className="segmented" role="radiogroup" aria-label={tr("Výchozí velikost pozice v USD")}>
          {quickSizes.map((s, i) => (
            <button key={i} role="radio" aria-checked={size === s} className={size === s ? 'on' : ''} onClick={() => setSize(s)}>
              {fmtSize(s)}
            </button>
          ))}
        </div>
      </Tip>
      <Popover.Root>
        <Tip text={tr("Upravit 4 rychlé velikosti")}>
          <Popover.Trigger asChild>
            <button className="icon-button small" aria-label={tr("Upravit rychlé velikosti")}>
              <Pencil size={14} />
            </button>
          </Popover.Trigger>
        </Tip>
        <Popover.Portal>
          <Popover.Content className="popover" align="end" sideOffset={8}>
            <div className="popover-title">{tr("Rychlé velikosti")}</div>
            <p className="popover-text">
              {tr("Čtyři částky v USD pro tlačítka Long a Short ve zprávách a grafech. Maximum virtuálního příkazu je $")}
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
      <Tip text={tr("Vzhled")}>
        <DropdownMenu.Trigger asChild>
          <button className="icon-button" aria-label={tr("Vzhled")}>
            <Palette size={16} />
          </button>
        </DropdownMenu.Trigger>
      </Tip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" sideOffset={6}>
          <DropdownMenu.Label className="menu-label">{tr("Vzhled")}</DropdownMenu.Label>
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
      <span className="field-label">{tr("Příkaz")}</span>
      <Tip text={limit
        ? tr("Pro otevření i zavření: limit IOC, max {0} % od ceny. Demo plní virtuálně za aktuální veřejnou cenu. Odchylku změníš v Nastavení.", String(slippage).replace('.', decimalPoint))
        : tr("Market pro otevření i zavření. Demo plní virtuálně za aktuální veřejnou cenu s modelovým poplatkem.")}>
        <div className="segmented" role="radiogroup" aria-label={tr("Typ příkazu")}>
          <button role="radio" aria-checked={limit} className={limit ? 'on' : ''} onClick={() => setPref({ orderType: 'Limit' })}>
            Limit {String(slippage).replace('.', decimalPoint)}%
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
      <Tip text={tr("Zobrazit dnešní PnL a hlídač disciplíny")}>
        <button
          type="button"
          className={`icon-button small today-toggle ${disc.alert ? 'warn' : ''}`}
          onClick={() => setPref({ showTodayPill: true })}
          aria-label={tr("Zobrazit dnešní PnL")}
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
            aria-label={tr("Dnešní PnL {0}, úspěšnost {1}{2}", pnlText, wr, disc.alert ? tr(", upozornění: {0}", disc.reason) : '')}
          >
            {disc.alert && <AlertTriangle size={12} aria-hidden="true" />}
            <span className="today-label">{tr("Dnes")}</span>
            <b className="today-pnl">{pnlText}</b>
            {stats.trades > 0 && <span className="today-wr">{stats.wins}/{stats.trades} ({wr})</span>}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip mood-tooltip" side="bottom" align="start" sideOffset={6}>
            <b>{tr("Dnešní uzavřené obchody")}</b>{tr(" · kliknutím otevřeš přehled PnL")}<br />
            {tr("Čisté PnL:")} <b>{pnlText}</b>{tr(" · Obchodů:")} <b>{stats.trades}</b> {tr("(výhry")} {stats.wins}{tr(", ztráty")} {stats.losses}, WR {wr})<br />
            {stats.peak > 0 && <>{tr("Denní maximum")} <b>{fmtSignedUsd(stats.peak, fmtUsd)}</b>{tr(" · pokles")} <b>{fmtUsd(stats.giveback)}</b>{givebackWarn > 0 && ` / ${fmtUsd(givebackWarn)}`}<br /></>}
            {stats.lossStreak > 0 && <>{tr("Aktuální série ztrát:")} <b>{stats.lossStreak}×</b><br /></>}
            {disc.alert
              ? <span className="down"><b>{tr("Hlídač disciplíny:")}</b> {disc.reason}.</span>
              : <span className="muted">{tr("Měkký hlídač (")}{dailyLossLimit > 0 ? tr("limit −${0}", dailyLossLimit) : tr("denní limit vypnutý")}, {lossStreakWarn > 0 ? tr("série {0}×", lossStreakWarn) : tr("série vypnutá")}{tr("). Upravíš v Nastavení.")}</span>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Tip text={tr("Skrýt dnešní PnL")}>
        <button
          type="button"
          className="today-hide"
          onClick={() => setPref({ showTodayPill: false })}
          aria-label={tr("Skrýt dnešní PnL")}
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
  const label = tone === 'up' ? tr("Trh roste") : tone === 'down' ? tr("Trh padá") : tr("Trh smíšeně");
  return <Tooltip.Root delayDuration={150}>
    <Tooltip.Trigger asChild>
      <span className={`mood-pill ${tone}`} tabIndex={0} aria-label={tr("{0}: {1} z {2} roste, medián {3} za {4} min", label, mood.up, mood.total, med, mood.minutes)}>
        <span className="mood-arrow">{arrow}</span> {tr("Trh")} <b>{mood.up}/{mood.total}</b> <span className="mood-med">{med}</span>
      </span>
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content className="tooltip mood-tooltip" side="bottom" align="start" sideOffset={6}>
        <b>{label}</b>{tr(" · posledních")} {mood.minutes} min<br />
        {tr("Roste")} {mood.up} {tr("a klesá")} {mood.down} {tr("z")} {mood.total} {tr("akcií v demu (trade[XYZ] na Hyperliquid), medián")} {med}.<br />
        <span className="muted">{tr("Když roste skoro všechno, pohyb jednotlivých akcií často táhne celý trh, ne jejich vlastní zpráva.")}</span>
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
    ? tr("Watchlist · teď se hýbe: {0}", hotList.map(([s, h]) => `${s} ${h.dir === 'up' ? '▲' : '▼'}`).join(', '))
    : tr("Otevřít watchlist přes grafy");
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
      title={tr("Relativní síla akcií (Spaghetti) přes grafy nebo v samostatném okně")}
      onClick={() => setOpen(!open)}
    >
      <Activity size={14} />
      <span>{tr("Síla")}</span>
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
      <div className="topbar-items">
        <div className="brand">
          DOM´s <b>Terminal</b><span className="env demo-badge" title={tr("Virtuální účet · 10 000 USD · žádné skutečné příkazy")}>DEMO</span>
        </div>
        <MarketMoodPill />

        <div className="topbar-spacer" />

        <TodayStatsPill />
        <SizeControl />
        <WatchlistButton />
        <SpaghettiButton />

        <label className="field">
          <span className="field-label">{tr("Páka")}</span>
          <select
            className="input"
            aria-label={tr("Virtuální páka")}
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
            <span>{tr("Volné")}</span>
            <b>{fmtUsd(wallet?.available)}</b>
          </div>
        </div>

        <div className="segmented icons" role="radiogroup" aria-label={tr("Rozložení grafů")}>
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
        <Tip text={tr("Nastavení")}>
          <button className="icon-button" aria-label={tr("Nastavení")} onClick={() => useUi.getState().setSettingsOpen(true)}>
            <Settings size={16} />
          </button>
        </Tip>
        <Tip text={tr("{0}. Platí i pro zvuk watchlistu.", sound ? tr("Zvuk zpráv zapnutý") : tr("Zvuk zpráv vypnutý"))}>
          <button className="icon-button" aria-label={tr("Zvuk zpráv")} aria-pressed={sound} onClick={() => setNewsSound(!sound)}>
            {sound ? <Bell size={16} /> : <BellOff size={16} />}
          </button>
        </Tip>
        <Tip text={tr("Vložit testovací zprávu")}>
          <button
            className="icon-button"
            aria-label={tr("Vložit testovací zprávu")}
            onClick={addScenario}
          >
            <FlaskConical size={16} />
          </button>
        </Tip>
      </div>
      <LanguageSwitch compact />
    </header>
  );
}
