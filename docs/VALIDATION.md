# Validation — 2026-12-06

Current scope: eight simulated equities in USD, 1× exposure, larger DEMO badge, welcome/tutorial dialog, original terminal layout, and portfolio order n8n → DOMS Terminal → REKTPLEB with Wake Alerts removed.

Review bases: public commit 26df9d2da216ca88055a63ab08e2c20011d583d8; portfolio commit a4ae038209bc353ead10a1f323e89bca6a8ecb7e. The selected agent implemented and reviewed the work without additional agents. The private application and installed desktop were not changed or restarted; no private keys, balances, history or real orders were used.

## Checks

- Node tests cover isolated balances and modelled fees, invalid input/margin rollback, reversals, partial closes, TP/SL, idempotent quick stops, alerts, fixed 1× leverage, generated stock data without market requests, rejected private/write/proxy paths, fixed RSS GET without forwarded credentials and generic upstream errors.
- Edge browser checks cover welcome dismissal/replay, trading and history, independent accounts in two tabs, reset/reload, layouts, settings, mobile trading and horizontal overflow, invalid RSS links, same-origin GET requests and no authentication/trading network calls.
- The source and built-asset publication scanner checks the explicit allowlist for common credential patterns and private integrations. The source ZIP and SHA-256 manifest exclude private files, installed modules and Git history.
- Portfolio validation includes TypeScript/build, lint and its existing responsive, keyboard and Czech/English browser tests. Screenshots are direct captures of the public interface.

Reports are generated in artifacts/browser-checks.json and artifacts/public-manifest.json. Public screenshots are docs/demo-desktop.png and docs/demo-mobile.png. Local HTTP test contexts block the known Kaspersky injection and record it separately; system security settings are not changed.

These are isolated software tests, not exchange execution tests, external penetration tests or security certification. Physical phone hardware and every browser engine are outside this validation. Equity prices/volume are synthetic, company scenarios are fictional, and the real RSS feed may be delayed or temporarily unavailable. Hosting quotas and final production behaviour must also be checked after deployment.
