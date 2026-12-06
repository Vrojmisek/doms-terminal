import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CircleHelp, X, ArrowRight } from 'lucide-react';
import { useUi } from '../store.js';

export function HelpButton() {
  return <button className="icon-button" aria-label="Představení a návod" title="Představení a návod" onClick={() => useUi.getState().setWelcomeOpen(true)}><CircleHelp size={18} /></button>;
}
export function WelcomeDialog() {
  const open = useUi((s) => s.welcomeOpen);
  const setOpen = useUi((s) => s.setWelcomeOpen);
  return <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay" />
    <Dialog.Content className="welcome-dialog" onCloseAutoFocus={(event) => { event.preventDefault(); document.querySelector('.chart-head button, .m-top button')?.focus(); }}>
      <header className="welcome-heading"><span className="demo-badge">DEMO</span><Dialog.Title>Vítej v DOMS Terminalu</Dialog.Title><Dialog.Close asChild><button className="icon-button" aria-label="Zavřít představení"><X size={20} /></button></Dialog.Close></header>
      <div className="welcome-body">
        <Dialog.Description className="welcome-lead">Jsem Dominik Vojtíšek. Vytvořil jsem pracovní prostor, který propojuje zprávy, cenové grafy a správu pozic. Tady si ho můžeš bez registrace vyzkoušet na akciích.</Dialog.Description>
        <p className="welcome-account"><strong>Začínáš s 10 000 virtuálními USD.</strong> Ceny akcií jsou simulované. Nejsi připojený k burze a žádné skutečné peníze ani obchodní příkazy se nepoužívají.</p>
        <h2>Co vyzkoušet během dvou minut</h2>
        <ol className="welcome-steps">
          <li><strong>Od zprávy ke grafu.</strong> Klikni na AAPL, MSFT nebo NVDA pod zprávou. Zobrazí se příslušný svíčkový graf. Další akcie vybereš přes Ctrl+K.</li>
          <li><strong>Otevři virtuální pozici.</strong> Zkus Long za 250 USD. V grafu i panelu Pozice uvidíš vstup, velikost a průběžný výsledek. Short ukazuje opačný směr obchodu.</li>
          <li><strong>Vyzkoušej správu.</strong> Pravým tlačítkem v grafu nastav stop loss nebo cenový alert. Zavři 50 % pozice a podívej se do Historie. Můžeš také přepnout na více grafů nebo změřit procentní pohyb pravítkem.</li>
        </ol>
        <h2>Jak projekt vznikal a co jsem přidal</h2>
        <p>Začal jsem potřebou mít zprávu, její dopad v grafu a ovládání pozice na jednom místě. S pomocí Codexu a Clauda jsem postupně rozšiřoval a ověřoval rozhraní: rychlé obchody ze zpráv, výběr instrumentů, jeden až čtyři grafy, cenové pravítko, TP/SL včetně částečných stopů, historii a přehled výsledků.</p>
        <p>Rozhraní používá React, Vite, Zustand, Radix UI a TradingView Lightweight Charts. Soukromá verze má také desktopovou aplikaci v Electronu. Pro portfolio jsem oddělil veřejný simulátor od soukromých integrací, aby si aplikaci mohl vyzkoušet kdokoliv bez mých klíčů nebo účtu.</p>
        <details><summary>Jaká data a omezení demo má</summary><p>Skutečné makrotitulky načítá z veřejného RSS Federal Reserve Board. Firemní scénáře jsou označené „UKÁZKA · FIKTIVNÍ“. Akciové ceny a svíčky jsou generované pro demonstraci, nejde o živé kotace. Obchody se vyplňují za zobrazenou cenu, s modelovým poplatkem 0,055 % na každé straně a bez páky. Nejde o přesný model brokera. Účet je samostatný pro každou kartu a po obnovení stránky se smaže; v nastavení ho můžeš resetovat.</p></details>
      </div>
      <footer className="welcome-footer"><a href="https://dominik-vojtisek.pages.dev/#projekty">Zpět na portfolio</a><button className="welcome-start" onClick={() => setOpen(false)}>Spustit akciové demo <ArrowRight size={17} /></button></footer>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
