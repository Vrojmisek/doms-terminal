import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root } from './public-files.mjs';

const lock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'));
const blocks = ['THIRD-PARTY NOTICES — DOMS Terminal public demo\n\nTradingView Lightweight Charts™\nCopyright (с) 2024 TradingView, Inc. https://www.tradingview.com/\n\nProduction dependencies below retain their respective licences.'];
for (const [path, metadata] of Object.entries(lock.packages)) {
  if (!path || metadata.dev) continue;
  const folder = resolve(root, path);
  const pkg = JSON.parse(await readFile(resolve(folder, 'package.json'), 'utf8'));
  const files = (await readdir(folder)).filter((name) => /^(licen[cs]e|copying|notice)([.\-_].*)?$/i.test(name));
  blocks.push(`\n${'='.repeat(72)}\n${pkg.name} ${pkg.version}\nLicence: ${pkg.license || metadata.license || 'see below'}\n`);
  if (!files.length) {
    const key = pkg.name.startsWith('@radix-ui/') ? 'radix' : ({ 'fancy-canvas': 'fancy', 'react-remove-scroll-bar': 'scrollbar', 'react-resizable-panels': 'panels' })[pkg.name];
    if (!key || pkg.license !== 'MIT') throw new Error(`Missing licence text: ${pkg.name}`);
    blocks.push(await readFile(resolve(root, `docs/upstream-licenses/${key}.txt`), 'utf8'));
  }
  for (const name of files) blocks.push(`${name}\n${await readFile(resolve(folder, name), 'utf8')}`);
}
await mkdir(resolve(root, 'web/public/licenses'), { recursive: true });
const notice = blocks.join('\n\n').replace(/\r\n/g, '\n').trimEnd();
await writeFile(resolve(root, 'web/public/licenses/THIRD_PARTY_NOTICES.txt'), notice + '\n');
console.log('Bundled production dependency licence texts.');
