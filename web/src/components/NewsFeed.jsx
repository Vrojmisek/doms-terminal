import { useLanguage } from '../useLanguage.js';
import { tr, uiLocale } from '../i18n.js';
import React, { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AArrowDown, AArrowUp, ArrowUpRight, Eraser, ExternalLink, Minus, Newspaper, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useData, useUi } from '../store.js';
import { TradeGroup } from './TradeGroup.jsx';
import { NewsPreviewProvider, useNewsPreviewTrigger } from './NewsChartPreview.jsx';
import { baseOf, fmtPct, fmtPrice, fmtTime } from '../format.js';
import { useShallow } from 'zustand/react/shallow';
import { newsReaction } from '../news-reaction.js';

const EASE_OUT = [0.16, 1, 0.3, 1];
const ENTER_TRANSITION = { duration: 0.22, ease: EASE_OUT };
const NEUTRAL_REACTION = Object.freeze({ direction: null, symbol: null, move: 0, intensity: 0 });
const NewsVisContext = React.createContext(null);

function useNewsVisibilityProvider(scrollRef) {
  const listeners = useRef(new Map());
  const observerRef = useRef(null);
  const ensureObserver = useCallback(() => {
    if (observerRef.current || typeof IntersectionObserver !== 'function') return observerRef.current;
    const root = scrollRef.current;
    if (!root) return null;
    observerRef.current = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const cb = listeners.current.get(e.target);
          if (cb) cb(e.isIntersecting);
        }
      },
      { root, rootMargin: '250px 0px' },
    );
    return observerRef.current;
  }, [scrollRef]);

  useEffect(() => {
    const obs = ensureObserver();
    if (obs) {
      for (const el of listeners.current.keys()) obs.observe(el);
    }
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, [ensureObserver]);

  return useMemo(() => ({
    observe(el, cb) {
      if (!el) return () => {};
      listeners.current.set(el, cb);
      const obs = ensureObserver();
      obs?.observe(el);
      return () => {
        listeners.current.delete(el);
        observerRef.current?.unobserve(el);
      };
    },
  }), [ensureObserver]);
}
const PAGE = 60; // headlines rendered at once; older ones on demand
// Blur is costly on phones; they get a plain fade + slide.
const LIGHT_FX = typeof window !== 'undefined' && window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
const ENTER = LIGHT_FX
  ? { initial: { opacity: 0, y: -8 }, animate: { opacity: 1, y: 0 } }
  : { initial: { opacity: 0, y: -6, filter: 'blur(3px)' }, animate: { opacity: 1, y: 0, filter: 'blur(0px)' } };

// Terminal-made items (watchlist alerts, EQN monitors) carry a tag and a direction tint.
const signalTag = (item) => item.tag || (item.kind === 'watchlist' ? 'WATCHLIST' : null);
function signalClass(item) {
  if (item.kind === 'watchlist') return `signal watch watch-${item.dir} signal-${item.dir}`;
  if (item.kind !== 'eqn') return '';
  const tone = item.tag === 'LISTING' ? 'listing' : item.dir === 'up' ? 'up' : item.dir === 'down' ? 'down' : 'neutral';
  return `signal eqn signal-${tone}`;
}

// Price ticks repaint only this frame, and only while the headline is near the viewport.
// Its headline, buttons and media keep the same children references instead of rebuilding per tick.
function NewsFrame({ item, fresh, reducedMotion, visible, onVisibleChange, children }) {
  const vis = useContext(NewsVisContext);
  const elRef = useRef(null);
  useEffect(() => {
    if (!vis || !elRef.current) return undefined;
    return vis.observe(elRef.current, onVisibleChange);
  }, [vis, onVisibleChange]);

  const liveReaction = useData(useShallow((s) => (visible ? newsReaction(item, s.prices) : null)));
  const lastReaction = useRef(liveReaction || NEUTRAL_REACTION);
  if (liveReaction) lastReaction.current = liveReaction;
  const reaction = liveReaction || lastReaction.current;

  // Capture freshness & animation duration once on mount so price ticks never mutate animationDuration.
  const [mountFresh] = useState(() => {
    const age = Date.now() - item.receivedAt;
    return fresh && age < 15_000 ? { animate: true, duration: `${Math.max(0, 15_000 - age)}ms` } : { animate: false, duration: undefined };
  });
  const freshNow = mountFresh.animate && !reaction.direction;
  const weight = reaction.intensity ? Math.max(2, Math.round(reaction.intensity * 50) * 2) : 0;
  const className = `news ${freshNow ? 'fresh' : ''} ${reaction.direction ? 'reacting' : ''} ${signalClass(item)}`;
  const style = {
    '--news-reaction-weight': `${weight}%`,
    ...(freshNow ? { '--news-wash-dur': mountFresh.duration } : {}),
  };
  const ariaDescription = reaction.direction
    ? tr("Podbarvení podle {0}: {1} od příchodu zprávy. U více akcií rozhoduje největší pohyb.", baseOf(reaction.symbol), fmtPct(reaction.move))
    : undefined;

  if (mountFresh.animate && !reducedMotion) {
    return (
      <motion.article
        ref={elRef}
        data-news-id={item.id}
        className={className}
        data-reaction={reaction.direction || undefined}
        data-reaction-symbol={reaction.symbol || undefined}
        aria-description={ariaDescription}
        style={style}
        initial={ENTER.initial}
        animate={ENTER.animate}
        transition={ENTER_TRANSITION}
      >
        {children}
      </motion.article>
    );
  }
  return (
    <article
      ref={elRef}
      data-news-id={item.id}
      className={className}
      data-reaction={reaction.direction || undefined}
      data-reaction-symbol={reaction.symbol || undefined}
      aria-description={ariaDescription}
      style={style}
    >
      {children}
    </article>
  );
}

/** Signature: live move since the headline, with a fill that grows with the move. */
const CoinRow = memo(function CoinRow({ symbol, priceAtNews, newsTime, newsId, visible }) {
  useLanguage();
  const previewTrigger = useNewsPreviewTrigger(symbol, newsTime, priceAtNews);
  const liveNow = useData((s) => (visible ? s.prices[symbol]?.[0] : undefined));
  const lastLive = useRef(liveNow);
  if (visible) lastLive.current = liveNow;
  const live = visible ? liveNow : lastLive.current;
  const active = useUi((s) => s.charts[Math.min(s.active, 3)]?.symbol === symbol);
  const showOnActive = useUi((s) => s.showOnActive);
  const move = priceAtNews && live ? ((live - priceAtNews) / priceAtNews) * 100 : null;
  const dir = move > 0 ? 'up' : move < 0 ? 'down' : 'flat';
  const fill = move == null ? 0 : Math.min(Math.abs(move) / 10, 1);
  const fillStep = Math.max(Math.round(fill * 50) / 50, 0.02);
  return (
    <div className={`coin ${active ? 'active' : ''}`}>
      <div className="coin-info">
        <button className="coin-symbol" {...previewTrigger} onClick={() => { previewTrigger.onClick(); showOnActive(symbol); }} aria-label={tr("Zobrazit {0} v aktivním grafu", baseOf(symbol))}>
          <span>{baseOf(symbol)}</span>
          <ArrowUpRight size={17} aria-hidden="true" />
        </button>
        <span className="coin-price">{fmtPrice(live)}</span>
        <span className={`impact ${dir}`} title={tr("Pohyb od příchodu zprávy")}>
          <span className="impact-value">{move == null ? '–' : fmtPct(move)}</span>
          <span className="impact-track">
            <span className="impact-fill" style={{ transform: `scaleX(${fillStep})` }} />
          </span>
        </span>
      </div>
      <div className="coin-trades">
        <TradeGroup symbol={symbol} side="Buy" newsId={newsId} />
        <TradeGroup symbol={symbol} side="Sell" newsId={newsId} />
      </div>
    </div>
  );
});

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Colours the coins the server recognised (tickers, $TAGS, project names) inside news text. */
const Mentions = memo(function Mentions({ text, highlights }) {
  const showOnActive = useUi((s) => s.showOnActive);
  if (!highlights?.length) return text;
  const bySymbol = new Map(highlights);
  const re = new RegExp(
    `(?<![A-Za-z0-9])(${[...bySymbol.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})(?![A-Za-z0-9])`,
    'g',
  );
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const symbol = bySymbol.get(m[1]);
    parts.push(
      <span key={m.index} className="coin-mention" onClick={() => showOnActive(symbol)} title={tr("Zobrazit {0} v grafu", baseOf(symbol))}>
        {m[1]}
      </span>,
    );
    last = m.index + m[1].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
});

const NewsItem = memo(function NewsItem({ item, reducedMotion }) {
  useLanguage();
  const showAvatars = useUi((s) => s.showAvatars);
  const showNewsBody = useUi((s) => s.showNewsBody);
  const fresh = Date.now() - item.receivedAt < 15_000;
  const delay = item.receivedAt - item.time;
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(true);
  // On phones long text is clamped to a few lines so Long/Short stay visible; tap to expand.
  const textLength = (item.title?.length || 0) + (showNewsBody ? (item.body?.length || 0) + (item.quote?.length || 0) : 0);
  const long = textLength > 160;
  return (
    <NewsFrame item={item} fresh={fresh} reducedMotion={reducedMotion} visible={visible} onVisibleChange={setVisible}>
      <header className="news-meta">
        {showAvatars && item.icon && <img className="news-avatar" src={item.icon} alt="" loading="lazy" />}
        {signalTag(item) && <span className="news-tag">{signalTag(item)}</span>}
        <span className={`news-source ${item.fictional ? 'test' : ''}`}>{item.source}</span>
        <time className="news-time" dateTime={new Date(item.time).toISOString()} title={new Date(item.time).toLocaleString(uiLocale)}>{item.fictional || item.kind === 'watchlist' ? fmtTime(item.time) : new Date(item.time).toLocaleString(uiLocale, { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
        {delay > 0 && delay < 600_000 && <span className="news-delay">+{(delay / 1000).toFixed(1)}s</span>}
        {item.link && (
          <a className="news-link" href={item.link} target="_blank" rel="noreferrer noopener" aria-label={tr("Otevřít zdroj")}>
            <ExternalLink size={13} />
          </a>
        )}
      </header>
      <div className={`news-text ${expanded ? 'expanded' : ''}`} onClick={(e) => long && !e.target.closest('.coin-mention') && setExpanded((v) => !v)}>
      {item.title && (
        <h3 className="news-title">
          <Mentions text={item.title} highlights={item.highlights} />
        </h3>
      )}
      {showNewsBody && item.body && (
        <p className="news-body">
          <Mentions text={item.body} highlights={item.highlights} />
        </p>
      )}
      {showNewsBody && item.quote && (
        <blockquote className="news-quote">
          <Mentions text={item.quote} highlights={item.highlights} />
        </blockquote>
      )}
      {long && <span className="news-more">{expanded ? tr("Méně ▴") : tr("Celá zpráva ▾")}</span>}
      </div>
      {item.symbols?.length > 0 && (
        <div className="coins">
          {item.symbols.map((s) => (
            <CoinRow key={s} symbol={s} priceAtNews={item.prices?.[s]} newsTime={item.time} newsId={item.id} visible={visible} />
          ))}
        </div>
      )}
    </NewsFrame>
  );
});

export function NewsFeed() {
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef(null);
  const vis = useNewsVisibilityProvider(scrollRef);
  const allNews = useData((s) => s.news);
  const clearedAt = useUi((s) => s.clearedAt);
  const news = React.useMemo(() => (clearedAt ? allNews.filter((n) => n.receivedAt > clearedAt) : allNews), [allNews, clearedAt]);
  const [held, setHeld] = React.useState(null);
  const items = held || news;
  const heldIds = React.useMemo(() => held && new Set(held.map(n => n.id)), [held]);
  const waiting = heldIds ? news.reduce((count,n) => count + Number(!heldIds.has(n.id)), 0) : 0;
  const hold = e => {
    if (e.pointerType === 'touch' || !e.target.closest('.trade-group')) return;
    setHeld(current => current || news);
  };
  const hidden = allNews.length - news.length;
  const [limit, setLimit] = React.useState(PAGE);
  const [target, setTarget] = useState(null);
  useEffect(() => {
    const reveal = ({ detail }) => {
      const index = news.findIndex(n => n.id === detail);
      if (index < 0) return;
      setHeld(null);
      setLimit(prev => Math.max(prev, index + 1));
      setTarget({ id: detail });
    };
    window.addEventListener('feed:reveal', reveal);
    return () => window.removeEventListener('feed:reveal', reveal);
  }, [news]);
  useEffect(() => {
    if (!target) return;
    const el = scrollRef.current?.querySelector('[data-news-id="' + CSS.escape(String(target.id)) + '"]');
    if (!el) return;
    el.scrollIntoView({ block:'center', behavior:'instant' });
    el.classList.add('news-selected');
    const t = setTimeout(()=>setTarget(null), 3200);
    return () => { clearTimeout(t); el.classList.remove('news-selected'); };
  },[target]);
  const clearDesk = () => {
    if (!news.length) return;
    setHeld(null);
    const prev = clearedAt;
    // Server clock of the newest item, so the PC clock cannot hide or show the wrong news.
    setPref({ clearedAt: Math.max(...allNews.map((n) => n.receivedAt || 0)) });
    toast(tr("Zprávy vyčištěny"), { action: { label: tr("Vrátit"), onClick: () => setPref({ clearedAt: prev }) }, duration: 6000 });
  };
  const newsScale = useUi((s) => s.newsScale);
  const setPref = useUi((s) => s.setPref);
  const tradeScale = useUi((s) => s.tradeScale);
  const clamp = (v) => Math.min(1.5, Math.max(0.85, Math.round(v * 100) / 100));
  const zoom = (d) => setPref({ newsScale: clamp(newsScale + d) });
  const zoomTrade = (d) => setPref({ tradeScale: clamp(tradeScale + d) });
  return (
    <NewsPreviewProvider><section className="panel feed" aria-label={tr("Zprávy")}>
      <div className="panel-head">
        <Newspaper size={14} />
        <span>{tr("Zprávy")}</span>
        <span className="count">{news.length}</span>
        <button className="icon-button small clear-desk" onClick={clearDesk} disabled={!news.length} title={tr("Vyčistit zprávy (čistý stůl)")} aria-label={tr("Vyčistit zprávy")}>
          <Eraser size={14} />
          <span>{tr("Vyčistit")}</span>
        </button>
        <div className="zoom" role="group" aria-label={tr("Velikost tlačítek Long/Short")}>
          <span className="zoom-label">{tr("Tlačítka")}</span>
          <button className="icon-button small" onClick={() => zoomTrade(-0.05)} disabled={tradeScale <= 0.85} aria-label={tr("Zmenšit tlačítka")} title={tr("Zmenšit tlačítka")}>
            <Minus size={14} />
          </button>
          <span className="zoom-value">{Math.round(tradeScale * 100)} %</span>
          <button className="icon-button small" onClick={() => zoomTrade(0.05)} disabled={tradeScale >= 1.5} aria-label={tr("Zvětšit tlačítka")} title={tr("Zvětšit tlačítka")}>
            <Plus size={14} />
          </button>
        </div>
        <div className="zoom tight" role="group" aria-label={tr("Velikost textu zpráv")}>
          <button className="icon-button small" onClick={() => zoom(-0.05)} disabled={newsScale <= 0.85} aria-label={tr("Zmenšit text zpráv")} title={tr("Zmenšit text")}>
            <AArrowDown size={15} />
          </button>
          <span className="zoom-value">{Math.round(newsScale * 100)} %</span>
          <button className="icon-button small" onClick={() => zoom(0.05)} disabled={newsScale >= 1.5} aria-label={tr("Zvětšit text zpráv")} title={tr("Zvětšit text")}>
            <AArrowUp size={15} />
          </button>
        </div>
      </div>
      {waiting > 0 && <button className="news-held" onClick={() => { setHeld(null); scrollRef.current?.scrollTo(0, 0); }}>
        {tr("Nové zprávy (")}{waiting})
      </button>}
      <div className="feed-scroll" ref={scrollRef} onPointerOver={hold} onFocus={hold}
        onPointerLeave={() => setHeld(null)}
        onPointerMove={e => { if (held && !e.buttons && !e.target.closest('.trade-group')) setHeld(null); }}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(null); }}>
        {news.length === 0 && (
          <div className="empty">
            {hidden > 0 ? (
              <>
                {tr("Čistý stůl. Nové zprávy se objeví tady.")}
                <button className="ghost-button empty-action" onClick={() => setPref({ clearedAt: 0 })}>
                  {tr("Zobrazit")} {hidden} {tr("starších")}
                </button>
              </>
            ) : (
              tr("Čekám na první zprávu. Nové scénáře přicházejí každou minutu.")
            )}
          </div>
        )}
        <NewsVisContext.Provider value={vis}>
          {items.slice(0, limit).map((item) => (
            <NewsItem key={item.id} item={item} reducedMotion={reducedMotion} />
          ))}
        </NewsVisContext.Provider>
        {news.length > limit && (
          <button className="ghost-button feed-more" onClick={() => setLimit((l) => l + PAGE)}>
            {tr("Starší zprávy (")}{news.length - limit})
          </button>
        )}
      </div>
    </section></NewsPreviewProvider>
  );
}
