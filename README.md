# DOMS Terminal — equity demo

News, candlestick charts and paper trading in one workspace. A portfolio project by [Dominik Vojtíšek](https://dominik-vojtisek.pages.dev/).

**[Try the demo in your browser](https://dominik-vojtisek.pages.dev/terminal/)** · [Source on GitHub](https://github.com/Vrojmisek/doms-terminal)

The public edition reuses the React interface of a private news terminal that also runs as a Windows desktop app. A welcome dialog introduces the project, explains how it was built and offers a short tutorial. Reopen it with the question-mark button. **No private account, paid API keys or real orders are included.**

![Equity demo with actual Hyperliquid candlesticks and a virtual position](docs/demo-desktop.png)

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
2. Select AAPL, MSFT or NVDA from a headline, or use Ctrl+K to search eight equity-linked perpetuals and the S&P 500 index perpetual by ticker or name.
3. Choose virtual leverage from 1× to 10× and try a Long or Short for 250 USD from a headline or chart. Leverage changes the required virtual margin. Ctrl-click a chart price for a resting virtual limit. Right-click to set a price alert or a partial take profit or stop loss. Drag TP, SL and limit lines to a new price; double-click a line to cancel it. The top bar shows today's virtual result, and the status bar shows the outcome of the last virtual order.
4. Star a symbol and open the watchlist for live minicharts and unusual price and volume alerts. Each minichart has its own interval, can be dragged and zoomed, and typing over it replaces the stock. **Síla** draws relative strength from a common start in percent — Mag 7, gainers, losers, volume or a custom basket — optionally against the S&P 500, also in a separate window. The market-mood pill summarises the latest 15 minutes across the equities. Review virtual PnL by trade origin and download the local history as JSON. Phones have News / Chart / Positions tabs.
5. Click the yellow candle marker to find its headline. Click the position label to preview partial exit quantities or move a stop to break-even. **Nastavení → Obchodování** lets you estimate fees for BE+, disable chart effects and set a warning when realised PnL falls from its daily peak.
6. Open **PnL → Otevřít přehled → Obchodní deník**. Review the entry, exit, chart and SL/TP history, rate the plan and write a note. The public version summarises your ratings locally. Notes stay out of JSON exports.
7. Switch the interface between Czech and English from the top-right **EN / CS** button, the welcome dialog or Settings. Click **Praha / UTC** in the bottom-right status bar (or **Settings → Appearance → Chart time**) to switch chart axes and crosshairs between Europe/Prague (with per-candle DST) and UTC without reloading charts.
8. Reset in Settings → Accounts. Reloading also clears the account, journal and notes.

## Data and simulation limits

- **Prices and OHLC are real market data** for trade[XYZ] equity perpetuals on Hyperliquid: xyz:AAPL, xyz:MSFT, xyz:NVDA, xyz:AMZN, xyz:GOOGL, xyz:META, xyz:TSLA and xyz:IBM, plus the xyz:SP500 index perpetual as a relative-strength benchmark. These are equity-linked contracts, not direct Nasdaq quotes or ownership of shares. The fixed public [info API](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) supplies mark prices approximately every 5 seconds and trade candles/volume every 10 seconds. Volume remains in provider contract units. No private API key is used. Charts load up to 1,000 candles first, then another 1,000 in the background and page older history while you scroll back (Hyperliquid keeps the latest 5,000 per interval). Default 15-minute candles show a wider context; other intervals are selectable. Quotes can remain unchanged when the market is quiet. After 10 seconds without fresh quotes, trading pauses; there is no generated replacement data.
- **Real macro headlines** come from the official [Federal Reserve Board RSS](https://www.federalreserve.gov/feeds/feeds.htm). Only titles, original dates and source links are shown. The feed refreshes every five minutes and publishes irregularly. The [Board's reuse notice](https://www.federalreserve.gov/disclaimer.htm) permits reuse of its own information with attribution, subject to indicated exceptions; no seals, third-party images or full articles are copied.
- **Company scenarios and their editorial sources are fictional**, each labelled **FIKTIVNÍ**. Three appear initially; a new randomly selected story arrives every minute for as long as the page runs. Sixteen topics are shuffled into repeating cycles, including results, AI launches and business updates. The test-news button adds one immediately. The stories do not move real market prices, and are not attributed to Bloomberg or Yahoo. AAPL/MSFT attached to macro headlines are practice instruments, not stocks detected in the source.
- If RSS fails, labelled scenarios and previously loaded headlines remain available. A visible status reports the outage and retries within five minutes.

The move beside a headline starts with the quote captured when the demo loads it. Quick orders fill at the current public mark price. Chart limits wait for an eligible quote in the current tab. Dragging a limit across the current quote fills it at that quote. The model uses fractional quantities, **0.055%** on entry and exit and **virtual leverage from 1× to 10×**. The chart shows Hyperliquid's published hourly funding for reference, with no transfer in the simulation. Liquidation uses a simplified margin-loss limit. Optional discipline limits (daily loss, loss streak, cooldown) only show a reminder in this tab. Stops and watchlist alerts run while the page is open. Browser background throttling can delay them.

Account state exists only in tab memory. Browser storage contains UI preferences, chart levels and layout, not credentials or balances. There is no registration or application analytics; hosting and RSS providers may keep normal operational logs.

## How it was built

The original desktop/browser workflow combines headlines, charts and position controls. Built iteratively with assistance from Codex and Claude, the UI uses React, Vite, Zustand, Radix UI, Motion and TradingView Lightweight Charts. The public adaptation replaces private integrations with a standalone account model, public equity-perpetual market data and a continuously arriving fictional news stream, keeps the original terminal layout and adds a welcome/tutorial dialog. The private desktop version uses Electron and is not distributed here.

- `web/src/demo/paper.mjs` — pure local account model without network access.
- `web/src/demo/market.mjs` — fixed equity-perpetual symbols, fictional company scenarios and safe RSS parsing.
- `web/src/server.js` — local mutations; same-origin market-data/RSS GET only.
- `worker/` — GET-only browser allowlist. It sends fixed public metadata/candle queries to Hyperliquid /info and reads one fixed RSS URL; it cannot reach an exchange action endpoint, arbitrary URL or account query.

`npm test`, `npm run build`, `npm run check:public` and `npm run test:e2e` validate the public edition. The browser test needs a running local server and installed Edge on Windows (Chromium on Linux). `npm run package:public` produces an allowlisted source ZIP and SHA-256 manifest in `artifacts/`. Publication scans and isolated tests are not an external security certification.

The portfolio hosts this app at `/terminal/` on Cloudflare Pages; a standalone Worker configuration is also supplied. See [Security](SECURITY.md), [deployment](docs/DEPLOYMENT.md), [validation](docs/VALIDATION.md) and [Czech handover](docs/PRIPRAVENO.md). Third-party notices are bundled under `web/public/licenses/`. A general source licence has not been selected; dependencies retain their own licences.
