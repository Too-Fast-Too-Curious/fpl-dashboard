// Writes the synthetic GW sample to public/data/gw/15.json for local preview only.
// The path is git-ignored (web/.gitignore: public/data/); never commit its output.
// Needs Node 22.6+ (native type stripping) to import the .ts sample.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gwSample } from '../src/lib/testdata/gwSample.ts';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(web, 'public/data/gw/15.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(gwSample, null, 2) + '\n');
console.log(`sample-gw: wrote ${out}`);
