import { TradeJournal } from './TradeJournal.jsx';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowDownRight, ArrowUpRight, BarChart3, Maximize2, X } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { baseOf, fmtPct, fmtPrice } from '../format.js';
import { PnlExport } from './PnlExport.jsx';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

/** "+$12.40" / "−$3.10" */
export function money(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return '–';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}$${s}`;
}
const startOfDay = (t) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const dayLabel = (t) => new Date(t).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });
const weekday = (t) => new Date(t).toLocaleDateString('cs-CZ', { weekday: 'short' });
const dateTime = (t) => new Date(t).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
function duration(ms) {
  if (!(ms > 0)) return '';
  const m = Math.round(ms / 60_000);
  if (m < 1) return '<1 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

const PERIODS = [
  ['today', 'Dnes'],
  ['7', '7 dní'],
  ['30', '30 dní'],
];
const SIDES = [
  ['all', 'Vše'],
  ['long', 'Long'],
  ['short', 'Short'],
];

const ORIGINS = [
  ['all', 'Vše'],
  ['news', 'Ze zprávy'],
  ['watchlist', 'Z watchlistu'],
  ['manual', 'Bez zprávy'],
  ['unknown', 'Neurčeno'],
];
/** Count mixed positions with a news origin in the same group as the first recorded source. */
// Opened from a watchlist pump/dump item ('wl:' ids) counts separately from real headlines.
const originGroup = (o) => {
  if (!o) return 'unknown';
  const fromFeed = o.status === 'mixed' || o.status === 'news';
  if (fromFeed && String(o.news?.newsId || '').startsWith('wl:')) return 'watchlist';
  return fromFeed ? 'news' : o.status;
};

/** Origins are recorded by the local paper account when a position is opened. */
function useOrigins() {
  const closed = useData(s => s.closedPnl);
  return useMemo(() => ({ data: { origins: Object.fromEntries(closed.map(trade => [trade.id, {
    status: trade.originKind === 'watchlist' ? 'news' : trade.originKind ?? 'manual', news: trade.origin,
  }])) } }), [closed]);
}

/** Width of an element, kept current. */
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** 3–5 round values covering [min, max]. */
function niceTicks(min, max, count = 4) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) || raw;
  const out = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(Number(v.toFixed(10)));
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}
const axisMoney = (v) => {
  const a = Math.abs(v);
  const s = a >= 1000 ? `${+(a / 1000).toFixed(1)}k` : a >= 10 ? a.toFixed(0) : +a.toFixed(2);
  return `${v < 0 ? '−' : ''}$${s}`;
};

// ---------------------------------------------------------------- statistics

function useStats(period, side, origin = 'all', origins = null) {
  const all = useData((s) => s.closedPnl);
  return useMemo(() => {
    const now = Date.now();
    const today = startOfDay(now);
    const days = period === 'today' ? 1 : Number(period);
    const from = today - (days - 1) * DAY;
    const trades = all
      .filter((c) => c.time >= from && (side === 'all' || c.direction === side))
      .filter((c) => origin === 'all' || originGroup(origins?.[c.id]) === origin)
      .sort((a, b) => a.time - b.time);

    // Buckets: hours for "today", days otherwise.
    const hourly = period === 'today';
    const size = hourly ? HOUR : DAY;
    const n = hourly ? 24 : days;
    const buckets = Array.from({ length: n }, (_, i) => ({ start: from + i * size, pnl: 0, n: 0, wins: 0, fee: 0 }));
    for (const c of trades) {
      const i = hourly ? new Date(c.time).getHours() : Math.round((startOfDay(c.time) - from) / DAY);
      const b = buckets[i];
      if (!b) continue;
      b.pnl += c.pnl;
      b.n += 1;
      b.fee += c.fee || 0;
      if (c.pnl > 0) b.wins += 1;
    }

    const wins = trades.filter((c) => c.pnl > 0);
    const losses = trades.filter((c) => c.pnl < 0);
    const sum = (l) => l.reduce((a, c) => a + c.pnl, 0);
    const grossWin = sum(wins);
    const grossLoss = sum(losses);
    const byCoin = new Map();
    for (const c of trades) {
      const r = byCoin.get(c.symbol) || { symbol: c.symbol, pnl: 0, n: 0, wins: 0 };
      r.pnl += c.pnl;
      r.n += 1;
      if (c.pnl > 0) r.wins += 1;
      byCoin.set(c.symbol, r);
    }
    const side2 = (d) => {
      const l = trades.filter((c) => c.direction === d);
      return { pnl: sum(l), n: l.length, wins: l.filter((c) => c.pnl > 0).length };
    };
    let best = null;
    let worst = null;
    for (const c of trades) {
      if (!best || c.pnl > best.pnl) best = c;
      if (!worst || c.pnl < worst.pnl) worst = c;
    }
    const activeDays = buckets.filter((b) => b.n);
    return {
      from,
      to: now,
      hourly,
      trades,
      buckets,
      total: sum(trades),
      fees: trades.reduce((a, c) => a + (c.fee || 0), 0),
      n: trades.length,
      wins: wins.length,
      losses: losses.length,
      winRate: trades.length ? (wins.length / trades.length) * 100 : null,
      avgWin: wins.length ? grossWin / wins.length : null,
      avgLoss: losses.length ? grossLoss / losses.length : null,
      profitFactor: grossLoss ? grossWin / -grossLoss : null,
      best,
      worst,
      long: side2('long'),
      short: side2('short'),
      greenDays: hourly ? null : activeDays.filter((b) => b.pnl > 0).length,
      activeDays: activeDays.length,
      coins: [...byCoin.values()].sort((a, b) => b.pnl - a.pnl),
    };
  }, [all, period, side, origin, origins]);
}

/** News-driven vs. other trades over the same period and direction, plus a per-source split. */
function OriginCompare({ trades, origins, trackingSince }) {
  const groups = useMemo(() => {
    const make = () => ({ n: 0, pnl: 0, wins: 0, react: 0, reactN: 0 });
    const g = { news: make(), watchlist: make(), manual: make(), unknown: make() };
    const sources = new Map();
    for (const c of trades) {
      const o = origins[c.id];
      const k = originGroup(o);
      const r = g[k];
      r.n += 1;
      r.pnl += c.pnl;
      if (c.pnl > 0) r.wins += 1;
      if (k === 'news' && o.news) {
        if (Number.isFinite(o.news.reactionMs)) {
          r.react += o.news.reactionMs;
          r.reactN += 1;
        }
        const name = o.news.source || 'Neznámý zdroj';
        const s = sources.get(name) || { name, n: 0, pnl: 0, wins: 0 };
        s.n += 1;
        s.pnl += c.pnl;
        if (c.pnl > 0) s.wins += 1;
        sources.set(name, s);
      }
    }
    return { g, sources: [...sources.values()].sort((a, b) => b.n - a.n) };
  }, [trades, origins]);
  const since = trackingSince ? new Date(trackingSince).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  const rate = (r) => (r.n ? `${Math.round((r.wins / r.n) * 100)} %` : '–');
  const rows = [
    ['news', 'Ze zprávy', groups.g.news],
    ...(groups.g.watchlist.n ? [['watchlist', 'Z watchlistu', groups.g.watchlist]] : []),
    ['manual', 'Bez zprávy', groups.g.manual],
    ['unknown', 'Neurčeno', groups.g.unknown],
  ];
  return (
    <section className="pd-card">
      <h3>
        Ze zpráv vs. bez zprávy
        {since && <span className="pd-h-aside">sledováno od {since}</span>}
      </h3>
      <div className="pd-origin">
        {rows.map(([k, label, r]) => (
          <div key={k} className={`pd-origin-cell ${k}`}>
            <span className="pd-origin-label">{label}</span>
            <b className={tone(r.pnl)}>{r.n ? money(r.pnl) : '–'}</b>
            <span className="pd-origin-sub">
              {r.n} obch. · úspěšnost {rate(r)}
              {k === 'news' && r.reactN ? ` · reakce ⌀ ${(r.react / r.reactN / 1000).toFixed(1)} s` : ''}
            </span>
          </div>
        ))}
      </div>
      {groups.sources.length > 0 && (
        <div className="pd-origin-sources">
          {groups.sources.map((s) => (
            <span key={s.name} className="pd-origin-source">
              {s.name} <b className={tone(s.pnl)}>{money(s.pnl)}</b> <small>{s.n}× · {rate(s)}</small>
            </span>
          ))}
        </div>
      )}
      <p className="pd-origin-note">
        Za „ze zprávy“ se počítá jen obchod otevřený tlačítky přímo u té zprávy; tlačítka u upozornění z watchlistu se počítají zvlášť. Zdroj se určuje při vstupu do virtuální pozice.
      </p>
    </section>
  );
}

function OriginCell({ o }) {
  if (!o || o.status === 'unknown') return <span className="muted" title="Otevřeno před začátkem sledování nebo nejde ověřit">–</span>;
  if (o.status === 'manual') return <span className="pd-origin-none">Bez zprávy</span>;
  const n = o.news || {};
  const title = n.title || '';
  const text = title.length > 70 ? `${title.slice(0, 68)}…` : title;
  const react = Number.isFinite(n.reactionMs) ? `+${(n.reactionMs / 1000).toFixed(1)} s` : null;
  return (
    <span className="pd-origin-news" title={`${n.source || ''}: ${title}${o.status === 'mixed' ? ` (pozice má vstupy z více zdrojů)` : ''}`}>
      <span className="pd-origin-src">{n.source || 'Zpráva'}</span>
      {n.link ? (
        <a href={n.link} target="_blank" rel="noreferrer noopener">
          {text}
        </a>
      ) : (
        <span>{text}</span>
      )}
      {react && <small className="mono">{react}</small>}
      {o.status === 'mixed' && <small>část</small>}
    </span>
  );
}

// ---------------------------------------------------------------- charts

function Tooltip({ x, y, width, children }) {
  const ref = useRef(null);
  const [left, setLeft] = useState(x);
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth || 0;
    setLeft(Math.max(0, Math.min(x + 14, width - w)));
  }, [x, width]);
  return (
    <div ref={ref} className="pd-tip" style={{ left, top: y }}>
      {children}
    </div>
  );
}

/** Cumulative PnL across the period: green above zero, red below, hover shows each trade. */
function EquityChart({ stats }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const H = 220;
  const pad = { l: 56, r: 12, t: 12, b: 24 };
  const points = useMemo(() => {
    let cum = 0;
    return [{ t: stats.from, cum: 0 }, ...stats.trades.map((c) => ({ t: c.time, cum: (cum += c.pnl), c }))];
  }, [stats]);
  if (!width) return <div ref={ref} className="pd-chart" style={{ height: H }} />;

  const vals = points.map((p) => p.cum);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const x = (t) => pad.l + ((t - stats.from) / (stats.to - stats.from || 1)) * (width - pad.l - pad.r);
  const y = (v) => pad.t + ((hi - v) / (hi - lo || 1)) * (H - pad.t - pad.b);
  const last = points[points.length - 1];
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.cum).toFixed(1)}`).join('') + `L${x(stats.to)},${y(last.cum)}`;
  const area = `${path}L${x(stats.to)},${y(0)}L${x(stats.from)},${y(0)}Z`;
  const zero = y(0);

  // Date labels along the bottom.
  const span = stats.to - stats.from;
  const unit = stats.hourly ? HOUR : DAY;
  const maxLabels = Math.max(2, Math.floor((width - pad.l - pad.r) / 64));
  const step = Math.max(1, Math.ceil(span / unit / maxLabels)) * unit;
  const xTicks = [];
  for (let t = stats.from; t <= stats.to; t += step) xTicks.push(t);

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left;
    let best = null;
    for (const p of points) if (p.c && (!best || Math.abs(x(p.t) - mx) < Math.abs(x(best.t) - mx))) best = p;
    setHover(best && Math.abs(x(best.t) - mx) < 60 ? best : null);
  };

  return (
    <div ref={ref} className="pd-chart" style={{ height: H }}>
      <svg width={width} height={H} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Kumulativní PnL">
        <defs>
          <clipPath id="pd-above">
            <rect x="0" y="0" width={width} height={zero} />
          </clipPath>
          <clipPath id="pd-below">
            <rect x="0" y={zero} width={width} height={H - zero} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'pd-zero' : 'pd-grid'} />
            <text x={pad.l - 8} y={y(v)} className="pd-axis" textAnchor="end" dominantBaseline="middle">
              {axisMoney(v)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={H - 6} className="pd-axis" textAnchor="middle">
            {stats.hourly ? `${new Date(t).getHours()}:00` : dayLabel(t)}
          </text>
        ))}
        <path d={area} clipPath="url(#pd-above)" className="pd-area up" />
        <path d={area} clipPath="url(#pd-below)" className="pd-area down" />
        <path d={path} clipPath="url(#pd-above)" className="pd-line up" />
        <path d={path} clipPath="url(#pd-below)" className="pd-line down" />
        {hover && (
          <>
            <line x1={x(hover.t)} x2={x(hover.t)} y1={pad.t} y2={H - pad.b} className="pd-cross" />
            <circle cx={x(hover.t)} cy={y(hover.cum)} r="4.5" className={`pd-dot ${tone(hover.cum)}`} />
          </>
        )}
      </svg>
      {hover && (
        <Tooltip x={x(hover.t)} y={Math.max(0, y(hover.cum) - 70)} width={width}>
          <div className="pd-tip-head">{dateTime(hover.t)}</div>
          <div>
            {baseOf(hover.c.symbol)} {hover.c.direction === 'long' ? 'Long' : 'Short'}
            <b className={tone(hover.c.pnl)}> {money(hover.c.pnl)}</b>
          </div>
          <div className="pd-tip-sub">
            Celkem <b className={tone(hover.cum)}>{money(hover.cum)}</b>
          </div>
        </Tooltip>
      )}
    </div>
  );
}

/** PnL per day (or hour): bars up/down from zero; click selects the day. */
function BucketBars({ stats, selected, onSelect, height = 180, compact = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { l: compact ? 8 : 56, r: compact ? 8 : 12, t: 10, b: compact ? 8 : 24 };
  if (!width) return <div ref={ref} className="pd-chart" style={{ height }} />;
  const b = stats.buckets;
  const ticks = niceTicks(Math.min(0, ...b.map((x) => x.pnl)), Math.max(0, ...b.map((x) => x.pnl)), 3);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const y = (v) => pad.t + ((hi - v) / (hi - lo || 1)) * (height - pad.t - pad.b);
  const slot = (width - pad.l - pad.r) / b.length;
  const bw = Math.max(2, Math.min(28, slot - 2)); // 2px gap between bars
  const labelEvery = Math.max(1, Math.ceil(b.length / Math.max(2, Math.floor((width - pad.l - pad.r) / 56))));

  return (
    <div ref={ref} className="pd-chart" style={{ height }}>
      <svg width={width} height={height} role="img" aria-label={stats.hourly ? 'PnL po hodinách' : 'PnL po dnech'}>
        {!compact &&
          ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'pd-zero' : 'pd-grid'} />
              <text x={pad.l - 8} y={y(v)} className="pd-axis" textAnchor="end" dominantBaseline="middle">
                {axisMoney(v)}
              </text>
            </g>
          ))}
        {compact && <line x1={pad.l} x2={width - pad.r} y1={y(0)} y2={y(0)} className="pd-zero" />}
        {b.map((d, i) => {
          const cx = pad.l + slot * i + slot / 2;
          const top = Math.min(y(d.pnl), y(0));
          const h = Math.max(d.n ? 2 : 0, Math.abs(y(d.pnl) - y(0)));
          const on = selected === d.start;
          const dim = selected != null && !on;
          return (
            <g
              key={d.start}
              className={`pd-bar ${tone(d.pnl)} ${on ? 'on' : ''} ${dim ? 'dim' : ''}`}
              onPointerEnter={() => setHover({ d, cx })}
              onPointerLeave={() => setHover(null)}
              onClick={() => d.n && onSelect?.(on ? null : d.start)}
            >
              <rect x={cx - slot / 2} y={pad.t} width={slot} height={height - pad.t - pad.b} className="pd-hit" />
              <rect x={cx - bw / 2} y={top} width={bw} height={h} rx={Math.min(3, bw / 3)} />
              {!compact && i % labelEvery === 0 && (
                <text x={cx} y={height - 6} className="pd-axis" textAnchor="middle">
                  {stats.hourly ? new Date(d.start).getHours() : dayLabel(d.start)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover && (
        <Tooltip x={hover.cx} y={8} width={width}>
          <div className="pd-tip-head">
            {stats.hourly
              ? `${new Date(hover.d.start).getHours()}:00–${new Date(hover.d.start).getHours() + 1}:00`
              : `${weekday(hover.d.start)} ${dayLabel(hover.d.start)}`}
          </div>
          <div>
            <b className={tone(hover.d.pnl)}>{money(hover.d.pnl)}</b>
          </div>
          <div className="pd-tip-sub">
            {hover.d.n ? `${hover.d.n} obchodů · ${Math.round((hover.d.wins / hover.d.n) * 100)} % v zisku` : 'bez obchodů'}
          </div>
          {hover.d.n > 0 && onSelect && <div className="pd-tip-sub">Klikni pro obchody dne</div>}
        </Tooltip>
      )}
    </div>
  );
}

/** PnL per coin: horizontal bars from a centre line; click filters the trade list. */
function CoinBars({ stats, selected, onSelect }) {
  const [showAll, setShowAll] = useState(false);
  const rows = stats.coins;
  const list = showAll || rows.length <= 12 ? rows : [...rows.slice(0, 6), null, ...rows.slice(-6)];
  const max = Math.max(1e-9, ...rows.map((r) => Math.abs(r.pnl)));
  if (!rows.length) return <div className="pd-empty">Žádné obchody</div>;
  return (
    <div className="pd-coins">
      {list.map((r, i) =>
        r === null ? (
          <button key="more" className="pd-more" onClick={() => setShowAll(true)}>
            … dalších {rows.length - 12} coinů
          </button>
        ) : (
          <button
            key={r.symbol}
            className={`pd-coin ${selected === r.symbol ? 'on' : ''} ${selected && selected !== r.symbol ? 'dim' : ''}`}
            onClick={() => onSelect(selected === r.symbol ? null : r.symbol)}
            title={`${baseOf(r.symbol)}: ${r.n} obchodů, ${Math.round((r.wins / r.n) * 100)} % v zisku`}
          >
            <span className="pd-coin-name">{baseOf(r.symbol)}</span>
            <span className="pd-coin-track">
              <span
                className={`pd-coin-bar ${tone(r.pnl)}`}
                style={{ width: `${(Math.abs(r.pnl) / max) * 50}%`, [r.pnl >= 0 ? 'left' : 'right']: '50%' }}
              />
            </span>
            <span className={`pd-coin-val ${tone(r.pnl)}`}>{money(r.pnl)}</span>
            <span className="pd-coin-n">{r.n}×</span>
          </button>
        ),
      )}
    </div>
  );
}

function TradeList({ trades, maxAbs, origins }) {
  const [sort, setSort] = useState('time');
  const [limit, setLimit] = useState(100);
  const showOnActive = useUi((s) => s.showOnActive);
  const sorted = useMemo(() => {
    const l = [...trades];
    if (sort === 'time') l.sort((a, b) => b.time - a.time);
    else if (sort === 'best') l.sort((a, b) => b.pnl - a.pnl);
    else l.sort((a, b) => a.pnl - b.pnl);
    return l;
  }, [trades, sort]);
  useEffect(() => setLimit(100), [trades]);
  return (
    <>
      <div className="pd-seg small" role="radiogroup" aria-label="Řazení">
        {[
          ['time', 'Nejnovější'],
          ['best', 'Nejlepší'],
          ['worst', 'Nejhorší'],
        ].map(([v, l]) => (
          <button key={v} role="radio" aria-checked={sort === v} className={sort === v ? 'on' : ''} onClick={() => setSort(v)}>
            {l}
          </button>
        ))}
      </div>
      <div className="pd-table-wrap">
        <table className="table pd-table">
          <thead>
            <tr>
              <th>Zavřeno</th>
              <th>Akcie</th>
              <th>Směr</th>
              <th className="num">Vstup → Výstup</th>
              <th className="num">Pohyb</th>
              <th className="num">Velikost</th>
              <th className="num">Poplatky</th>
              <th className="num">PnL</th>
              <th>Zpráva</th>
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, limit).map((c) => {
              const long = c.direction === 'long';
              const move = c.entry ? ((c.exit - c.entry) / c.entry) * 100 * (long ? 1 : -1) : null;
              const held = c.opened && c.time > c.opened ? c.time - c.opened : null;
              return (
                <tr key={`${c.id}-${c.time}`}>
                  <td className="mono muted">
                    {dateTime(c.time)}
                    {held ? <small className="pd-held"> · {duration(held)}</small> : null}
                  </td>
                  <td>
                    <button className="symbol-link" onClick={() => showOnActive(c.symbol)}>
                      {baseOf(c.symbol)}
                    </button>
                    <span className="lev">{c.leverage}×</span>
                  </td>
                  <td>
                    <span className={`side ${long ? 'up' : 'down'}`}>
                      {long ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                      {long ? 'Long' : 'Short'}
                    </span>
                  </td>
                  <td className="num">
                    {fmtPrice(c.entry)} → {fmtPrice(c.exit)}
                  </td>
                  <td className={`num ${tone(move)}`}>{fmtPct(move)}</td>
                  <td className="num muted">{c.value ? `$${Math.round(c.value).toLocaleString('en-US')}` : c.qty}</td>
                  <td className="num muted">{c.fee ? `$${c.fee.toFixed(2)}` : '–'}</td>
                  <td className="num">
                    <span className="pd-pnl-cell">
                      <span className="pd-pnl-bar">
                        <i className={tone(c.pnl)} style={{ width: `${(Math.abs(c.pnl) / maxAbs) * 100}%` }} />
                      </span>
                      <b className={tone(c.pnl)}>{money(c.pnl)}</b>
                    </span>
                  </td>
                  <td className="pd-origin-td">{origins ? <OriginCell o={origins[c.id]} /> : <span className="muted">…</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sorted.length > limit && (
          <button className="ghost-button pd-load" onClick={() => setLimit((l) => l + 200)}>
            Další obchody ({sorted.length - limit})
          </button>
        )}
      </div>
    </>
  );
}

function Kpi({ label, value, valueTone, sub, children }) {
  return (
    <div className="pd-kpi">
      <dt>{label}</dt>
      <dd className={valueTone}>{value}</dd>
      {sub && <div className="pd-kpi-sub">{sub}</div>}
      {children}
    </div>
  );
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div className="pd-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- dashboard window

function Dashboard() {
  const [journal,setJournal] = useState(false);
  const [period, setPeriod] = useState('30');
  const [side, setSide] = useState('all');
  const [day, setDay] = useState(null);
  const [coin, setCoin] = useState(null);
  const [origin, setOrigin] = useState('all');
  const originsState = useOrigins();
  const origins = originsState.data?.origins || null;
  const base = useStats(period, side);
  const stats = useStats(period, side, origins ? origin : 'all', origins);
  useEffect(() => {
    setDay(null);
    setCoin(null);
  }, [period, side, origin]);

  const size = stats.hourly ? HOUR : DAY;
  const listed = stats.trades.filter((c) => (day == null || (c.time >= day && c.time < day + size)) && (!coin || c.symbol === coin));
  const maxAbs = Math.max(1e-9, ...listed.map((c) => Math.abs(c.pnl)));
  const listedPnl = listed.reduce((a, c) => a + c.pnl, 0);

  return (
    <div className="pd">
      <header className="pd-head">
        <Dialog.Title className="pd-title">
          <BarChart3 size={17} /> {journal?'Obchodní deník':'Přehled PnL'}
        </Dialog.Title>
        <button className="journal-switch" onClick={()=>setJournal(v=>!v)}>{journal?'← Přehled PnL':'Obchodní deník'}</button>
        {journal && <span className="journal-note">Každý řádek představuje jeden výstup včetně částečného uzavření.</span>}
        {!journal && <><Segmented options={PERIODS} value={period} onChange={setPeriod} label="Období" />
        <Segmented options={SIDES} value={side} onChange={setSide} label="Směr" />
        {origins && <Segmented options={ORIGINS} value={origin} onChange={setOrigin} label="Původ obchodu" />}
        <span className="pd-note">Uzavřené virtuální obchody · PnL po poplatcích</span></>}
      </header>

      {journal ? <div className="pd-scroll journal-scroll"><TradeJournal /></div> : <div className="pd-scroll">
        <PnlExport />
        <section className="pd-hero">
          <div className="pd-hero-main">
            <span className="pd-hero-label">Čistý zisk / ztráta</span>
            <span className={`pd-hero-value ${tone(stats.total)}`}>{money(stats.total)}</span>
            <span className="pd-hero-sub">
              {stats.n} obchodů · poplatky ${stats.fees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {stats.greenDays != null && stats.activeDays > 0 && ` · ${stats.greenDays} z ${stats.activeDays} dní v zisku`}
            </span>
          </div>
          <dl className="pd-kpis">
            <Kpi label="Úspěšnost" value={stats.winRate == null ? '–' : `${stats.winRate.toFixed(0)} %`} sub={`${stats.wins} výher · ${stats.losses} ztrát`}>
              <span className="pd-meter">
                <i style={{ width: `${stats.winRate || 0}%` }} />
              </span>
            </Kpi>
            <Kpi
              label="Profit factor"
              value={stats.profitFactor == null ? '–' : stats.profitFactor.toFixed(2)}
              valueTone={stats.profitFactor == null ? '' : stats.profitFactor >= 1 ? 'up' : 'down'}
              sub="zisky ÷ ztráty"
            />
            <Kpi label="Průměrný obchod" value={money(stats.n ? stats.total / stats.n : null)} valueTone={tone(stats.total)} sub={
              <>
                <span className="up">{money(stats.avgWin)}</span> / <span className="down">{money(stats.avgLoss)}</span>
              </>
            } />
            <Kpi
              label="Nejlepší obchod"
              value={money(stats.best?.pnl)}
              valueTone={tone(stats.best?.pnl)}
              sub={stats.best ? `${baseOf(stats.best.symbol)} · ${dayLabel(stats.best.time)}` : ''}
            />
            <Kpi
              label="Nejhorší obchod"
              value={money(stats.worst?.pnl)}
              valueTone={tone(stats.worst?.pnl)}
              sub={stats.worst ? `${baseOf(stats.worst.symbol)} · ${dayLabel(stats.worst.time)}` : ''}
            />
            <Kpi label="Long / Short" value={<span className="pd-ls"><span className={tone(stats.long.pnl)}>{money(stats.long.pnl, 0)}</span> / <span className={tone(stats.short.pnl)}>{money(stats.short.pnl, 0)}</span></span>} sub={`${stats.long.n} long · ${stats.short.n} short`} />
          </dl>
        </section>

        {stats.n === 0 ? (
          <div className="pd-empty big">V tomto období žádné uzavřené obchody.</div>
        ) : (
          <>
            {origins && base.n > 0 && <OriginCompare trades={base.trades} origins={origins} trackingSince={originsState.data.trackingSince} />}
            <section className="pd-card">
              <h3>Vývoj zisku</h3>
              <EquityChart stats={stats} />
            </section>

            <div className="pd-grid2">
              <section className="pd-card">
                <h3>
                  {stats.hourly ? 'Po hodinách' : 'Po dnech'}
                  {day != null && (
                    <button className="pd-chip" onClick={() => setDay(null)}>
                      {stats.hourly ? `${new Date(day).getHours()}:00` : dayLabel(day)} <X size={12} />
                    </button>
                  )}
                </h3>
                <BucketBars stats={stats} selected={day} onSelect={setDay} />
              </section>
              <section className="pd-card">
                <h3>
                  Podle akcie
                  {coin && (
                    <button className="pd-chip" onClick={() => setCoin(null)}>
                      {baseOf(coin)} <X size={12} />
                    </button>
                  )}
                </h3>
                <CoinBars stats={stats} selected={coin} onSelect={setCoin} />
              </section>
            </div>

            <section className="pd-card">
              <h3>
                Obchody
                <span className="pd-h-aside">
                  {listed.length} · <b className={tone(listedPnl)}>{money(listedPnl)}</b>
                </span>
                {(day != null || coin) && (
                  <button className="pd-chip" onClick={() => (setDay(null), setCoin(null))}>
                    Zrušit filtr <X size={12} />
                  </button>
                )}
              </h3>
              <TradeList trades={listed} maxAbs={maxAbs} origins={origins} />
            </section>
          </>
        )}
      </div>}
    </div>
  );
}

export function PnlDashboard() {
  const open = useUi((s) => s.pnlOpen);
  const setPref = useUi((s) => s.setPref);
  return (
    <Dialog.Root open={open} onOpenChange={(v) => setPref({ pnlOpen: v })}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog pd-dialog" aria-describedby={undefined}>
          {open && <Dashboard />}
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

/** The PnL tab in the bottom panel: headline numbers, last 30 days, button to the big window. */
export function PnlSummary() {
  const stats = useStats('30', 'all');
  const today = useStats('today', 'all');
  const week = useStats('7', 'all');
  const setPref = useUi((s) => s.setPref);
  const open = () => setPref({ pnlOpen: true });
  return (
    <div className="pd-summary">
      <div className="pd-summary-row">
        {[
          ['Dnes', today.total, today.n],
          ['7 dní', week.total, week.n],
          ['30 dní', stats.total, stats.n],
        ].map(([l, v, n]) => (
          <button key={l} className="pd-sum" onClick={open}>
            <span>{l}</span>
            <b className={tone(v)}>{money(v)}</b>
            <small>{n} obchodů</small>
          </button>
        ))}
        <div className="pd-sum static">
          <span>Úspěšnost</span>
          <b>{stats.winRate == null ? '–' : `${stats.winRate.toFixed(0)} %`}</b>
          <small>
            PF {stats.profitFactor == null ? '–' : stats.profitFactor.toFixed(2)}
          </small>
        </div>
        <button className="pd-open" onClick={open}>
          <Maximize2 size={15} /> Otevřít přehled
        </button>
      </div>
      <BucketBars stats={stats} height={90} compact />
    </div>
  );
}
