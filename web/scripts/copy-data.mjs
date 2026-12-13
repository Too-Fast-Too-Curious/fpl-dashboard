// Copies the repo-root data.json and data/ into public/ for dev and preview. Output is git-ignored.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const jobs = [
  ['../data.json', 'public/data.json'],
  ['../data', 'public/data'],
];
mkdirSync(resolve(web, 'public'), { recursive: true });
for (const [from, to] of jobs) {
  const src = resolve(web, from);
  if (!existsSync(src)) {
    console.warn(`copy-data: ${from} not found, skipping`);
    continue;
  }
  cpSync(src, resolve(web, to), { recursive: true });
  console.log(`copy-data: ${from} -> ${to}`);
}
