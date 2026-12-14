# Public demo security model

This public edition contains no private exchange adapter, account authentication, paid news feed, SSH process or connection to the owner's terminal. The boundary is structural, not a hidden button or environment setting.

## Data flow

Browser order → local PaperAccount → positions and wallet in this tab's memory. **No order request is sent over the network.** Each page instance owns an independent account; one visitor cannot change another visitor's account through this app. Reloading clears it. Journal entries, plan ratings and notes live only in the same tab. The journal filters a fixed public candle window locally. Notes are excluded from JSON exports and there is no remote journal or AI service.

The browser reads real public Hyperliquid market data through three read-only routes:

- GET `/api/tickers` → allowlisted equity-perpetual mark prices and published funding rates, marked `live-equity-perps`.
- GET `/api/kline?symbol=…&interval=…` → up to 2,000 actual trade candles, with allowlisted stock/index contracts and intervals. Exactly one optional bounded parameter is accepted: `end=<unix seconds>` for one older page of up to 1,000 candles, or `recent=1`, `recent=watch` or `recent=first` for the last 3, 240 or 1,000 candles. If a candle refresh fails, the Worker may serve its last real response for up to 5 minutes; quotes are never served stale.
- GET `/api/news` → one fixed Federal Reserve Board RSS feed.

Every other API path, arbitrary URL parameter and non-GET method is rejected before any external request. The two market routes use POST only to the fixed https://api.hyperliquid.xyz/info URL, with server-constructed metaAndAssetCtxs or candleSnapshot bodies. The dex is fixed to xyz; no visitor-supplied request body, wallet/user field, signer, order type or action endpoint is accepted. A short in-memory cache shares public responses without renewing their original quote time. Incoming headers, cookies, body and environment variables are never forwarded. Redirects are rejected; response size and request time are bounded. RSS does not insert HTML and only allows HTTPS source links on the Board's domain.

Production response headers restrict scripts, fonts and network connections to the same origin. CSP blocks framing and object embeds. Inline styles support the existing chart, Radix and resize components; inline scripts are blocked. Fonts and libraries are bundled locally. No remote scripts, analytics or embedded exchange panels are included.

## Limits and publishing

- This virtual account has no financial value. Visitors can edit their own local simulation with developer tools.
- No registration, wallet connection, deposits, withdrawals or credential input exists. UI preferences and annotations may be stored locally; clear site data to remove them.
- The model checks public quote age before a trade and pauses after 10 seconds without fresh data. It does not substitute generated prices. Browser background throttling can delay stops and alerts.
- Hosting and public data providers may log ordinary service requests. Trades are not uploaded.
- Chart limits, partial take profits and stop losses run in the same local account. The watchlist, relative-strength view and market mood read existing public candles and quotes using the same endpoints; drag-to-move limits, discipline reminders and order feedback stay in the tab. PnL export downloads a local JSON file of virtual trades and their news attribution without an upload.
- Allowlist scans and browser tests do not constitute a penetration test or external certification.
- Do not add a generic proxy, real trading SDK, private backend URL or secrets without reviewing this boundary again.

Publish only the explicit allowlist in `scripts/public-files.mjs` using `npm run package:public`. Never publish the original private application folder or desktop runtime. This preparation did not read or distribute existing private keys. If an unrelated leak is discovered, revoke affected credentials with the provider.
