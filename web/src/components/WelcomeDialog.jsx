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
        <p className="welcome-account"><strong>Začínáš s 10 000 virtuálními USD.</strong> Grafy a ceny jsou skutečné z Hyperliquid · trade[XYZ], pro kontrakty navázané na akcie. Obchodování je pouze virtuální, bez připojeného účtu nebo skutečných příkazů.</p>
        <h2>Co vyzkoušet během dvou minut</h2>
        <ol className="welcome-steps">
          <li><strong>Od zprávy ke grafu.</strong> Každou minutu přijde nový fiktivní scénář od některé z ukázkových redakcí. Klikni na AAPL, MSFT nebo NVDA pod zprávou. Další akcie vybereš přes Ctrl+K. Graf začíná na 15 minutách pro širší kontext; interval můžeš změnit.</li>
          <li><strong>Otevři virtuální pozici.</strong> Zkus Long za 250 USD. V grafu i panelu Pozice uvidíš vstup, velikost a průběžný výsledek. Short ukazuje opačný směr obchodu. Nahoře vyzkoušej páku 1× až 10×: mění virtuální požadovanou marži, částka příkazu zůstává stejná.</li>
          <li><strong>Vyzkoušej správu.</strong> Pravým tlačítkem v grafu nastav stop loss nebo cenový alert. Zavři 50 % pozice a podívej se do Historie. Můžeš také přepnout na více grafů nebo změřit procentní pohyb pravítkem.</li>
        </ol>
        <h2>Jak projekt vznikal a co jsem přidal</h2>
        <p>Začal jsem potřebou mít zprávu, její dopad v grafu a ovládání pozice na jednom místě. S pomocí Codexu a Clauda jsem postupně rozšiřoval a ověřoval rozhraní: rychlé obchody ze zpráv, výběr instrumentů, jeden až čtyři grafy, cenové pravítko, TP/SL včetně částečných stopů, historii a přehled výsledků.</p>
        <p>Rozhraní používá React, Vite, Zustand, Radix UI a TradingView Lightweight Charts. Soukromá verze má také desktopovou aplikaci v Electronu. Pro portfolio jsem oddělil veřejný simulátor od soukromých integrací, aby si aplikaci mohl vyzkoušet kdokoliv bez mých klíčů nebo účtu.</p>
        <details><summary>Jaká data a omezení demo má</summary><p>Ceny jsou mark price akciových perpetual kontraktů trade[XYZ] na Hyperliquid; svíčky a objem pocházejí ze skutečných obchodů na tomto trhu. Nejde o přímé kotace Nasdaqu ani vlastnictví akcií. Kotace se obnovují přibližně po 5 sekundách, svíčky po 10 sekundách; při výpadku čerstvých cen se obchodování pozastaví. Firemní zprávy i jejich redakce jsou fiktivní, jasně označené a přicházejí každou minutu v promíchaných cyklech bez časového konce. Nemění skutečné ceny. Nejde o zprávy Bloombergu ani Yahoo. Navíc se načítají skutečné makrotitulky z RSS Federal Reserve Board. Obchody se vyplňují za zobrazenou mark price s modelovým poplatkem 0,055 % na každé straně. Páka, marže a likvidace jsou zjednodušený místní model; nejde o přesný model burzy. Účet je samostatný pro každou kartu a po obnovení stránky se smaže; v nastavení ho můžeš resetovat. Karta na pozadí může být prohlížečem zpomalena.</p></details>
      </div>
      <footer className="welcome-footer"><a href="https://dominik-vojtisek.pages.dev/#projekty">Zpět na portfolio</a><button className="welcome-start" onClick={() => setOpen(false)}>Spustit akciové demo <ArrowRight size={17} /></button></footer>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
