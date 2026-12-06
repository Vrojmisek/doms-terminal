import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import * as Slider from '@radix-ui/react-slider';
import * as Switch from '@radix-ui/react-switch';
import { AlertTriangle, CheckCircle2, Keyboard, Link2, Palette, SlidersHorizontal, X, XCircle } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { send, resetDemo, switchMarket } from '../server.js';
import { QuickSizeInput, THEMES } from './TopBar.jsx';

const STATUS_TEXT = {
  ok: 'Připojeno',
  rest: 'Připojeno (REST)',
  connecting: 'Připojuji…',
  down: 'Odpojeno',
  'no-key': 'Chybí klíč',
  'no-keys': 'Chybí klíče',
  'auth-failed': 'Klíč odmítnut',
};

function Row({ label, children, hint }) {
  return (
    <div className="set-row">
      <div className="set-label">
        {label}
        {hint && <small>{hint}</small>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  );
}

function ScaleSlider({ value, onChange, label }) {
  return (
    <div className="scale">
      <Slider.Root
        className="slider"
        min={0.85}
        max={1.5}
        step={0.05}
        value={[value]}
        onValueChange={([v]) => onChange(Math.round(v * 100) / 100)}
        aria-label={label}
      >
        <Slider.Track className="slider-track">
          <Slider.Range className="slider-range" />
        </Slider.Track>
        <Slider.Thumb className="slider-thumb" />
      </Slider.Root>
      <span className="scale-value">{Math.round(value * 100)} %</span>
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <Switch.Root className="switch" checked={checked} onCheckedChange={onChange} aria-label={label}>
      <Switch.Thumb className="switch-thumb" />
    </Switch.Root>
  );
}

function AccountsTab() {
  const demo = useData((s) => s.demo);
  const [reset, setReset] = React.useState(false);
  return <div className="set-section"><h3>Veřejné demo</h3><div className="set-card">
    <Row label="Účet">Oddělený virtuální účet v této kartě</Row>
    <Row label="Výchozí kapitál">10 000 USDT · fiktivní peníze</Row>
    <Row label="Příkazy">Pouze lokální simulace v prohlížeči</Row>
    <Row label="Ceny">{demo.market === 'sample' ? 'Simulované' : demo.market === 'loading' ? 'Načítám veřejná data' : demo.market === 'stale' ? 'Zastaralé · obchodování pozastaveno' : 'Veřejná data Bybit'}</Row>
    <Row label="Zprávy">RSS Federal Reserve Board a označené fiktivní scénáře</Row>
    <Row label="Ukládání">Pozice jen v paměti; preference vzhledu v prohlížeči</Row>
    <Row label="Demo účet"><div className="demo-account-actions"><button className="ghost-button" onClick={() => { if (reset) { resetDemo(); setReset(false); } else setReset(true); }}>{reset ? 'Potvrdit reset účtu' : 'Obnovit účet'}</button></div></Row>
    <Row label="Zdroj cen"><button className="ghost-button" onClick={() => { if (window.confirm('Změna cenového zdroje obnoví stránku a smaže virtuální účet. Pokračovat?')) switchMarket(demo.market === 'sample' ? 'public' : 'sample'); }}>{demo.market === 'sample' ? 'Zkusit veřejné ceny' : 'Použít ukázková data'}</button></Row>
  </div><p className="demo-account-note">Grafy: <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™</a>, Copyright (с) 2024 TradingView, Inc. <a href={import.meta.env.BASE_URL + "licenses/THIRD_PARTY_NOTICES.txt"} target="_blank" rel="noreferrer">Licence knihoven</a>.</p><p className="set-note">Každý návštěvník začíná s vlastním účtem. Obnovení stránky smaže virtuální obchody a historii. Není zde připojený obchodní účet ani možnost vložit klíče.</p></div>;
}

const SLIPPAGE_PRESETS = [0.2, 0.5, 1, 2];

function SlippageInput({ value, onChange }) {
  const [draft, setDraft] = React.useState(String(value));
  React.useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const v = Math.round(Number(draft.replace(',', '.')) * 100) / 100;
    if (v >= 0.05 && v <= 10) onChange(v);
    else setDraft(String(value));
  };
  return (
    <div className="slippage">
      <div className="segmented">
        {SLIPPAGE_PRESETS.map((p) => (
          <button key={p} className={value === p ? 'on' : ''} onClick={() => onChange(p)}>
            {String(p).replace('.', ',')} %
          </button>
        ))}
      </div>
      <span className="quick-size-input">
        <input
          inputMode="decimal"
          value={draft.replace('.', ',')}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9.,]/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          aria-label="Vlastní odchylka limitu v procentech"
        />
        %
      </span>
    </div>
  );
}

function TradingTab() {
  const settings = useData((s) => s.settings);
  const quickSizes = useUi((s) => s.quickSizes);
  const btcSizes = useUi((s) => s.btcSizes);
  const sound = useUi((s) => s.sound);
  const setSound = useUi((s) => s.setSound);
  const orderType = useUi((s) => s.orderType);
  const slippage = useUi((s) => s.slippage);
  const setPref = useUi((s) => s.setPref);
  return (
    <div className="set-section">
      <h3>Rychlé velikosti</h3>
      <p className="set-note">Čtyři částky v USD na tlačítkách Long a Short u každého coinu ve zprávě.</p>
      <div className="quick-sizes wide">
        {quickSizes.map((v, i) => (
          <QuickSizeInput key={`${i}-${v}`} index={i} value={v} max={settings.maxOrderUsd} />
        ))}
      </div>
      <p className="set-note">
        <b>BTC/USDT</b> má vlastní čtyři částky (vyšší likvidita). Platí i pro tlačítka u grafu BTC: velikost vybraná nahoře
        se použije na stejné pozici v této řadě.
      </p>
      <div className="quick-sizes wide">
        {btcSizes.map((v, i) => (
          <QuickSizeInput key={`btc-${i}-${v}`} index={i} value={v} max={settings.maxOrderUsdBtc || 20000} btc />
        ))}
      </div>
      <h3>Příkazy</h3>
      <div className="set-card">
        <Row label="Výchozí páka" hint="Nastaví se na coinu před prvním obchodem">
          <select
            className="input"
            value={settings.leverage}
            onChange={(e) => send({ t: 'leverage', value: Number(e.target.value) })}
          >
            {[1, 2, 3, 5, 10, 15, 20, 25, 50].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </Row>
        <Row label="Maximum na jeden příkaz" hint="Limit virtuálního účtu">
          <span className="mono">
            ${settings.maxOrderUsd} · BTC ${settings.maxOrderUsdBtc ?? '–'}
          </span>
        </Row>
        <Row
          label="Typ příkazu"
          hint={
            orderType === 'Limit'
              ? 'Limit IOC: vyplní se hned, ale nikdy za horší cenu než poslední cena ± odchylka. Co se nevyplní, zruší se.'
              : 'Market: vyplní se vždy celý, za jakoukoli cenu v knize.'
          }
        >
          <div className="segmented" role="radiogroup" aria-label="Typ příkazu">
            {[
              ['Limit', 'Limit'],
              ['Market', 'Market'],
            ].map(([id, name]) => (
              <button key={id} role="radio" aria-checked={orderType === id} className={orderType === id ? 'on' : ''} onClick={() => setPref({ orderType: id })}>
                {name}
              </button>
            ))}
          </div>
        </Row>
        {orderType === 'Limit' && (
          <Row label="Odchylka limitu" hint="Long = poslední cena + %, Short = poslední cena − %">
            <SlippageInput value={slippage} onChange={(v) => setPref({ slippage: v })} />
          </Row>
        )}
        <Row label="Zvuk nové zprávy">
          <Toggle checked={sound} onChange={setSound} label="Zvuk nové zprávy" />
        </Row>
      </div>
    <p className="set-note">Demo vyplňuje Market i Limit IOC za právě zobrazenou cenu. Modelový poplatek je 0,055 % na každé straně. Nemodeluje skluz, funding ani přesnou likvidaci burzy. Stop příkazy se vyhodnocují jen při otevřené stránce a dostupných cenách.</p></div>
  );
}

function AppearanceTab() {
  const ui = useUi();
  const resetLayout = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('react-resizable-panels:nt-'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* storage unavailable */
    }
    location.reload();
  };
  return (
    <div className="set-section">
      <h3>Motiv</h3>
      <div className="theme-cards">
        {THEMES.map((t) => (
          <button
            key={t.id}
            className={`theme-card ${ui.theme === t.id ? 'on' : ''}`}
            onClick={() => ui.setTheme(t.id)}
            aria-pressed={ui.theme === t.id}
          >
            <span className="theme-preview" style={{ background: t.swatch[0] }}>
              <span style={{ background: t.swatch[1] }} />
              <span />
              <span />
            </span>
            {t.name}
          </button>
        ))}
      </div>

      <h3>Velikost</h3>
      <div className="set-card">
        <Row label="Text zpráv">
          <ScaleSlider label="Velikost textu zpráv" value={ui.newsScale} onChange={(v) => ui.setPref({ newsScale: v })} />
        </Row>
        <Row label="Coiny a tlačítka Long/Short">
          <ScaleSlider label="Velikost coinů a tlačítek" value={ui.tradeScale} onChange={(v) => ui.setPref({ tradeScale: v })} />
        </Row>
      </div>

      <h3>Zprávy</h3>
      <div className="set-card">
        <Row label="Ikony autorů">
          <Toggle checked={ui.showAvatars} onChange={(v) => ui.setPref({ showAvatars: v })} label="Ikony autorů" />
        </Row>
        <Row label="Celý text zprávy" hint="Vypnuto = jen titulek, víc zpráv na obrazovce">
          <Toggle checked={ui.showNewsBody} onChange={(v) => ui.setPref({ showNewsBody: v })} label="Celý text zprávy" />
        </Row>
      </div>

      <h3>Rozložení</h3>
      <div className="set-card">
        <Row label="Šířky a výšky panelů" hint="Vrátí zprávy, grafy a spodní panel na výchozí velikost">
          <button className="ghost-button" onClick={resetLayout}>
            Obnovit výchozí
          </button>
        </Row>
      </div>
    </div>
  );
}

const SHORTCUTS = [
  [['Ctrl', 'K'], 'Vybrat coin pro aktivní graf'],
  [['/'], 'Vybrat coin pro aktivní graf'],
  [['↑', '↓', 'Enter'], 'Pohyb a výběr v seznamu coinů'],
  [['Ctrl', ','], 'Otevřít nastavení'],
  [['Esc'], 'Zavřít okno'],
];

function ShortcutsTab() {
  return (
    <div className="set-section">
      <h3>Klávesové zkratky</h3>
      <div className="set-card">
        {SHORTCUTS.map(([keys, text]) => (
          <Row key={text + keys.join()} label={text}>
            <span className="keys">
              {keys.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </span>
          </Row>
        ))}
      </div>
    </div>
  );
}

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen);
  const setOpen = useUi((s) => s.setSettingsOpen);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" aria-describedby={undefined}>
          <Tabs.Root className="settings" defaultValue="accounts" orientation="vertical">
            <aside className="settings-nav">
              <Dialog.Title className="settings-title">Nastavení</Dialog.Title>
              <Tabs.List aria-label="Sekce nastavení">
                <Tabs.Trigger value="accounts" className="settings-tab">
                  <Link2 size={15} /> Účty a připojení
                </Tabs.Trigger>
                <Tabs.Trigger value="trading" className="settings-tab">
                  <SlidersHorizontal size={15} /> Obchodování
                </Tabs.Trigger>
                <Tabs.Trigger value="appearance" className="settings-tab">
                  <Palette size={15} /> Vzhled
                </Tabs.Trigger>
                <Tabs.Trigger value="shortcuts" className="settings-tab">
                  <Keyboard size={15} /> Zkratky
                </Tabs.Trigger>
              </Tabs.List>
            </aside>
            <div className="settings-body">
              <Tabs.Content value="accounts">
                <AccountsTab />
              </Tabs.Content>
              <Tabs.Content value="trading">
                <TradingTab />
              </Tabs.Content>
              <Tabs.Content value="appearance">
                <AppearanceTab />
              </Tabs.Content>
              <Tabs.Content value="shortcuts">
                <ShortcutsTab />
              </Tabs.Content>
            </div>
          </Tabs.Root>
          <Dialog.Close asChild>
            <button className="icon-button dialog-close" aria-label="Zavřít">
              <X size={16} />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
