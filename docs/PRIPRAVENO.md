# DOMS Terminal — veřejná verze

- Demo: https://dominik-vojtisek.pages.dev/terminal/
- Zdrojový kód: https://github.com/Vrojmisek/doms-terminal
- Portfolio: https://dominik-vojtisek.pages.dev/#projekty

Rozhraní vychází přímo z originálního NewsTerminalu. Velký doplňkový horní blok byl odstraněn; zůstává malé označení DEMO. Reset virtuálního účtu a výběr cenového zdroje jsou v Nastavení → Účty a připojení. Screenshot ukazuje normální svíčkový graf z veřejných dat.

Každá karta má vlastní virtuálních 10 000 USDT. Obchodní příkazy zůstávají v paměti prohlížeče, nejsou připojené soukromé klíče ani burzovní účet. Skutečné titulky jsou z RSS Federal Reserve Board; fiktivní příklady jsou označené. Při nedostupnosti veřejných cen se zobrazí označená ukázková data s reálnými tvary historických svíček.

Veřejná aplikace je součástí stávajícího hostingu portfolia na cestě `/terminal/`. Soukromá desktopová aplikace a její runtime se nemění. Podrobnosti viz `SECURITY.md`, `docs/DEPLOYMENT.md` a `docs/VALIDATION.md`.
