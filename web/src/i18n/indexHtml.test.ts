import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import { tFor } from './I18nProvider';
import { DEFAULT_LOCALE } from './translate';

describe('index.html before the app runs', () => {
  it('uses the default locale for lang and the document title', () => {
    const t = tFor(DEFAULT_LOCALE);
    expect(html).toContain(`<html lang="${DEFAULT_LOCALE}">`);
    expect(html).toContain(`<title>${t('app.doc_title', { title: t('app.default_title') })}</title>`);
  });
});
