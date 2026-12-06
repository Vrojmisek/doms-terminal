# Public demo security model

This public edition contains no private exchange adapter, account authentication, paid news feed, SSH process or connection to the owner's terminal. The boundary is structural, not a hidden button or environment setting.

## Data flow

Browser order → local PaperAccount → positions and wallet in this tab's memory. **No order request is sent over the network.** Each page instance owns an independent account; one visitor cannot change another visitor's account through this app. Reloading clears it.

Equity prices and candles are fictional and generated locally. The read-only API also exposes the generator for local/hosting checks:

- GET `/api/tickers` → generated prices for eight demo stocks, marked `simulated-equities`.
- GET `/api/kline?symbol=…&interval=…` → 240 generated candles, allowlisted stocks and intervals.
- GET `/api/news` → one fixed Federal Reserve Board RSS feed.

Every other API path, arbitrary URL parameter and non-GET method is rejected before any external request. Only RSS contacts an upstream service. Incoming headers, cookies, body and environment variables are never forwarded. Redirects are rejected; response size and request time are bounded. RSS does not insert HTML and only allows HTTPS source links on the Board's domain.

Production response headers restrict scripts, fonts and network connections to the same origin. CSP blocks framing and object embeds. Inline styles support the existing chart, Radix and resize components; inline scripts are blocked. Fonts and libraries are bundled locally. No remote scripts, analytics or embedded exchange panels are included.

## Limits and publishing

- This virtual account has no financial value. Visitors can edit their own local simulation with developer tools.
- No registration, wallet connection, deposits, withdrawals or credential input exists. UI preferences and annotations may be stored locally; clear site data to remove them.
- The model checks local quote age before a trade. Browser background throttling can delay stops and alerts.
- Hosting and the RSS provider may log ordinary service requests. Trades are not uploaded.
- Allowlist scans and browser tests do not constitute a penetration test or external certification.
- Do not add a generic proxy, real trading SDK, private backend URL or secrets without reviewing this boundary again.

Publish only the explicit allowlist in `scripts/public-files.mjs` using `npm run package:public`. Never publish the original private application folder or desktop runtime. This preparation did not read or distribute existing private keys. If an unrelated leak is discovered, revoke affected credentials with the provider.
