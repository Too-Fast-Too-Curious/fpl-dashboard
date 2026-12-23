import { describe, expect, it } from 'vitest';
import { applyLang, parseLang, resolveLocale } from './locale';

describe('parseLang', () => {
  it('reads en, ja, zh and th, ignores anything else', () => {
    expect(parseLang('?lang=en')).toBe('en');
    expect(parseLang('?lang=ja')).toBe('ja');
    expect(parseLang('?lang=zh')).toBe('zh');
    expect(parseLang('?lang=jp')).toBeNull();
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
    expect(resolveLocale('', 'ja')).toBe('ja');
    expect(resolveLocale('', 'zh')).toBe('zh');
  });
  it('lets the URL win over the stored choice', () => {
    expect(resolveLocale('?lang=en', 'th')).toBe('en');
    expect(resolveLocale('?lang=th', 'en')).toBe('th');
    expect(resolveLocale('?lang=ja', 'en')).toBe('ja');
  });
});

describe('applyLang', () => {
  it('adds lang for a non-default locale and keeps other params', () => {
    expect(applyLang('?gw=3&tab=chart', 'en')).toBe('gw=3&tab=chart&lang=en');
    expect(applyLang('?gw=3&tab=chart', 'ja')).toBe('gw=3&tab=chart&lang=ja');
    expect(applyLang('?gw=3&lang=en', 'ja')).toBe('gw=3&lang=ja');
    expect(applyLang('?gw=3&lang=ja', 'zh')).toBe('gw=3&lang=zh');
  });
  it('removes the param for Thai, the default', () => {
    expect(applyLang('?gw=3&lang=en', 'th')).toBe('gw=3');
    expect(applyLang('?lang=en', 'th')).toBe('');
    expect(applyLang('?lang=ja&gw=3', 'th')).toBe('gw=3');
  });
});
