// Fixed equity-perpetual instrument allowlist. Market data is supplied by Hyperliquid.
export const MARKETS = [
  ['AAPL', 'Apple'], ['MSFT', 'Microsoft'], ['NVDA', 'NVIDIA'],
  ['AMZN', 'Amazon'], ['GOOGL', 'Alphabet'], ['META', 'Meta'],
  ['TSLA', 'Tesla'], ['IBM', 'IBM'], ['SP500', 'S&P 500', 'index', '0.1'],
].map(([symbol, name, symbolType = 'equity', tickSize = '0.01']) => ({ symbol, base: symbol, name, exchangeSymbol:'xyz:'+symbol, quote:'USD', tickSize, qtyStep:'0.00000001', minQty:'0.00000001', minNotional:1, symbolType }));
export const INTERVAL_SECONDS = { 1: 60, 5: 300, 15: 900, 60: 3600, 240: 14400, D: 86400 };
export const SCENARIOS = [
  ['AAPL','MarketWire','Apple rozšiřuje nabídku služeb pro firemní zákazníky','Nový balíček propojuje správu zařízení, zabezpečení a podporu. Investoři sledují, zda předplatné zvýší opakované příjmy.'],
  ['MSFT','Tech Desk','Microsoft představil nový model AI pro podnikové aplikace','Model má zrychlit práci s dokumenty a analytikou v cloudu. Klíčové bude tempo nasazení u velkých zákazníků a náklady na výpočetní kapacitu.'],
  ['NVDA','Earnings Brief','NVIDIA překonala odhady tržeb, zvyšuje výhled datových center','V tomto výsledkovém scénáři roste poptávka po AI akcelerátorech rychleji, než čekali analytici. Vedení zároveň upozorňuje na náklady spojené s novou generací čipů.'],
  ['AMZN','Retail Monitor','Amazon rozšiřuje síť automatizovaných logistických center','Nová centra mají zkrátit doručení a snížit náklady na objednávku. Trh porovnává očekávané úspory s vyššími kapitálovými výdaji.'],
  ['GOOGL','Tech Desk','Alphabet uvádí nové AI nástroje pro inzerenty','Nové funkce automatizují přípravu kampaní a měření výsledků. Pozornost se soustředí na výnosy z reklamy a cenovou konkurenci.'],
  ['META','Street Pulse','Meta zvyšuje plán investic do datových center','Společnost počítá s vyššími výdaji na AI infrastrukturu. Investoři zvažují přínos nových produktů proti tlaku na krátkodobou marži.'],
  ['TSLA','Auto Bulletin','Tesla zahajuje dodávky modernizované modelové řady','Dodávky mají postupně nabíhat na hlavních trzích. Pro další výhled budou podstatné výrobní náklady, čekací doby a vývoj cen.'],
  ['IBM','Enterprise Journal','IBM získala víceletý kontrakt na hybridní cloud','Projekt spojuje cloudové služby, automatizaci a podporu podnikových systémů. Analytici sledují příspěvek nových smluv k růstu opakovaných příjmů.'],
  ['NVDA','Chip Monitor','Dodavatelé hlásí kratší čekací doby na AI servery','Zlepšení dodávek může urychlit instalace v datových centrech. Otázkou zůstává, jak se vyšší dostupnost promítne do cen a marží.'],
  ['MSFT','Earnings Brief','Microsoft vykázal silnější růst cloudu, než čekal trh','Výsledkový scénář počítá s růstem velkých podnikových zakázek. Vedení upozorňuje, že investice do AI zůstanou v dalších čtvrtletích vysoké.'],
  ['AAPL','Consumer Desk','Předobjednávky nového zařízení Apple předčily interní plán','Vyšší zájem přichází zejména od stávajících zákazníků. Investoři hledají potvrzení, že poptávka vydrží i po úvodním uvedení.'],
  ['AMZN','Cloud Monitor','AWS představilo úspornější výpočetní instance pro AI','Nová nabídka má snížit náklady zákazníků při provozu modelů. Trh sleduje její dopad na využití kapacity i provozní zisk cloudové divize.'],
  ['GOOGL','Policy Watch','Regulátor požaduje další podklady k reklamním službám Alphabetu','Správní řízení se v tomto scénáři posouvá do další fáze. Samotná žádost nepředstavuje konečné rozhodnutí ani oznámení sankce.'],
  ['META','Ad Market Brief','Meta testuje nové reklamní formáty v krátkých videích','Pilotní program má rozšířit nabídku pro obchodníky. Důležité budou reakce uživatelů, návratnost kampaní a tempo širšího zavádění.'],
  ['TSLA','Auto Bulletin','Tesla upravuje ceník vybraných modelů na evropském trhu','Cenové změny mají podpořit dostupnost vozů. Investoři posuzují jejich vliv na počet objednávek a automobilovou marži.'],
  ['IBM','Enterprise Journal','IBM rozšiřuje partnerství v oblasti podnikové automatizace','Společné řešení se zaměřuje na zpracování dokumentů a provoz IT. Trh bude sledovat, zda partnerství přinese nové služby a navazující zakázky.'],
];
export function scenario(index, prices, time=Date.now()) {
  const [symbol, source, title, body] = SCENARIOS[index % SCENARIOS.length];
  return { id:'scenario-'+crypto.randomUUID(), time, receivedAt:time, title, body, source:source+' · FIKTIVNÍ', fictional:true, symbols:[symbol], highlights:[], prices:{[symbol]:prices[symbol]?.[0]} };
}
export function parseNews(xml, prices) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Nepodporovaný RSS formát.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Neplatný RSS formát.');
  return [...doc.querySelectorAll('item')].slice(0, 20).flatMap((node) => {
    const title = node.querySelector('title')?.textContent?.trim().slice(0, 500);
    const link = node.querySelector('link')?.textContent?.trim();
    const time = Date.parse(node.querySelector('pubDate')?.textContent);
    let url; try { url = new URL(link); } catch { return []; }
    if (!title || !Number.isFinite(time) || url.protocol !== 'https:' || url.hostname !== 'www.federalreserve.gov' || url.username || url.password) return [];
    return [{ id: 'fed-' + link, title, link, time, receivedAt: time, body: 'Skutečná makrozpráva Federal Reserve Board. AAPL a MSFT jsou zde ukázkové nástroje, nikoli akcie zmíněné ve zdroji.', source: 'Federal Reserve Board · RSS', symbols: ['AAPL', 'MSFT'], highlights: [], prices: { AAPL: prices.AAPL?.[0], MSFT: prices.MSFT?.[0] } }];
  });
}
