import { useChartTime } from '../useChartTime.js';
import { tr, onLanguage, uiLocale } from '../i18n.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createChart } from 'lightweight-charts';
import { Check, NotebookPen, Search } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { computeTodayStats } from '../discipline.js';
import { fmtPrice, baseOf } from '../format.js';
import { loadHistory } from '../server.js';

const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = n => Number.isFinite(n) ? (n > 0 ? '+' : '') + amount.format(n) : '–';
const tone = n => n > 0 ? 'up' : n < 0 ? 'down' : '';
let plans;
onLanguage(() => { plans = { unknown: tr("Nehodnoceno"), yes: tr("Dodržen"), no: tr("Odchylka") }; });

function elapsed(ms) {
  if (ms < 1000) return ms + ' ms';
  if (ms < 60000) return +(ms / 1000).toFixed(2) + ' s';
  const min = Math.floor(ms / 60000);
  return min >= 60 ? Math.floor(min / 60) + ' h ' + min % 60 + ' min' : min + ' min ' + Math.floor(ms / 1000) % 60 + ' s';
}

// Only a fixed public history window is requested. Filter to the trade locally.
async function tradeWindow(row, signal) {
  const from = row.opened - 15 * 60000;
  const to = row.closed + 16 * 60000;
  const interval = [1, 5, 15, 60, 240].find(i => Date.now() - from < i * 230 * 60000) ?? 240;
  const step = interval * 60000;
  const bars = await loadHistory(row.symbol, String(interval), signal, { recent: 'watch' });
  const candles = bars.filter(b => b.time * 1000 + step > from && b.time * 1000 < to)
    .map(b => [b.time * 1000, b.open, b.high, b.low, b.close]);
  const covered = t => candles.some(([at]) => at <= t && t < at + step);
  return { interval, candles, complete: covered(row.opened) && covered(row.closed), final: Date.now() >= to };
}

function TradeChart({ row }) {
  const chartTime = useChartTime();
  const ref = useRef(null);
  const [data, setData] = useState(undefined);
  const theme = useUi(s => s.theme);
  useEffect(() => {
    const abort = new AbortController();
    const update = () => tradeWindow(row, abort.signal)
      .then(chart => { if (!abort.signal.aborted) setData(chart); })
      .catch(() => { if (!abort.signal.aborted) setData(null); });
    setData(undefined);
    update();
    const delay = (row.closed || row.time) + 16 * 60000 + 3000 - Date.now();
    const timer = delay > 0 ? setTimeout(update, delay) : null;
    return () => { clearTimeout(timer); abort.abort(); };
  }, [row.id, row.opened, row.closed, row.time]);
  useEffect(() => {
    if (!data?.candles?.length || !ref.current) return;
    const css = getComputedStyle(ref.current);
    const color = name => css.getPropertyValue('--' + name).trim();
    const bars = [...new Map(data.candles.map(([t, open, high, low, close]) => [t, { time: t / 1000, open, high, low, close }])).values()];
    const chart = createChart(ref.current, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: color('muted'), fontSize: 11 },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.23, bottom: 0.21 } },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, tickMarkFormatter: chartTime.tick },
      localization: { locale: uiLocale, timeFormatter: chartTime.crosshair, priceFormatter: fmtPrice },
      handleScroll: false, handleScale: false,
    });
    const up = color('long'), down = color('short');
    const series = chart.addCandlestickSeries({
      upColor: up, downColor: down, wickUpColor: up, wickDownColor: down,
      borderVisible: false, priceLineVisible: false, lastValueVisible: false,
    });
    series.setData(bars);
    const markers = [];
    const buy = row.direction === 'long';
    function mark(at, isBuy, text, c) {
      if (!at) return;
      const i = data.interval * 60;
      const time = Math.floor(at / (1000 * i)) * i;
      if (bars.some(b => b.time === time)) markers.push({ time, text, color: c, position: isBuy ? 'belowBar' : 'aboveBar', shape: isBuy ? 'arrowUp' : 'arrowDown', size: 1 });
    }
    mark(row.opened, buy, tr("Vstup"), color('accent'));
    mark(row.closed, !buy, tr("Výstup"), color('text'));
    series.setMarkers(markers);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, theme, row.opened, row.closed, row.direction, uiLocale, chartTime]);
  if (!data?.candles?.length) return <div className="journal-no-chart">{data === undefined ? tr("Načítám svíčky…") : tr("Cenová historie není dostupná.")}</div>;
  return <figure className="journal-figure">
    <div ref={ref} className="journal-chart" role="img" aria-label={tr("Vývoj ceny") + ' ' + row.symbol} />
    <figcaption>{data.interval} min · {row.opened ? tr("Průběh pozice a okolní svíčky") : tr("Okolí uzavření · čas vstupu není ověřený")}
      {!data.final && tr(" · poslední svíčky se ještě doplňují")}{!data.complete && tr(" · neúplná data")}</figcaption>
  </figure>;
}

function Review({ row, onSaved, drafts }) {
  const initial = drafts.current.get(row.id) || row;
  const [note, setNote] = useState(initial.note);
  const [plan, setPlan] = useState(initial.plan);
  const [state, setState] = useState('');
  const dirty = note !== row.note || plan !== row.plan;
  function change(text, rating) {
    setNote(text); setPlan(rating); setState('');
    drafts.current.set(row.id, { note: text, plan: rating });
  }
  function submit(e) {
    e.preventDefault();
    if (!dirty) return;
    drafts.current.delete(row.id);
    onSaved(row.id, { note, plan });
    setState('saved');
  }
  return <form className="journal-form" onSubmit={submit}>
    <fieldset>
      <div className="journal-rating" role="group" aria-label={tr("Dodržení plánu")}>
        <b>{tr("Obchodní plán")}</b>
        {Object.entries(plans).map(([key, label]) => <button type="button" key={key} data-plan={key} aria-pressed={key === plan}
          onClick={() => change(note, key)}>{label}</button>)}
      </div>
      <textarea aria-label={tr("Soukromá poznámka")} spellCheck={false} autoComplete="off" maxLength={2000} rows={2} placeholder={tr("Co se povedlo? Co příště udělám jinak?")}
        value={note} onChange={e => change(e.target.value, plan)} onKeyDown={e => { if (e.ctrlKey && e.key === 'Enter') submit(e); }} />
      <div className="journal-save">
        <span role="status">{state === 'saved' ? <span className="journal-saved">{tr("Uloženo v této kartě")}</span> :
          dirty ? tr("Neuložené změny · Ctrl + Enter") : tr("Poznámka zmizí při obnovení stránky")}</span>
        <button type="submit" className="pd-open" disabled={!dirty}>{tr("Uložit")}</button>
      </div>
    </fieldset>
  </form>;
}

const levels = (full, partial) => [full && fmtPrice(full), ...partial.map(l => fmtPrice(l.price) + ' × ' + l.qty)].filter(Boolean).join(', ') || '–';
function Detail({ row, drafts, onSaved }) {
  const chartTime = useChartTime();
  const stamp = t => t ? chartTime.stamp(t) : tr("Neověřeno");
  const { news } = row;
  return <article className="journal-detail" data-detail={row.id}>
    <div className="journal-heading">
      <b>{row.symbol} <span className={row.direction === 'long' ? 'up' : 'down'}>{row.direction === 'long' ? 'Long' : 'Short'}</span></b>
      <strong className={tone(row.pnl)}>{money(row.pnl)} USD</strong>
    </div>
    <div className="journal-values">
      <div>{tr("Průměrný vstup")}<b>{fmtPrice(row.entry)}</b><small>{stamp(row.opened)}</small></div>
      <div>{tr("Průměrný výstup")}<b>{fmtPrice(row.exit)}</b><small>{row.closed ? stamp(row.closed) : tr("Záznam") + ' ' + stamp(row.time)}</small></div>
      <div>{tr("Doba od vstupu")}<b>{row.opened && row.closed ? elapsed(row.closed - row.opened) : '–'}</b><small>{tr("Uzavřeno")} {row.qty} {baseOf(row.symbol)}</small></div>
      <div>{tr("Poplatky v USD")}<b>{Number.isFinite(row.fee) ? +row.fee.toFixed(6) : '–'}</b><small>{tr("V čistém PnL")}</small></div>
    </div>
    <TradeChart row={row} />
    <div className="journal-origin">{news ? <><b>{row.origin === 'mixed' ? tr("Smíšený vstup ·") + ' ' : ''}{news.source || tr("Zpráva")}</b>
      {news.at && ' · ' + chartTime.clock(news.at)}{news.reactionMs != null && tr(" · od přijetí do kliknutí ") + elapsed(news.reactionMs)}
      <p>{news.title}</p></> : row.origin === 'manual' ? tr("Vstup mimo tlačítka zpráv") : tr("Původ vstupu není ověřený")}</div>
    {row.changes.length ? <details className="journal-events">
      <summary>{tr("Průběh SL a TP ·")} {row.changes.length} {tr("pozorování")}</summary>
      {row.changes.map((c, i) => <div key={i}><time title={stamp(c.at)}>{chartTime.clock(c.at)}</time>
        <span className="down">SL {levels(c.sl, c.partialSl)}</span><span className="up">TP {levels(c.tp, c.partialTp)}</span></div>)}
    </details> : <div className="journal-events">{tr("Pro tento výstup nemám záznamy o SL a TP.")}</div>}
    <Review row={row} onSaved={onSaved} drafts={drafts} />
  </article>;
}

export function TradeJournal() {
  const chartTime = useChartTime();
  const closed = useData(s => s.closedPnl);
  const day = useUi(s => s.todayClock);
  const stats = useMemo(() => computeTodayStats(closed), [closed, day]);
  const drafts = useRef(new Map());
  const reviews = useData(s => s.reviews);
  const rows = useMemo(() => closed.map(t => ({
    ...t, news: t.origin, origin: t.originKind, plan: reviews[t.id]?.plan ?? 'unknown',
    note: reviews[t.id]?.note ?? '', hasNote: !!reviews[t.id]?.note,
  })), [closed, reviews]);
  const [selected, select] = useState(null);
  const [query, search] = useState('');
  const [count, setCount] = useState(60);
  const filtered = useMemo(() => rows?.filter(r => r.symbol.includes(query.trim().toUpperCase())) || [], [query, rows]);
  const detail = filtered.find(r => r.id === selected) ?? filtered[0];
  const id = detail?.id;
  const rated = rows.filter(r => r.plan !== 'unknown');
  const kept = rated.filter(r => r.plan === 'yes').length;
  function saved(key, result) {
    useData.setState(s => ({ reviews: { ...s.reviews, [key]: result } }));
  }
  return <section className="journal">
    <div className="journal-today">
      <div>{tr("Dnes po poplatcích")} <b className={tone(stats.pnl)}>{money(stats.pnl)}</b></div>
      <div>{tr("Denní maximum")} <b>{money(stats.peak)}</b></div>
      <div>{tr("Od maxima")} <b className={tone(-stats.giveback)}>{stats.peak > 0 ? money(-stats.giveback) : '–'}</b> USD</div>
    </div>
    <div className="journal-note" role="status">{tr("Plán v této kartě ·")} {rated.length
      ? tr("dodržen u {0} z {1} hodnocených výstupů · odchylky {2}.", kept, rated.length, rated.length - kept)
      : tr("Po uzavření obchodu zhodnoť dodržení plánu.")} {tr("Záznamy se smažou při obnovení stránky.")}</div>
    <div className="journal-body">
      <div className="journal-index">
        <label><Search size={15} /><input aria-label={tr("Filtrovat záznamy podle symbolu")} value={query} onChange={e => { search(e.target.value); setCount(60); }} placeholder={tr("Hledat symbol")} /></label>
        <div className="journal-list">
          {filtered.slice(0, count).map(r => <button key={r.id} data-journal-id={r.id} aria-pressed={id === r.id} onClick={() => select(r.id)}>
            <span><b>{baseOf(r.symbol)} · {r.direction === 'long' ? 'Long' : 'Short'}</b><strong className={tone(r.pnl)}>{money(r.pnl)}</strong></span>
            <span>{chartTime.stamp(r.time)} {r.plan === 'yes' ? <Check size={14} aria-label={tr("Plán dodržen")} /> : r.plan === 'no' ? tr("Odchylka") : r.hasNote ? <NotebookPen size={14} aria-label={tr("S poznámkou")} /> : null}</span>
          </button>)}
          {filtered.length > count && <button onClick={() => setCount(count + 60)}>{tr("Další výstupy")}</button>}
        </div>
      </div>
      {detail ? <Detail key={id} row={detail} drafts={drafts} onSaved={saved} /> :
        <div className="pd-empty">{query ? tr("Žádný výstup pro tento symbol.") : tr("Zatím žádný uzavřený obchod.")}</div>}
    </div>
  </section>;
}
