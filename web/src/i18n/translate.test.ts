import { describe, expect, it, vi } from 'vitest';
import { createT, interpolate } from './translate';

const dicts = {
  th: { hello: 'สวัสดี {name}', only_th: 'เฉพาะไทย', count: '{n} แก้ว' },
  en: { hello: 'Hello {name}', count: '{n} cups' },
  ja: { hello: 'こんにちは {name}' },
  zh: { hello: '你好 {name}' },
};

describe('interpolate', () => {
  it('fills {slots} with strings and numbers', () => {
    expect(interpolate('{a} and {b}', { a: 'x', b: 2 })).toBe('x and 2');
    expect(interpolate('{n}{n}', { n: 0 })).toBe('00');
  });
  it('leaves a slot without a value untouched', () => {
    expect(interpolate('hi {name}', {})).toBe('hi {name}');
  });
});

describe('createT', () => {
  it('translates in the active locale', () => {
    expect(createT('th', dicts)('hello', { name: 'A' })).toBe('สวัสดี A');
    expect(createT('en', dicts)('hello', { name: 'A' })).toBe('Hello A');
    expect(createT('ja', dicts)('hello', { name: 'A' })).toBe('こんにちは A');
    expect(createT('zh', dicts)('hello', { name: 'A' })).toBe('你好 A');
  });

  it('falls back to th (not en) for a key missing in ja', () => {
    const warn = vi.fn();
    expect(createT('ja', dicts, warn)('count', { n: 2 })).toBe('2 แก้ว');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('falls back to th for a key missing in en and warns once per key', () => {
    const warn = vi.fn();
    const t = createT('en', dicts, warn);
    expect(t('only_th')).toBe('เฉพาะไทย');
    expect(t('only_th')).toBe('เฉพาะไทย');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('only_th');
  });

  it('returns the key itself when no locale has it', () => {
    const warn = vi.fn();
    expect(createT('en', dicts, warn)('nope')).toBe('nope');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not warn for a key present in the active locale', () => {
    const warn = vi.fn();
    createT('en', dicts, warn)('count', { n: 3 });
    expect(warn).not.toHaveBeenCalled();
  });
});
