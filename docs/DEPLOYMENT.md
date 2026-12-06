# DOMS Terminal deployment

Public app: https://dominik-vojtisek.pages.dev/terminal/

Public source: https://github.com/Vrojmisek/doms-terminal

The application reuses the portfolio's existing Cloudflare Pages project. The portfolio repository includes an allowlisted snapshot of this public source under `apps/doms-terminal/`. Its build runs `scripts/build-terminal.mjs`, builds with Vite base `/terminal/`, copies only the generated static output into `dist/terminal/`, and routes `/terminal/api/*` to Pages Functions. The function adapter imports this project's `worker/public-api.mjs`; it does not import any private terminal code or credentials.

Portfolio project links are active in Czech and English, both on the DOMS project card and in its hero preview. The screenshot is a direct capture of the public interface with normal market candlesticks and a virtual position.

For updates, validate this public source, synchronize its explicit allowlist into the portfolio's `apps/doms-terminal/`, run the portfolio build and tests, then push the reviewed changes to each repository separately. The existing portfolio `main` integration triggers Cloudflare Pages. Never copy the private NewsTerminal folder, installed EXE or runtime files.

The standalone local Node server still runs with `npm ci`, `npm run build`, `npm start` at http://127.0.0.1:5188. The standalone Worker configuration is an optional alternative host, not required for the portfolio deployment.

Post-deployment checks: real `/terminal/` page and asset URLs, active portfolio buttons, GET-only API, independent virtual accounts, trades and closes, mobile layout, and labelled fallback when a market data source is unavailable. The application requires no exchange credentials or paid subscriptions. Hosting limits and regional public-data restrictions remain provider constraints.
