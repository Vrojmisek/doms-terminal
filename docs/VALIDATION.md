# Validation — 2026-12-06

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
