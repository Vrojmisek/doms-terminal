# DOMS Terminal — veřejné akciové demo

- Demo: https://dominik-vojtisek.pages.dev/terminal/
- Zdrojový kód: https://github.com/Vrojmisek/doms-terminal
- Portfolio: https://dominik-vojtisek.pages.dev/#projekty

Rozhraní vychází z originálního NewsTerminalu. Výrazné označení DEMO zůstává viditelné; při otevření se objeví uvítací okno s představením, návodem a popisem vzniku projektu. Znovu ho otevře otazník v horní liště.

Demo nabízí osm akcií včetně Apple, Microsoft a NVIDIA a indexový kontrakt S&P 500, svíčkové grafy a vlastní virtuálních 10 000 USD v každé kartě. Ceny, svíčky a objem pocházejí z veřejného trhu akciových perpetual kontraktů trade[XYZ] na Hyperliquid; nejsou generované ani přímými kotacemi Nasdaqu. Kotace se obnovují přibližně po 5 s, svíčky po 10 s. Při výpadku čerstvých cen se virtuální příkazy pozastaví. Páka je volitelná 1× až 10× v místním modelu. Skutečné makrotitulky načítá RSS Federal Reserve Board, firemní příklady i jejich redakce jsou označené jako fiktivní. Nový promíchaný scénář přichází každou minutu v opakujících se cyklech bez časového konce. Příkazy zůstávají v paměti prohlížeče; soukromé klíče, skutečný účet ani placený feed zde nejsou. Reset je v Nastavení → Účty; obnovení stránky účet také smaže.

Verze z 15. 12. 2026 přebírá z terminálu 0.4.0 a 0.4.1 přepínání češtiny a angličtiny (tlačítko EN / CS v horní liště, v uvítacím okně a v Nastavení, klíč `doms-language` v `localStorage`) a přepínání časové zóny grafů Praha / UTC (hodiny vpravo dole a Nastavení → Vzhled → Čas na grafech, klíč `doms-chart-time-zone`). Osy i čas pod kurzorem se mění živě na všech grafech, ve watchlistu, v Relativní síle, náhledech zpráv i v obchodním deníku bez znovunačtení grafů; Praha řídí letní a zimní čas podle konkrétní svíčky. Původní titulky zpráv a soukromé poznámky se nepřekládají.

Verze z 14. 12. 2026 přebírá z terminálu 0.3.0 skupiny titulků na svíčkách, správu pozice přes vstupní štítek, BE a BE+, náhled zbytku pozice, rychlé částky pro limitní vstup, volitelné efekty a varování při poklesu z denního maxima. Obchodní deník pod PnL sleduje jednotlivé výstupy, změny SL/TP a vlastní hodnocení plánu. Poznámky zůstanou jen v otevřené kartě do obnovení nebo resetu. Místní souhrn nepoužívá externí AI.

Synchronizace s ostrou verzí 0.1.44 (10. 12. 2026) přidala: přetahování čar TP/SL a limitů (dvojklik ruší), dnešní výsledek v horní liště a hlídač disciplíny, stav posledního příkazu ve stavové liště, náladu trhu z akcií, watchlist s vlastním intervalem v každém minigrafu, zoomem a výměnou akcie psaním, zvuky upozornění a graf relativní síly „Síla“ (Mag 7, gainers, losers, objem, vlastní koš; srovnání s S&P 500; samostatné okno). Grafy načítají až 2 000 svíček a při posunu doleva dotahují starší historii. Všechno zůstává virtuální a v prohlížeči.

Portfolio má pořadí n8n → DOMS Terminal → REKTPLEB; Wake Alerts byl z prezentace odstraněn. Aplikace se publikuje na stávajícím hostingu v cestě /terminal/. Soukromá desktopová aplikace zůstává oddělená. Podrobnosti: SECURITY.md, docs/DEPLOYMENT.md a docs/VALIDATION.md.
