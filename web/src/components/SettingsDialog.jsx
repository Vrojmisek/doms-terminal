import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import * as Slider from '@radix-ui/react-slider';
import * as Switch from '@radix-ui/react-switch';
import { AlertTriangle, CheckCircle2, Keyboard, Link2, Palette, SlidersHorizontal, X, XCircle } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { send, resetDemo, setNewsSound } from '../server.js';
import { WatchSoundSelect } from './WatchlistOverlay.jsx';
import { QuickSizeInput, THEMES } from './TopBar.jsx';
import { LEVERAGE_OPTIONS } from '../demo/paper.mjs';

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
  const [reset, setReset] = React.useState(false);
  return <div className="set-section"><h3>Veřejné demo</h3><div className="set-card">
    <Row label="Účet">Oddělený virtuální účet v této kartě</Row>
    <Row label="Výchozí kapitál">10 000 USD · fiktivní peníze</Row>
    <Row label="Příkazy">Pouze lokální simulace v prohlížeči</Row>
    <Row label="Ceny">Hyperliquid · trade[XYZ] · skutečné kotace a svíčky</Row>
    <Row label="Zprávy">Fiktivní redakce každou minutu + skutečné makrotitulky RSS</Row>
    <Row label="Ukládání">Pozice jen v paměti; preference vzhledu v prohlížeči</Row>
    <Row label="Demo účet"><div className="demo-account-actions"><button className="ghost-button" onClick={() => { if (reset) { resetDemo(); setReset(false); } else setReset(true); }}>{reset ? 'Potvrdit reset účtu' : 'Obnovit účet'}</button></div></Row>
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

const DAILY_LOSS_PRESETS = [0, 50, 100, 250, 500];

function DailyLossInput({ value, onChange, label = "Vlastní denní limit ztráty v USD" }) {
  const [draft, setDraft] = React.useState(value > 0 ? String(value) : '');
  React.useEffect(() => setDraft(value > 0 ? String(value) : ''), [value]);
  const commit = () => {
    const clean = draft.trim();
    if (!clean) { onChange(0); return; }
    const v = Math.round(Number(clean));
    if (v >= 0 && v <= 100_000) onChange(v);
    else setDraft(value > 0 ? String(value) : '');
  };
  return (
    <div className="slippage">
      <div className="segmented">
        {DAILY_LOSS_PRESETS.map((p) => (
          <button key={p} type="button" className={value === p ? 'on' : ''} onClick={() => onChange(p)}>
            {p === 0 ? 'Vyp' : `${p}`}
          </button>
        ))}
      </div>
      <span className="quick-size-input">
        $
        <input
          inputMode="numeric"
          placeholder="0"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
          aria-label={label}
        />
      </span>
    </div>
  );
}

function TradingTab() {
  const settings = useData((s) => s.settings);
  const quickSizes = useUi((s) => s.quickSizes);
  const sound = useUi((s) => s.sound);
  const orderType = useUi((s) => s.orderType);
  const showTodayPill = useUi((s) => s.showTodayPill);
  const fee = useUi(s => s.breakEvenFee);
  const effects = useUi(s => s.chartEffects);
  const givebackWarn = useUi(s => s.givebackWarn);
  const dailyLossLimit = useUi((s) => s.dailyLossLimit);
  const lossStreakWarn = useUi((s) => s.lossStreakWarn);
  const cooldownMin = useUi((s) => s.cooldownMin);
  const slippage = useUi((s) => s.slippage);
  const setPref = useUi((s) => s.setPref);
  return (
    <div className="set-section">
      <h3>Rychlé velikosti</h3>
      <p className="set-note">Čtyři částky v USD na tlačítkách Long a Short u každé akcie ve zprávě.</p>
      <div className="quick-sizes wide">
        {quickSizes.map((v, i) => (
          <QuickSizeInput key={`${i}-${v}`} index={i} value={v} max={settings.maxOrderUsd} />
        ))}
      </div>
      <h3>Příkazy</h3>
      <div className="set-card">
        <Row label="Výchozí páka" hint="Pouze virtuální marže · nemění velikost příkazu v USD">
          <select
            className="input"
            aria-label="Virtuální páka" value={settings.leverage}
            onChange={(e) => send({ t: 'leverage', value: Number(e.target.value) })}
          >
            {LEVERAGE_OPTIONS.map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </Row>
        <Row label="Maximum na jeden příkaz" hint="Limit virtuálního účtu">
          <span className="mono">
            ${settings.maxOrderUsd}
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
        <Row label="Poplatek pro posun SL na vstup" hint="BE počítá s touto sazbou za vstup i výstup. Zadej procento za jednu stranu. Nula použije vstup bez poplatků. Odhad nezahrnuje financování ani skluz.">
          <div className="slippage"><input className="input" type="number" step="0.001" min="0" max="1" defaultValue={fee}
            aria-label="Odhad poplatku za jednu stranu v procentech"
            onBlur={event => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value >= 0 && value <= 1) setPref({ breakEvenFee: value });
              else event.target.value = String(fee);
            }} /> %</div>
        </Row>
        <Row label="Jemné efekty grafů" hint="Zvýrazní změnu páru, potvrzené plnění, posouvání SL/TP a změnu PnL. Respektuje omezení pohybu v systému.">
          <Toggle checked={effects} onChange={v => setPref({chartEffects:v})} label="Jemné efekty grafů" />
        </Row>
        <Row label="Zvuk nové zprávy" hint="Vypnutím ztlumíš i zvuk watchlistu. Virtuální cenové alerty se ukazují jako oznámení.">
          <Toggle checked={sound} onChange={setNewsSound} label="Zvuk nové zprávy" />
        </Row>
        <Row label="Zvuk watchlistu" hint="Pro upozornění na neobvyklý pohyb akcií z watchlistu. Výběrem si zvuk přehraješ.">
          <WatchSoundSelect className="wl-sound settings" />
        </Row>
      </div>
      <h3>Disciplína a denní hlídač</h3>
      <p className="set-note">
        Jen varování a doporučená pauza proti overtradingu — nikdy nezavírá pozice ani neblokuje zavírání.
      </p>
      <div className="set-card">
        <Row label="Dnešní PnL a win rate v liště" hint="Kliknutím na údaj v horní liště otevřeš přehled PnL">
          <Toggle checked={showTodayPill} onChange={(v) => setPref({ showTodayPill: v })} label="Zobrazit dnešní PnL v liště" />
        </Row>
        <Row label="Měkký denní limit ztráty" hint="Při překročení zobrazí varovnou lištu (0 = vypnuto)">
          <DailyLossInput value={dailyLossLimit} onChange={(v) => setPref({ dailyLossLimit: v, disciplineDismissedKey: '' })} />
        </Row>
        <Row label="Pokles z denního zisku" hint="Upozorní na pokles čistého realizovaného PnL od dnešního kladného maxima v USD. Od půlnoci počítá znovu. Nula upozornění vypne.">
          <DailyLossInput label="Pokles od denního maxima v USD" value={givebackWarn} onChange={v => setPref({ givebackWarn:v, disciplineDismissedKey:'' })} />
        </Row>
        <Row label="Varování po sérii ztrát" hint="Počítají se po sobě jdoucí ztrátové obchody od půlnoci">
          <select
            className="input"
            value={lossStreakWarn}
            onChange={(e) => setPref({ lossStreakWarn: Number(e.target.value), disciplineDismissedKey: '' })}
            aria-label="Varování po sérii ztrát"
          >
            <option value={0}>Vypnuto</option>
            {[2, 3, 4, 5].map((v) => (
              <option key={v} value={v}>
                {v} ztráty v řadě
              </option>
            ))}
          </select>
        </Row>
        <Row label="Doporučená pauza (cooldown)" hint="Odpočet po posledním ztrátovém obchodě s možností kdykoli přeskočit">
          <select
            className="input"
            value={cooldownMin}
            onChange={(e) => setPref({ cooldownMin: Number(e.target.value), disciplineDismissedKey: '' })}
            aria-label="Doporučená pauza"
          >
            <option value={0}>Jen varování</option>
            {[2, 5, 10, 15].map((v) => (
              <option key={v} value={v}>
                {v} min
              </option>
            ))}
          </select>
        </Row>
      </div>
    <p className="set-note">Demo vyplňuje Market i Limit IOC za právě zobrazenou cenu. Modelový poplatek je 0,055 % na každé straně. Nemodeluje skluz, likviditu ani vypůjčení akcií pro short. Stop příkazy se vyhodnocují jen při otevřené stránce a dostupných cenách.</p></div>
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
        <Row label="Akcie a tlačítka Long/Short">
          <ScaleSlider label="Velikost akcií a tlačítek" value={ui.tradeScale} onChange={(v) => ui.setPref({ tradeScale: v })} />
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
  [['Ctrl', 'K'], 'Vybrat akcii pro aktivní graf'],
  [['/'], 'Vybrat akcii pro aktivní graf'],
  [['A–Z'], 'Začít hledat akcii přímo v aktivním grafu'],
  [['Ctrl', 'klik'], 'Zadat virtuální limit na ceně v grafu'],
  [['Dvojklik'], 'Zrušit TP, SL nebo limit kliknutím na jeho čáru'],
  [['↑', '↓', 'Enter'], 'Pohyb a výběr v seznamu akcií'],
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
