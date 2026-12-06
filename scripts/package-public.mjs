import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkPublic } from './check-public.mjs';
import { root } from './public-files.mjs';

const paths = await checkPublic();
await mkdir(resolve(root, 'artifacts'), { recursive: true });
const manifest = resolve(root, 'artifacts/public-files.txt');
await writeFile(manifest, paths.join('\n') + '\n');
const target = resolve(root, 'artifacts/DOMS-Terminal-public-source.zip');
const result = spawnSync(process.platform === 'win32' ? 'tar.exe' : 'tar', ['-a', '-c', '-f', target, '-T', manifest], { cwd: root, encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr || 'Archive failed');
console.log(`Prepared source archive: ${target}`);
