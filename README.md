# DOMS Terminal — public demo

News, charts and paper trading in one workspace. A portfolio project by [Dominik Vojtíšek](https://dominik-vojtisek.pages.dev/).

**[Try DOMS Terminal in your browser](https://dominik-vojtisek.pages.dev/terminal/)** · [Source on GitHub](https://github.com/Vrojmisek/doms-terminal)

This is the separate public edition of a private news trading terminal that also runs as a Windows desktop app. The public edition reuses its React interface and replaces all private integrations with a browser-local simulator. **No exchange account, paid API keys or real orders are included.**

![Public DOMS Terminal with public candlestick data, fictional practice scenarios and a virtual position](docs/demo-desktop.png)

## Try it locally

Requires Node.js 22 or newer and npm. No credentials or `.env` are needed.

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:5188**. On Windows you can also run `Otevrit-demo.cmd`. Stop the local server with Ctrl+C. For UI development: `npm run dev`.

## A one-minute tour

1. Start with your own **10,000 virtual USDT**. Each browser tab has an independent account.
2. Select a coin from a headline and try a Long or Short for 250 USDT.
3. Follow the chart and virtual PnL. Right-click a chart price to add an alert or a stop loss; positions support partial closes and TP/SL.
4. Review the history, change between one, two or four charts, and try the percentage ruler. On phones use the News / Chart / Positions tabs.
5. Reset the account in Settings → Accounts. Reloading the page also clears the account and history.

## Real data and fictional examples

- **Prices and candle history:** public, unauthenticated Bybit market endpoints for BTC, ETH, SOL, XRP, DOGE, AVAX, LINK and SUI. Prices refresh every four seconds; displayed intrabar highs/lows between history loads are approximate. No Bybit account is used.
- **Real headlines:** official [Federal Reserve Board RSS](https://www.federalreserve.gov/feeds/feeds.htm). Only titles, original publication dates and source links are shown. The feed refreshes every five minutes and publishes irregularly. It is not a real-time paid crypto news service. The [Board's reuse notice](https://www.federalreserve.gov/disclaimer.htm) permits reuse of its own information with attribution, subject to indicated exceptions; no official seals, third-party images or full articles are copied.
- **Practice scenarios:** original fictional examples labelled **UKÁZKA · FIKTIVNÍ**. The original test-news icon adds another one. BTC/ETH attached to macro headlines are practice instruments, not tickers detected in the source.
- **Fallback:** if the initial public price request fails, the demo uses a captured public OHLC dataset with a small simulated price continuation, labelled “Ukázková data”. Its candle shapes come from real public candles; sample timestamps are rebased for the demonstration. `?market=sample` always starts in this mode. A later outage of public prices pauses trading after 15 seconds; switching to sample data starts a fresh account.
- **News outage:** the labelled scenarios remain available, alongside any previously loaded headlines. A visible status warns that the feed could not be refreshed; another attempt follows within five minutes.

The move shown beside a headline starts when it is loaded into this demo, not at the original publication time. It is not a historical performance measurement.

## Simulation limits

Paper orders fill immediately at the displayed last price. The model charges **0.055%** on entry and exit, uses fractional quantities, and supports one-way positions and simple margin checks. It does not model liquidity, funding, slippage, execution queues or Bybit's exact liquidation rules. Liquidation is an approximate local model. Stops and alerts are evaluated only while the page is running and quotes are available. Background browser throttling and connection failures can delay them. This is a demonstration of the interface and engineering, not an exchange execution simulator or financial advice.

Account state exists only in tab memory. Browser storage contains UI preferences, chart levels and panel layout, not credentials or account balances. No registration or application analytics are used. Hosting and upstream services may maintain their own operational logs.

## Architecture and validation

- `web/src/` — existing React / Vite UI, Zustand, Radix UI, Motion, Geist fonts and TradingView Lightweight Charts.
- `web/src/demo/paper.mjs` — pure local account model without network access.
- `web/src/server.js` — browser adapter; local mutations and same-origin GET requests only.
- `worker/` — explicit read-only data allowlist. It cannot forward arbitrary URLs, cookies, credentials or trading requests.
- `wrangler.jsonc` — optional Cloudflare Worker plus static assets. No secret bindings or account settings.

```sh
npm test
npm run build
npm run check:public
npm start
# In another terminal (Windows: installed Edge; Linux: npx playwright install chromium)
npm run test:e2e
npm run package:public
```

The publication check scans explicitly allowed source files and compiled assets for common credential patterns and private integrations. It is useful evidence, not a guarantee or external security certification. The generated source ZIP and SHA-256 manifest are placed in `artifacts/`. The private project's `.env`, history, backend, SSH integration and desktop installation were never part of this source copy.

See [Security](SECURITY.md), [deployment preparation](docs/DEPLOYMENT.md), [Czech handover](docs/PRIPRAVENO.md), and bundled third-party notices under `web/public/licenses/`.

The public demo is served as a separate application at `/terminal/` on the portfolio's existing Cloudflare Pages deployment. Its three read-only data endpoints are Pages Functions. `wrangler.jsonc` remains available for running this source as a standalone Worker. Project source is provided for review; a general open-source licence has not been selected. Third-party components retain their own licences.
