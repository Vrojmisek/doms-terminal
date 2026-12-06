# Public demo security model

The main boundary is structural: this public edition has no private exchange adapter, account authentication, paid news feed, SSH process or connection to the owner's terminal. Hiding buttons or relying on a `demo` environment variable is not the security boundary.

## Data flow

Browser order → local PaperAccount → local positions and wallet. **No order request is sent over the network.** Each page instance owns its account. Visitors cannot mutate another visitor's account through this application.

Browser data GET → same-origin Worker → fixed public data URL. The complete allowlist is:

- `/api/tickers` → public linear market tickers, filtered to eight supported symbols.
- `/api/kline?symbol=…&interval=…` → public candle history with allowlisted symbols and intervals, fixed limit 240.
- `/api/news` → one fixed Federal Reserve Board RSS feed.

Every other API path, arbitrary URL parameter and non-GET method is rejected before fetching upstream. Incoming headers, cookies, body and environment variables are never forwarded. Redirects are rejected. Upstream requests are bounded by time and response size. RSS does not insert HTML and only allows HTTPS source links on the Board's domain.

Static production responses restrict scripts, fonts and network connections to the same origin. CSP blocks framing and object embeds. Inline styles are allowed for the existing chart, Radix and resize components; inline scripts are not allowed. The code bundles fonts and libraries locally. No third-party analytics, avatars, remote scripts or embedded exchange panels are used. “O demu” and the desktop footer contain attribution links, which load only if followed.

## Operational limits

- The virtual account is intentionally editable by someone with their own browser developer tools. It has no financial value, trust ranking or shared leaderboard.
- State resets on reload; no account persistence, wallet connection, deposits or withdrawals exist.
- Stale public prices disable trading after 15 seconds; background timer throttling can delay the visible status, while an action also checks quote age before execution.
- Local storage can contain UI choices and chart annotations. Clear site data to remove them.
- Hosting and data providers can log normal service requests. This project has no application analytics or trade upload.
- Publication checks and isolated browser tests are not a penetration test. Hosting configuration, limits, HTTPS, domain and production behaviour must be checked after deployment.
- Do not add a generic proxy, credential input, real trading SDK, private backend URL or secrets to this project. Those would change its security model and require a new review.

## Publishing

Use the explicit allowlist in `scripts/public-files.mjs` via `npm run package:public`. Publish this public folder only. Never publish the original private application directory or desktop runtime. No rotation of existing keys is required by this preparation alone: it did not read or publish them. If a separate leak is discovered, revoke affected credentials through the provider.
