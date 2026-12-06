# Licence text sources

Some installed production packages omit a licence file from their npm archive. Their package metadata declares MIT. The retained upstream texts were obtained on 2026-12-06:

- All `@radix-ui/*` primitives: https://github.com/radix-ui/primitives/blob/main/LICENSE (WorkOS).
- `fancy-canvas`: https://github.com/tradingview/fancy-canvas/blob/master/LICENSE (TradingView).
- `react-remove-scroll-bar`: https://github.com/theKashey/react-remove-scroll-bar/blob/master/LICENSE (Anton Korzunov).
- `react-resizable-panels`: https://github.com/bvaughn/react-resizable-panels/blob/main/LICENSE.md (Brian Vaughn).

Other licence texts are taken directly from installed production dependency archives and combined by `scripts/write-notices.mjs`. The Lightweight Charts notice is from https://github.com/tradingview/lightweight-charts/blob/v4.2.3/NOTICE. Project use of that library is unmodified; source edition/adaptor and interface changes belong to DOMS Terminal.
