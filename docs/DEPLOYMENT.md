# DOMS Terminal deployment

Demo: https://dominik-vojtisek.pages.dev/terminal/

Source: https://github.com/Vrojmisek/doms-terminal

The existing portfolio Cloudflare Pages project includes an allowlisted copy under `apps/doms-terminal/`. Its build runs `scripts/build-terminal.mjs`, builds Vite with base `/terminal/`, copies static output to `dist/terminal/` and routes `/terminal/api/*` to Pages Functions. The function imports only `worker/public-api.mjs`. No private terminal code, runtime or credentials are deployed.

DOMS is the second portfolio project, immediately after n8n, in Czech and English. Its project card and hero preview link directly to the demo and public repository. Screenshots show real trade[XYZ] equity-perpetual candles from Hyperliquid and a virtual position. The app opens with a welcome/tutorial dialog and a prominent DEMO badge.

For updates: validate the public project, synchronize its explicit publication allowlist into the portfolio mirror, remove obsolete mirrored files, build and test the portfolio, then commit/push each repository separately. Portfolio main triggers the existing Pages deployment. Do not copy the private NewsTerminal folder or installed desktop app.

Local run: `npm ci`, `npm run build`, `npm start` at http://127.0.0.1:5188. The standalone Worker is an optional alternative host.

After deployment check the real page/assets, welcome dialog, active portfolio links, stock symbols, GET-only API, independent virtual accounts, trades/closes and mobile layout. Hyperliquid supplies public prices/candles, with no generated fallback. RSS supplies real macro headlines; fictional company scenarios continue every minute even if RSS fails. Verify quote-outage pauses and recovery, editable virtual leverage, and at least ten minutes of news arrivals. No paid subscription or exchange credentials are required. Hosting quotas remain provider constraints.
