import React, { useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import * as Popover from '@radix-ui/react-popover';
import {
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
import { WatchButton } from './WatchlistOverlay.jsx';
import { send, addScenario } from '../server.js';
import { useData, useUi } from '../store.js';
import { fmtSize, fmtUsd } from '../format.js';
import { LEVERAGE_OPTIONS } from '../demo/paper.mjs';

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
      <Tip text="Výchozí velikost pro tlačítka u grafu">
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
              Čtyři částky v USD, které se ukážou jako tlačítka Long a Short u každé akcie ve zprávě. Maximum je $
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
      <Tip text={limit ? `Limit IOC, max ${String(slippage).replace('.', ',')} % od ceny. Odchylku změníš v Nastavení.` : 'Market, za jakoukoli cenu'}>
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

export function TopBar() {
  const settings = useData((s) => s.settings);
  const wallet = useData((s) => s.wallet);
  const layout = useUi((s) => s.layout);
  const setLayout = useUi((s) => s.setLayout);
  const sound = useUi((s) => s.sound);
  const setSound = useUi((s) => s.setSound);

  return (
    <header className="topbar">
      <div className="brand">
        DOM´s <b>Terminal</b><span className="env demo-badge" title="Virtuální účet · 10 000 USD · žádné skutečné příkazy">DEMO</span>
      </div>

      <WatchButton />
      <div className="topbar-spacer" />

      <SizeControl />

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
      <Tip text={sound ? 'Zvuk zpráv zapnutý' : 'Zvuk zpráv vypnutý'}>
        <button className="icon-button" aria-label="Zvuk zpráv" onClick={() => setSound(!sound)}>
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
