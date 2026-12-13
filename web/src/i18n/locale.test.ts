import { describe, expect, it } from 'vitest';
import { applyLang, parseLang, resolveLocale } from './locale';

describe('parseLang', () => {
  it('reads en and th, ignores anything else', () => {
    expect(parseLang('?lang=en')).toBe('en');
    expect(parseLang('?gw=3&lang=th')).toBe('th');
    expect(parseLang('?lang=fr')).toBeNull();
    expect(parseLang('')).toBeNull();
  });
});

describe('resolveLocale', () => {
  it('defaults to th', () => {
    expect(resolveLocale('', null)).toBe('th');
    expect(resolveLocale('', 'garbage')).toBe('th');
  });
  it('uses the stored choice', () => {
    expect(resolveLocale('', 'en')).toBe('en');
  });
  it('lets the URL win over the stored choice', () => {
    expect(resolveLocale('?lang=en', 'th')).toBe('en');
    expect(resolveLocale('?lang=th', 'en')).toBe('th');
  });
});

describe('applyLang', () => {
  it('adds lang=en only for English and keeps other params', () => {
    expect(applyLang('?gw=3&tab=chart', 'en')).toBe('gw=3&tab=chart&lang=en');
  });
  it('removes the param for Thai, the default', () => {
    expect(applyLang('?gw=3&lang=en', 'th')).toBe('gw=3');
    expect(applyLang('?lang=en', 'th')).toBe('');
  });
});
