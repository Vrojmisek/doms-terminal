import { readdir, lstat } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['package.json', 'package-lock.json', '.gitignore', 'vite.config.mjs', 'wrangler.jsonc', 'README.md', 'SECURITY.md', 'Otevrit-demo.cmd', 'web/index.html'];
const directories = ['web/src', 'web/public', 'worker', 'scripts', 'test', 'docs', '.github'];
export async function publicFiles() {
  const result = [];
  async function visit(name) {
    const absolute = resolve(root, name);
    if (!absolute.startsWith(resolve(root) + sep)) throw new Error('Public path escaped project');
    const info = await lstat(absolute);
    if (info.isSymbolicLink()) throw new Error(`Symlink is not publishable: ${name}`);
    if (info.isDirectory()) for (const child of await readdir(absolute)) await visit(`${name}/${child}`);
    else {
      const path = relative(root, absolute).split(sep).join('/');
      if (/(^|\/)(\.env(?:\..*)?|\.dev.vars.*|data|release|desktop|server|\.git|node_modules)(\/|$)/i.test(path)) throw new Error(`Sensitive or unexpected public file: ${path}`);
      result.push(path);
    }
  }
  for (const path of [...files, ...directories]) await visit(path);
  return result.sort();
}
