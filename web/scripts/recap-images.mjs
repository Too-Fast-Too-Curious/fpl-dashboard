// Draws the recap cards as pictures for the LINE carousel: public/line/recap26/<manager id>-<n>.jpg, and
// <manager id>-title-<title id>.jpg for every title. Run by hand after a change to the cards or to
// data/recap/2026.json: `npm run dev -- --port 5199`, then `node scripts/recap-images.mjs`.
// Needs Playwright with Chromium installed globally (NODE_PATH); it is not a dependency of this project.
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const base = process.env.SITE ?? 'http://localhost:5199/fpl-dashboard/';
const { managers } = JSON.parse(readFileSync(path('../../data/recap/2026.json'), 'utf8'));
const out = path('../public/line/recap26');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
async function drawManager(m) {
  const page = await browser.newPage({ viewport: { width: 420, height: 700 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await page.goto(`${base}?p=${m.id}&recap=1&lang=th`);
  await page.waitForSelector('.rc-card');
  // Square corners: LINE rounds its own cards. One card per row, so none is cut off.
  await page.addStyleTag({ content: `.rc-root { position: absolute; display: block; inset: 0 auto auto 0; animation: none }
    .rc-track { zoom: 1 !important; flex-direction: column; overflow: visible; padding: 0; gap: 0; width: 340px }
    .rc-card { border-radius: 0 }` });
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]));
  const save = (card, name) => card.screenshot({ path: `${out}/${m.id}-${name}.jpg`, type: 'jpeg', quality: 80 });
  const cards = await page.locator('.rc-card').all();
  for (const [i, card] of cards.slice(0, -1).entries()) await save(card, i + 1);
  const last = page.locator('.rc-card[data-title]');
  const left = new Set(m.titles);
  for (let tries = 0; left.size && tries < 300; tries++) {
    const title = await last.getAttribute('data-title');
    if (left.delete(title)) await save(last, `title-${title}`);
    await page.locator('.rc-draw').evaluate((b) => b.click());
  }
  if (left.size) throw new Error(`titles not drawn for ${m.id}: ${[...left]}`);
  await page.close();
}
await Promise.all(Object.values(managers).map(drawManager));
await browser.close();
