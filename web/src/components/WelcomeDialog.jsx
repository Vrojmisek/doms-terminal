import { tr } from '../i18n.js';
import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CircleHelp, X, ArrowRight } from 'lucide-react';
import { useUi } from '../store.js';
import { LanguageSwitch } from './LanguageSwitch.jsx';

export function HelpButton() {
  return <button className="icon-button" aria-label={tr("Představení a návod")} title={tr("Představení a návod")} onClick={() => useUi.getState().setWelcomeOpen(true)}><CircleHelp size={18} /></button>;
}
export function WelcomeDialog() {
  const open = useUi((s) => s.welcomeOpen);
  const setOpen = useUi((s) => s.setWelcomeOpen);
  return <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay" />
    <Dialog.Content className="welcome-dialog" onCloseAutoFocus={(event) => { event.preventDefault(); document.querySelector('.chart-head button, .m-top button')?.focus(); }}>
      <header className="welcome-heading">
        <span className="demo-badge">DEMO</span>
        <Dialog.Title>{tr("Vítej v DOMS Terminalu")}</Dialog.Title>
        <LanguageSwitch />
        <Dialog.Close asChild><button className="icon-button" aria-label={tr("Zavřít představení")}><X size={20} /></button></Dialog.Close>
      </header>
      <div className="welcome-body">
        <Dialog.Description className="welcome-lead">{tr("Jsem Dominik Vojtíšek. Vytvořil jsem pracovní prostor, který propojuje zprávy, cenové grafy a správu pozic. Tady si ho můžeš bez registrace vyzkoušet na akciích.")}</Dialog.Description>
        <p className="welcome-account"><strong>{tr("Začínáš s 10 000 virtuálními USD.")}</strong> {tr("Grafy a ceny jsou skutečné z Hyperliquid · trade[XYZ], pro kontrakty navázané na akcie. Obchodování je pouze virtuální, bez připojeného účtu nebo skutečných příkazů.")}</p>
        <h2>{tr("Co vyzkoušet během dvou minut")}</h2>
        <ol className="welcome-steps">
          <li><strong>{tr("Od zprávy ke grafu.")}</strong> {tr("Každou minutu přijde nový fiktivní scénář. Najeď na ticker pod zprávou pro minutový náhled nebo klikni a otevři hlavní graf. Žlutá tečka nad svíčkou ukáže titulky. Kliknutím se vrátíš ke zprávě.")}</li>
          <li><strong>{tr("Otevři virtuální pozici.")}</strong> {tr("Zkus Long za 250 USD přímo u zprávy nebo nad grafem. Podrž Ctrl a klikni do grafu pro čekající limit na vybrané ceně. Páka 1× až 10× mění požadovanou virtuální marži.")}</li>
          <li><strong>{tr("Vyzkoušej správu.")}</strong> {tr("Pravým tlačítkem v grafu nastav take profit pro 50 % pozice. Kliknutím na vstupní štítek pozici částečně zavřeš nebo v zisku posuneš stop loss na vstup (BE).")}</li>
          <li><strong>{tr("Projdi si výstup.")}</strong> {tr("V PnL → Otevřít přehled → Obchodní deník uvidíš graf a změny SL/TP. Ohodnoť svůj plán a přidej poznámku. Deník platí jen do obnovení stránky.")}</li>
          <li><strong>{tr("Sleduj víc akcií.")}</strong> {tr("Hvězdička u tickeru přidá akcii do watchlistu. Každý minigraf má vlastní interval a psaním přes graf akcii vyměníš. Když cena a objem splní zvolenou citlivost, objeví se upozornění ve zprávách.")}</li>
          <li><strong>{tr("Porovnej sílu trhu.")}</strong> {tr("Tlačítko")} <em>{tr("Síla")}</em> {tr("vykreslí akcie od stejného startu v procentech. Přepínač")} <em>vs S&amp;P 500</em> {tr("ukáže, která akcie překonává index.")}</li>
          <li><strong>{tr("Přepni jazyk i čas grafů.")}</strong> {tr("Vpravo nahoře přepneš češtinu a angličtinu, vpravo dole u hodin čas na grafech mezi Prahou a UTC bez znovunačtení grafů.")}</li>
        </ol>
        <h2>{tr("Jak projekt vznikal a co jsem přidal")}</h2>
        <p>{tr("Začal jsem potřebou mít zprávu, její dopad v grafu a ovládání pozice na jednom místě. S pomocí Codexu a Clauda jsem přidal rychlé obchody ze zpráv, jeden až čtyři grafy, watchlist s upozorněními, graf relativní síly, cenové pravítko, částečné TP/SL s přetahováním čar, denní hlídač disciplíny a přehled PnL podle původu obchodu.")}</p>
        <p>{tr("Rozhraní používá React, Vite, Zustand, Radix UI a TradingView Lightweight Charts. Soukromá verze má také desktopovou aplikaci v Electronu. Pro portfolio jsem oddělil veřejný simulátor od soukromých integrací, aby si aplikaci mohl vyzkoušet kdokoliv bez mých klíčů nebo účtu.")}</p>
        <details><summary>{tr("Jaká data a omezení demo má")}</summary><p>{tr("Ceny, svíčky, objem a hodinový funding pocházejí z trhu akciových perpetual kontraktů trade[XYZ] na Hyperliquidu. Kotace se obnovují přibližně po 5 sekundách a svíčky po 10 sekundách. Při stáří ceny přes 10 sekund se obchodování pozastaví. V Nastavení → Obchodování si můžeš zapnout upozornění na pokles z denního zisku a zadat odhad poplatku pro BE+. Firemní scénáře jsou označené jako fiktivní a doplňují skutečné makrotitulky z RSS Federal Reserve Board. Příkazy se vyplňují za aktuální mark price při splnění podmínek, s modelovým poplatkem 0,055 % na každé straně. Model počítá virtuální páku, marži a likvidaci. Funding je informativní. Virtuální účet je samostatný pro každou kartu a po obnovení stránky se smaže. Karta na pozadí může být prohlížečem zpomalena.")}</p></details>
      </div>
      <footer className="welcome-footer"><a href="https://dominik-vojtisek.pages.dev/#projekty">{tr("Zpět na portfolio")}</a><button className="welcome-start" onClick={() => setOpen(false)}>{tr("Spustit akciové demo")} <ArrowRight size={17} /></button></footer>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
