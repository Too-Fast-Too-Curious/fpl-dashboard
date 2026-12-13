import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import { tFor } from './I18nProvider';
import { DEFAULT_LOCALE, LOCALES } from './translate';

describe('index.html before the app runs', () => {
  it('uses the default locale for lang and the document title', () => {
    const t = tFor(DEFAULT_LOCALE);
    expect(html).toContain(`<html lang="${DEFAULT_LOCALE}">`);
    expect(html).toContain(`<title>${t('app.doc_title', { title: t('app.default_title') })}</title>`);
  });

  it('shows the same title in every locale, so the static one never flashes a different text', () => {
    const title = (l: (typeof LOCALES)[number]) => tFor(l)('app.doc_title', { title: tFor(l)('app.default_title') });
    for (const l of LOCALES) expect(title(l), l).toBe(title(DEFAULT_LOCALE));
  });
});
