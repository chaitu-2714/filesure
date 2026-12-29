import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = resolve(ROOT, 'dist');

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

for (const entry of ['index.html', 'company-search.html', 'src', 'data']) {
  const srcPath = resolve(ROOT, entry);
  if (existsSync(srcPath)) {
    cpSync(srcPath, resolve(DIST, entry), { recursive: true });
  }
}

console.log(`Built static distribution in ${DIST}`);
