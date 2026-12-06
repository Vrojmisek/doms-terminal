import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = process.env.DEMO_TEST_ORIGIN || 'http://127.0.0.1:5188';
const artifacts = new URL('../artifacts/', import.meta.url);
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined), headless: true });
const errors = [], requests = [], checks = [], environmentRequests = [];
const rss = `<rss><channel><item><title>Federal Reserve Board: fixture release</title><link>https://www.federalreserve.gov/newsevents/test.htm</link><pubDate>Sat, 05 Dec 2026 12:00:00 GMT</pubDate></item><item><title>Unsafe link</title><link>javascript:alert(1)</link><pubDate>Sat, 05 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>`;
async function prepare(context) {
  context.on('request', (r) => {
    // The local antivirus injects its own script into HTTP pages. Record it separately,
    // without the vendor's unique query identifier, and block it in this test context.
    if (new URL(r.url()).hostname === 'me.kis.v2.scr.kaspersky-labs.com') { environmentRequests.push('Kaspersky injected script (blocked)'); return; }
    requests.push({ url: r.url(), method: r.method(), headers: r.headers() });
  });
  await context.route('**://me.kis.v2.scr.kaspersky-labs.com/**', (route) => route.abort());
  await context.route('**/api/news', (route) => route.fulfill({ contentType: 'application/xml', body: rss }));
  await context.route('**/api/tickers', async route => {
    const at=await route.request().frame().evaluate(()=>Date.now());
    await route.fulfill({json:{mode:'live-equity-perps',source:'Hyperliquid · trade[XYZ]',at,prices:{AAPL:[225,1.1],MSFT:[450,.6],NVDA:[140,2],AMZN:[254,.2],GOOGL:[286,.8],META:[624,.9],TSLA:[414,1.2],IBM:[272,.3]}}});
  });
  await context.route('**/api/kline?**', async route => {
    const now=await route.request().frame().evaluate(()=>Date.now());
    const symbol=new URL(route.request().url()).searchParams.get('symbol');
    const price={AAPL:225,MSFT:450,NVDA:140,AMZN:254,GOOGL:286,META:624,TSLA:414,IBM:272}[symbol];
    const end=Math.floor(now/900000)*900;
    await route.fulfill({json:[{time:end-1800,open:price-2,high:price+1,low:price-3,close:price-1,volume:120},{time:end-900,open:price-1,high:price+2,low:price-2,close:price+1,volume:200},{time:end,open:price+1,high:price+2,low:price-1,close:price,volume:80}]});
  });
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)));
}
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' });
  context.setDefaultTimeout(8000);
  await prepare(context);
  const page = await context.newPage();
  await page.clock.install({time:new Date()});
  await page.goto(origin + '/');
  await expect(page.getByRole('dialog', {name:'Vítej v DOMS Terminalu'})).toBeVisible();
  await page.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(page.getByText('Hyperliquid · živě', { exact: true })).toBeVisible();
  await expect(page.locator('.demo-bar')).toHaveCount(0);
  assert.equal((await page.locator('.topbar').boundingBox()).y, 0);
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.getByText('Federal Reserve Board: fixture release', { exact: true })).toBeVisible();
  await expect(page.getByText('Unsafe link', { exact: true })).toHaveCount(0);
  await expect(page.locator('.wallet')).toContainText('$10,000.00');
  await page.getByRole('combobox',{name:'Virtuální páka'}).selectOption('5');
  await page.getByRole('button', { name: 'Long AAPL za 250 USD', exact: true }).first().click();
  await expect(page.locator('.account tbody tr')).toHaveCount(1);
  await expect(page.locator('.account tbody')).toContainText('Long');
  await expect(page.locator('.account tbody')).toContainText('5×');
  checks.push('First simulated trade opens and updates the local wallet');
  // A second tab, in the same browser profile, must still have its own empty account.
  const second = await context.newPage();
  await second.goto(origin + '/');
  await second.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(second.locator('.wallet')).toContainText('$10,000.00');
  await expect(second.locator('.account tbody tr')).toHaveCount(0);
  checks.push('A second tab has a fresh independent 10,000 USD account');
  await second.close();
  await page.locator('.account').getByTitle('Zavřít 50 % trhem', { exact: true }).click();
  await page.locator('.account').getByTitle('Zavřít 100 % trhem', { exact: true }).click();
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  await page.getByRole('tab', { name: /Historie/ }).click();
  await expect(page.locator('.account tbody tr')).toHaveCount(2);
  checks.push('Partial and full close create local trade history');
  await page.getByRole('button', { name: 'Nastavení', exact: true }).click();
  await page.getByRole('button', { name: 'Obnovit účet', exact: true }).click();
  await page.getByRole('button', { name: 'Potvrdit reset účtu', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.wallet')).toContainText('$10,000.00');
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  await page.getByRole('tab', { name: /Pozice/ }).click();
  await page.getByRole('radio', { name: 'Čtyři grafy', exact: true }).click();
  await expect(page.locator('.chart-pane')).toHaveCount(4);
  await page.getByRole('button', { name: /Zvětšit graf/ }).first().click();
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Jeden graf', exact: true }).click();
  await page.getByRole('button', { name: 'Nastavení', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Pouze lokální simulace');
  await page.getByRole('tab', { name: 'Obchodování', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('0,055 %');
  await page.keyboard.press('Escape');
  checks.push('Layouts, maximize, reset and public settings work');
  await page.getByRole('button', { name: 'Short MSFT za 250 USD', exact: true }).first().click();
  await page.screenshot({ path: fileURLToPath(new URL('demo-desktop.png', artifacts)) });
  await page.getByRole('button', {name:'Představení a návod'}).click();
  await expect(page.getByRole('dialog')).toContainText('Jak projekt vznikal');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(page.locator('.wallet')).toContainText('$10,000.00');
  await expect(page.locator('.account tbody tr')).toHaveCount(0);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => /account|secret|key/i.test(k))), false);
  checks.push('Reload discards positions; account and credentials are not persisted');
  const firstHeadline=await page.locator('.news-title').first().innerText();
  const arrivals=[];
  let previous=firstHeadline;
  for (let minute=1;minute<=20;minute++) {
    await page.clock.fastForward(60000);
    let arrived='';
    await expect.poll(async()=>{arrived=await page.locator('.news-title').first().innerText();return arrived.trim().length>0 && arrived!==previous;}).toBe(true);
    previous=arrived;
    arrivals.push(previous);
    await expect(page.locator('.news-source').first()).toContainText('FIKTIVNÍ');
  }
  assert.ok(new Set(arrivals.slice(0,12)).size>=10, JSON.stringify({arrivals}));
  checks.push('A labelled fictional story arrives every minute for 20 minutes, with varied topics and repeating cycles');
  await page.route('**/api/tickers',route=>route.fulfill({status:503,json:{error:'fixture outage'}}));
  await page.clock.fastForward(21000);
  await expect(page.getByText('zastaralé · pauza',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Long AAPL za 250 USD',exact:true}).first()).toBeDisabled();
  assert.equal(await page.locator('.chart-price').first().innerText(),'225.00');
  await page.unroute('**/api/tickers');
  await page.clock.fastForward(6000);
  await expect(page.getByText('Hyperliquid · živě',{exact:true})).toBeVisible();
  checks.push('A public quote outage freezes trading without fabricated replacement prices; real-data recovery resumes it');
  const headers = (await page.request.get(origin)).headers();
  assert.ok(headers['content-security-policy'].includes("connect-src 'self'"));
  assert.ok(headers['content-security-policy'].includes("script-src 'self'"));
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  mobile.setDefaultTimeout(8000);
  await prepare(mobile);
  const phone = await mobile.newPage();
  await phone.goto(origin + '/');
  await expect(phone.getByRole('dialog')).toBeVisible();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'Welcome must fit the mobile viewport');
  await expect(phone.getByRole('button', {name:'Spustit akciové demo'})).toBeInViewport();
  await phone.getByRole('button', {name:'Spustit akciové demo'}).click();
  await expect(phone.getByRole('button',{name:'Long AAPL za 250 USD',exact:true}).first()).toBeEnabled();
  await phone.getByRole('button', { name: 'Long AAPL za 250 USD', exact: true }).first().click();
  await phone.screenshot({ path: fileURLToPath(new URL('demo-mobile.png', artifacts)) });
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  checks.push('Mobile viewport supports opening a trade with no page overflow');
  await mobile.close();
  checks.push('Public market data uses same-origin GET requests; welcome is dismissible and replayable');
  assert.deepEqual(errors, []);
  for (const r of requests) {
    assert.ok(r.url.startsWith(origin + '/'), r.url);
    assert.equal(r.method, 'GET');
    assert.ok(!r.headers.authorization && !r.headers['x-bapi-api-key']);
    assert.ok(!/\/api\/(order|session|login|account)|\/ws\b|treeofalpha/i.test(r.url));
  }
  checks.push('All browser traffic is same-origin GET with no authentication or trading requests');
  await writeFile(new URL('browser-checks.json', artifacts), JSON.stringify({ checks, requestCount: requests.length, errors, environmentRequests }, null, 2));
  console.log(checks.join('\n'));
} finally { await browser.close(); }
