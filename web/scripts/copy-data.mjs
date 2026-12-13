// Mirrors the repo-root data/ folder into public/data for dev and preview. Output is git-ignored.
// public/data is removed first so stale files are pruned; a leftover public/data.json is removed too.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(web, '../data');
const dest = resolve(web, 'public/data');

mkdirSync(resolve(web, 'public'), { recursive: true });
rmSync(dest, { recursive: true, force: true });
rmSync(resolve(web, 'public/data.json'), { force: true });
if (!existsSync(src)) {
  console.warn('copy-data: ../data not found, skipping');
} else {
  cpSync(src, dest, { recursive: true });
  console.log('copy-data: ../data -> public/data');
}
