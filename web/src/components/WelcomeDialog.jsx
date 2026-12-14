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
          <li><strong>Od zprávy ke grafu.</strong> Každou minutu přijde nový fiktivní scénář. Najeď na ticker pod zprávou pro minutový náhled nebo klikni a otevři hlavní graf. Žlutá tečka nad svíčkou ukáže titulky. Kliknutím se vrátíš ke zprávě.</li>
          <li><strong>Otevři virtuální pozici.</strong> Zkus Long za 250 USD přímo u zprávy nebo nad grafem. Podrž Ctrl a klikni do grafu pro čekající limit na vybrané ceně. Páka 1× až 10× mění požadovanou virtuální marži.</li>
          <li><strong>Vyzkoušej správu.</strong> Pravým tlačítkem v grafu nastav take profit pro 50 % pozice. Kliknutím na vstupní štítek pozici částečně zavřeš nebo v zisku posuneš stop loss na vstup (BE).</li>
          <li><strong>Projdi si výstup.</strong> V PnL → Otevřít přehled → Obchodní deník uvidíš graf a změny SL/TP. Ohodnoť svůj plán a přidej poznámku. Deník platí jen do obnovení stránky.</li>
          <li><strong>Sleduj víc akcií.</strong> Hvězdička u tickeru přidá akcii do watchlistu. Každý minigraf má vlastní interval a psaním přes graf akcii vyměníš. Když cena a objem splní zvolenou citlivost, objeví se upozornění ve zprávách.</li>
          <li><strong>Porovnej sílu trhu.</strong> Tlačítko <em>Síla</em> vykreslí akcie od stejného startu v procentech. Přepínač <em>vs S&amp;P 500</em> ukáže, která akcie překonává index.</li>
        </ol>
        <h2>Jak projekt vznikal a co jsem přidal</h2>
        <p>Začal jsem potřebou mít zprávu, její dopad v grafu a ovládání pozice na jednom místě. S pomocí Codexu a Clauda jsem přidal rychlé obchody ze zpráv, jeden až čtyři grafy, watchlist s upozorněními, graf relativní síly, cenové pravítko, částečné TP/SL s přetahováním čar, denní hlídač disciplíny a přehled PnL podle původu obchodu.</p>
        <p>Rozhraní používá React, Vite, Zustand, Radix UI a TradingView Lightweight Charts. Soukromá verze má také desktopovou aplikaci v Electronu. Pro portfolio jsem oddělil veřejný simulátor od soukromých integrací, aby si aplikaci mohl vyzkoušet kdokoliv bez mých klíčů nebo účtu.</p>
        <details><summary>Jaká data a omezení demo má</summary><p>Ceny, svíčky, objem a hodinový funding pocházejí z trhu akciových perpetual kontraktů trade[XYZ] na Hyperliquidu. Kotace se obnovují přibližně po 5 sekundách a svíčky po 10 sekundách. Při stáří ceny přes 10 sekund se obchodování pozastaví. V Nastavení → Obchodování si můžeš zapnout upozornění na pokles z denního zisku a zadat odhad poplatku pro BE+. Firemní scénáře jsou označené jako fiktivní a doplňují skutečné makrotitulky z RSS Federal Reserve Board. Příkazy se vyplňují za aktuální mark price při splnění podmínek, s modelovým poplatkem 0,055 % na každé straně. Model počítá virtuální páku, marži a likvidaci. Funding je informativní. Virtuální účet je samostatný pro každou kartu a po obnovení stránky se smaže. Karta na pozadí může být prohlížečem zpomalena.</p></details>
      </div>
      <footer className="welcome-footer"><a href="https://dominik-vojtisek.pages.dev/#projekty">Zpět na portfolio</a><button className="welcome-start" onClick={() => setOpen(false)}>Spustit akciové demo <ArrowRight size={17} /></button></footer>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
