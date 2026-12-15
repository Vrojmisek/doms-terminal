# Validation — 2026-12-06

## 2026-12-15 · interface sync with 0.4.1

- Ported from private 0.4.0–0.4.1: Czech/English switching (`i18n.js`, `english.js`, `server-messages.js`, `translate-message.js`, `LanguageSwitch.jsx`) persisted in `doms-language` and synced across windows, plus Europe/Prague vs. UTC chart time formatting (`chart-time.js`, `useChartTime.js`, `ChartZoneSwitch.jsx`) persisted in `doms-chart-time-zone` across main charts, watchlist mini-charts, relative strength, news chart previews, candle news popovers, the trade journal, mobile clock and status bar.
- Unit tests (`test/chart-time.test.mjs`) cover Prague/UTC clock, axis ticks and crosshair parity, per-candle spring/autumn DST transitions including UTC+2/UTC+1 disambiguation, and translation lookup with runtime interpolation that leaves external headlines and user notes intact (25/25 unit tests passing).
- Browser checks (`test/browser.mjs`, 17 checks) verify live Prague/UTC switching across all four chart axes without recreating `<canvas>` elements, live Czech/English switching across the toolbar and all four Settings tabs with zero residual Czech diacritics in English mode, synced clock/settings state, zero mobile overflow at 390 px, and read-only same-origin GET traffic only.
- Live public-data visual check captured updated desktop (CZ/EN), welcome and mobile screenshots against Hyperliquid trade[XYZ] candles and quotes. Publication check (`check:public`) passed on all 94 allowlisted source files and compiled assets.

## 2026-12-14 · interface sync with 0.3.0

- Tested lot rounding, break-even fees, protection history, position identity, local-day giveback and grouped candle markers. Public history now supports a bounded first page of 1,000 bars.
- Browser checks cover chart management, partial exits, limit presets, journal candles and per-exit reviews. A sentinel note must stay out of browser storage, requests and the JSON download.
- Live smoke check with public AAPL quotes and candles covered the headline marker, feed selection, journal entry and exit chart and 390 px journal layout. Only simulated orders were used.
- The demo keeps the trading journal in memory and summarises plan ratings locally. Private persistence and remote coaching are excluded.

## 2026-12-10 · interface sync with 0.1.44

- Ported from the private 0.1.27–0.1.44 interface: draggable TP/SL and limit lines with double-click cancel, today's PnL pill and optional discipline reminders, last-order feedback in the status bar, equity market mood, per-cell watchlist intervals with drag/zoom, type-to-replace and alert chimes, the relative-strength ("Síla") overlay and pop-out window, deeper chart history with scroll-back paging, and the event-driven chart overlay performance work. Not ported because they depend on private integrations: exchange monitors, equity floor guard, momentum/liquidation followers, login/PIN, crypto logos, the OpenAI PnL export and sub-minute intervals.
- Crypto-specific parts were adapted: relative strength uses a Mag 7 basket and the public xyz:SP500 index perpetual as benchmark (added to the allowed market list); market mood is computed locally from the equities.
- The public API accepts only `symbol` + `interval`, optionally exactly one of a bounded `end` (older page of 1,000 candles, cached 10 minutes) or `recent=1` / `recent=watch` (3-candle poll tail / 240 candles for the watchlist monitor); everything else returns 404 without contacting the provider. After deployment, the public Worker intermittently received provider refusals for full 2,000-candle requests (likely shared egress rate limits), so the watchlist monitor now reads 240 candles instead of the full history, a failed candle refresh keeps the last real response for up to 5 minutes (quotes never), and the strength view retries a missing symbol once. The quote response adds provider daily notional volume, used for the volume basket.
- New unit tests cover moving a pending limit (stale/invalid rejection, fill at the public quote when moved across it), older-page and tail validation, the SP500 benchmark and dropped invalid volume. Browser checks additionally cover per-cell watchlist intervals, the Mag 7 vs S&P 500 strength view, the today pill and last-order status; all browser traffic stayed same-origin GET without credentials. A live-data smoke check covered the desktop chart and position, strength overlay, two watchlist charts and the mobile chart at 320–390 px without horizontal overflow.

## 2026-12-09 · interface sync with 0.1.26

- The public edition adds the updated chart controls, Watchlist, browser-local limits and partial take profits, and a local PnL download with trade origins. The hourly funding display reads the existing public Hyperliquid ticker response. The private desktop source supplied the presentation and workflow reference.
- Unit tests cover resting limits, margin reservation, independent partial TP/SL, funding normalization on the eight allowed markets, and watchlist thresholds on completed, contiguous candles. Browser checks cover chart limit placement and cancellation, two-tab isolation, partial TP, local PnL JSON, watchlist interval changes, search and mobile chart controls. Browser requests remain same-origin GET with no credentials or order submissions.
- The screenshots use live public market data. A separate live-data smoke check covered the MSFT 15-minute chart, its minute preview from the news feed, funding, a watchlist chart and an independent virtual position.

## 2026-12-06 · live public market data

Current scope: actual public trade[XYZ] equity-perpetual data from Hyperliquid, virtual USD trading with 1×–10× leverage, a fictional news arrival each minute in repeating cycles, larger DEMO badge, welcome/tutorial dialog, original terminal layout, and portfolio order n8n → DOMS Terminal → REKTPLEB with Wake Alerts removed.

Review bases: public commit 83614dfb12b0a6d1a3b32cadedc5c780299e63f1; portfolio commit cff2626bd14712ee77dddc264a1cd1e27e14c44f. The selected agent implemented and reviewed the work without additional agents. The private application and installed desktop were not changed or restarted; no private keys, balances, history or real orders were used.

## Checks

- Node tests cover isolated balances and modelled fees, invalid input/margin rollback, reversals, partial closes, TP/SL, idempotent quick stops, alerts, leverage/margin changes and rollback, exact real-data normalization without generated replacements, short shared quote caching, rejected private/write/proxy paths, fixed RSS GET and hardcoded Hyperliquid public-info POST bodies without forwarded credentials and generic upstream errors.
- Edge browser checks cover welcome dismissal/replay, trading and history, independent accounts in two tabs, reset/reload, layouts, settings, mobile trading and horizontal overflow, invalid RSS links, same-origin GET requests and no authentication/trading network calls. Clock-controlled browser checks cover twenty minute-by-minute story arrivals, continued shuffled cycles, quote outages pausing trades without fabricated prices and recovery. Public quote and MSFT 15-minute OHLC requests were also checked against the real provider.
- The source and built-asset publication scanner checks the explicit allowlist for common credential patterns and private integrations. The source ZIP and SHA-256 manifest exclude private files, installed modules and Git history.
- Portfolio validation includes TypeScript/build, lint and its existing responsive, keyboard and Czech/English browser tests. Screenshots are direct captures of the public interface.

Reports are generated in artifacts/browser-checks.json and artifacts/public-manifest.json. Public screenshots are docs/demo-desktop.png and docs/demo-mobile.png. Local HTTP test contexts block the known Kaspersky injection and record it separately; system security settings are not changed.

These are isolated software tests, not exchange execution tests, external penetration tests or security certification. Physical phone hardware and every browser engine are outside this validation. Equity-perpetual prices/volume come from a third-party market and may be quiet or unavailable; company scenarios are fictional, and the real RSS feed may be delayed or temporarily unavailable. Hosting quotas and final production behaviour must also be checked after deployment.
