# DOMS Terminal — equity demo

News, candlestick charts and paper trading in one workspace. A portfolio project by [Dominik Vojtíšek](https://dominik-vojtisek.pages.dev/).

**[Try the demo in your browser](https://dominik-vojtisek.pages.dev/terminal/)** · [Source on GitHub](https://github.com/Vrojmisek/doms-terminal)

The public edition reuses the React interface of a private news terminal that also runs as a Windows desktop app. A welcome dialog introduces the project, explains how it was built and offers a short tutorial. Reopen it with the question-mark button. **No private account, paid API keys or real orders are included.**

![Equity demo with simulated candlesticks and a virtual position](docs/demo-desktop.png)

## Run locally

Requires Node.js 22+ and npm. No credentials or environment file are needed.

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:5188**. Windows users can run `Otevrit-demo.cmd`. Stop with Ctrl+C. For UI development: `npm run dev`.

## A two-minute tour

1. Start with **10,000 virtual USD** in an independent account for this tab.
2. Select AAPL, MSFT or NVDA from a headline, or use Ctrl+K to search eight demo equities by ticker or company name.
3. Try a Long or Short for 250 USD. Follow the position and virtual PnL. Right-click a chart price for an alert or stop loss; positions support partial closes and TP/SL.
4. Review History, switch between one, two or four charts, and try the percentage ruler. Phones have News / Chart / Positions tabs.
5. Reset in Settings → Accounts. Reloading also clears the account and history.

## Data and simulation limits

- **Equity prices, candles and volume are generated**, not live or historical exchange quotes. The deterministic simulator supplies AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA and IBM, with no external market-data subscription or exchange request. The status bar and welcome dialog identify the simulation.
- **Real macro headlines** come from the official [Federal Reserve Board RSS](https://www.federalreserve.gov/feeds/feeds.htm). Only titles, original dates and source links are shown. The feed refreshes every five minutes and publishes irregularly. The [Board's reuse notice](https://www.federalreserve.gov/disclaimer.htm) permits reuse of its own information with attribution, subject to indicated exceptions; no seals, third-party images or full articles are copied.
- **Company scenarios are fictional**, labelled **UKÁZKA · FIKTIVNÍ**. The test-news button adds another one. AAPL/MSFT attached to macro headlines are practice instruments, not stocks detected in the source.
- If RSS fails, labelled scenarios and previously loaded headlines remain available. A visible status reports the outage and retries within five minutes.

The move beside a headline starts when it is loaded, not at publication, and is not historical performance. Orders fill immediately at the displayed simulated price, with **0.055%** on entry and exit, fractional quantities and **1× exposure without leverage**. Short positions are a simplified local demonstration. Liquidity, borrowing, slippage and execution queues are not modelled. Stops and alerts run only while the page is running; browser background throttling can delay them. This is a software demonstration, not a broker execution model.

Account state exists only in tab memory. Browser storage contains UI preferences, chart levels and layout, not credentials or balances. There is no registration or application analytics; hosting and RSS providers may keep normal operational logs.

## How it was built

The original desktop/browser workflow combines headlines, charts and position controls. Built iteratively with assistance from Codex and Claude, the UI uses React, Vite, Zustand, Radix UI, Motion and TradingView Lightweight Charts. The public adaptation replaces private integrations with a standalone account model and simulated equities, keeps the original terminal layout and adds a welcome/tutorial dialog. The private desktop version uses Electron and is not distributed here.

- `web/src/demo/paper.mjs` — pure local account model without network access.
- `web/src/demo/market.mjs` — fictional equity price/candle generator and safe RSS parsing.
- `web/src/server.js` — local mutations; same-origin RSS GET only.
- `worker/` — GET-only allowlist: generated quotes/candles and one fixed public RSS URL. No generic proxy or trading route.

`npm test`, `npm run build`, `npm run check:public` and `npm run test:e2e` validate the public edition. The browser test needs a running local server and installed Edge on Windows (Chromium on Linux). `npm run package:public` produces an allowlisted source ZIP and SHA-256 manifest in `artifacts/`. Publication scans and isolated tests are not an external security certification.

The portfolio hosts this app at `/terminal/` on Cloudflare Pages; a standalone Worker configuration is also supplied. See [Security](SECURITY.md), [deployment](docs/DEPLOYMENT.md), [validation](docs/VALIDATION.md) and [Czech handover](docs/PRIPRAVENO.md). Third-party notices are bundled under `web/public/licenses/`. A general source licence has not been selected; dependencies retain their own licences.
