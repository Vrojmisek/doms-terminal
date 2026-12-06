# Validation — 2026-12-06

The publication revision restores the original terminal's top bar, settings controls and compact status strip. The added tutorial banner has been removed. The demo has only a compact DEMO badge; account reset and source selection live in Settings. The sine-based fallback was replaced with 48 captured public OHLC series, loaded lazily only in sample mode. The portfolio now builds this standalone public source at `/terminal/`, with allowlisted read-only Pages Functions, and retains the newer upstream portfolio changes from `adca2f2488c40c891eda78935ffa47d74886764d`. Publication is explicitly authorized by the user's follow-up request. The earlier preparation-only state below is historical.

The selected agent implemented and reviewed the work. No additional agent or external security auditor was used.

## Review basis and isolation

Public edition compared against the private frontend source snapshot from 2026-12-06 and the user's request for a public, credential-free demonstration. Portfolio compared against commit `2fde41256f1cdb8e6cf29ddc78baaf4797b29c89` of `Vrojmisek/portfolio`. The private source folder has no Git history, so a branch comparison was not available. Its application code and installed desktop were not changed or restarted. No private secrets, balances, history or real orders were used in testing.

The public copy includes only frontend source from that project. Its private browser transport was replaced; the private backend, desktop runtime, live account, paid feed and SSH integration were never copied. A new Node dependency installation and lockfile belong to the public project.

## Passed checks

- 9 Node tests: isolated account balances and modelled fees; invalid input/margin rollback; one-way reversal; partial closes and split stops; TP; idempotent quick SL; stale-position rejection; alerts and leverage; rejected write/private/proxy paths; fixed GET with no forwarded incoming credentials; generic upstream errors.
- Browser checks against the production build on Windows Edge: trade → position → partial/full close → history; a second tab starts with an independent 10,000 USDT; reset and reload erase account state; layouts and maximize; public settings; mobile trade at 390px without horizontal page overflow; invalid RSS source links omitted; explicit generated-price fallback; stale public prices disable trading after 15 seconds; application requests remain same-origin GET without authentication or trade calls.
- The same browser checks also passed against local Cloudflare workerd, not only the Node local server.
- Real read-only source checks returned HTTP 200 for public tickers, candle history and Federal Reserve RSS through local workerd. Unknown account paths returned 404 and POST returned 405. A missing runtime compatibility flag initially caused data requests to fail; adding the documented `fetch_redirect_error` flag fixed the exact reproduction. Temporary diagnostic logs were removed.
- Production frontend build and Worker dry-run bundle passed. Production dependency audit reported zero known vulnerabilities at the time checked.
- Public allowlist scan covers source files and compiled JS/CSS. The source archive is generated from that allowlist, excluding private data, credentials, installed modules, binaries and Git history.
- Portfolio: TypeScript/build, lint and all 23 existing Playwright tests passed. The End-key expectation was updated for the new fourth project. DOMS content, screenshot and preparation state were also checked in Czech and English at 390px and 1440px. Existing viewport tests cover 320–1440px.
- Desktop and mobile screenshots were inspected. Public-source and fallback labels, demo identity, virtual balances, controls, chart and mobile navigation were visible. Existing graphite themes and interface conventions were preserved. CSP and data minimization followed Modern Web Guidance.

## Evidence and limits

Browser reports are generated in `artifacts/browser-checks.json`; the publication manifest with hashes is `artifacts/public-manifest.json`. Public screenshots are `docs/demo-desktop.png` and `docs/demo-mobile.png`.

The machine's antivirus injected its own Kaspersky script request into local HTTP pages. The test recorded that known host separately and blocked it in the test browser; all remaining application requests were checked. No antivirus or system security settings were changed.

Tests are isolated simulations, not exchange execution tests. Physical phone hardware, all browser engines, external penetration testing and production hosting were not tested. No public deployment, repository creation, commit or push was performed. Hosting limits and regional market-data availability remain deployment checks. The user can try the prepared version locally first.
