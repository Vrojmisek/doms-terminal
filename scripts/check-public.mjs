import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { publicFiles, root } from './public-files.mjs';

export async function checkPublic() {
  const paths = await publicFiles();
  const manifest = [];
  // This is a publication check, not a claim of a professional security audit.
  const suspicious = /(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|sk-proj-[A-Za-z0-9_-]{20,})/;
  for (const path of paths) {
    const body = await readFile(resolve(root, path));
    if (!/\.(png|woff2|jpg|ico)$/.test(path) && suspicious.test(body.toString('utf8'))) throw new Error(`Possible secret in ${path}; value was not printed`);
    if (/^(web\/src|worker)\//.test(path) && /\.(m?js|jsx)$/.test(path)) {
      if (/new WebSocket|treeofalpha|X-BAPI|BYBIT_API|TREE_API|\/v5\/(?:order|position|account)|\/info\/account\b|hyperliquid\.xyz\/exchange\b|\/api\/(?:pnl-export|trade-origins|journal)|api\.openai\.com|127\.0\.0\.1:4848|localhost:4848/i.test(body.toString('utf8'))) throw new Error(`Private integration reference in ${path}`);
    }
    manifest.push({ path, sha256: createHash('sha256').update(body).digest('hex') });
  }
  const dist = resolve(root, 'web/dist');
  for (const name of await readdir(resolve(dist, 'assets'))) {
    if (!/\.(js|css)$/.test(name)) continue;
    const text = await readFile(resolve(dist, 'assets', name), 'utf8');
    if (suspicious.test(text) || /treeofalpha|BYBIT_API_SECRET|TREE_API_KEY|127\.0\.0\.1:4848|\/v5\/order\/|hyperliquid\.xyz\/exchange\b|\/api\/(?:pnl-export|trade-origins|journal)|api\.openai\.com/i.test(text)) throw new Error(`Private content in built asset ${name}`);
  }
  await mkdir(resolve(root, 'artifacts'), { recursive: true });
  await writeFile(resolve(root, 'artifacts/public-manifest.json'), JSON.stringify({ checkedAt: new Date().toISOString(), files: manifest }, null, 2));
  console.log(`Public publication check passed: ${paths.length} explicitly allowed source files and compiled assets.`);
  return paths;
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(root, 'scripts/check-public.mjs')) await checkPublic();
