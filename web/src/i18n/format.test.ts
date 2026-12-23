import { describe, expect, it } from 'vitest';
import { formatDayLabel, formatNumber, formatSigned, formatUpdated } from './format';

// 2026-12-12 (Saturday) 20:15 in Bangkok.
const D = new Date('2026-12-12T13:15:00Z');

describe('formatUpdated', () => {
  it('uses Thai month names in th and en-GB in en, always Asia/Bangkok', () => {
    expect(formatUpdated(D, 'th')).toBe('12 ธ.ค. 20:15');
    expect(formatUpdated(D, 'en')).toBe('12 Dec, 20:15');
  });
  it('uses ja-JP in ja, still Asia/Bangkok', () => {
    expect(formatUpdated(D, 'ja')).toBe('12月12日 20:15');
    expect(formatUpdated(new Date('2026-12-12T18:30:00Z'), 'ja')).toBe('12月13日 01:30');
  });
  it('uses zh-CN in zh, still Asia/Bangkok', () => {
    expect(formatUpdated(D, 'zh')).toBe('12月12日 20:15');
    expect(formatUpdated(new Date('2026-12-12T18:30:00Z'), 'zh')).toBe('12月13日 01:30');
  });
  it('stays in Asia/Bangkok across midnight UTC', () => {
    expect(formatUpdated(new Date('2026-12-12T18:30:00Z'), 'en')).toBe('13 Dec, 01:30');
  });
});

describe('formatDayLabel', () => {
  it('gives a short weekday and date per locale', () => {
    expect(formatDayLabel(D, 'th')).toMatch(/^(ส\.|เสาร์) 12 ธ\.ค\.$/);
    expect(formatDayLabel(D, 'en')).toBe('Sat 12 Dec');
    expect(formatDayLabel(D, 'ja')).toBe('12月12日(土)');
    expect(formatDayLabel(D, 'zh')).toBe('12月12日周六');
  });
});

describe('formatNumber and formatSigned', () => {
  it('uses Latin digits and no grouping in every locale', () => {
    expect(formatNumber(1000, 'ja')).toBe('1000');
    expect(formatNumber(-1000, 'ja')).toBe('-1000');
    expect(formatNumber(-1000, 'zh')).toBe('-1000');
    expect(formatNumber(1000, 'th')).toBe('1000');
    expect(formatNumber(1000, 'en')).toBe('1000');
    expect(formatNumber(-1000, 'th')).toBe('-1000');
    expect(formatNumber(-1000, 'en')).toBe('-1000');
  });
  it('signs a balance', () => {
    expect(formatSigned(3, 'en')).toBe('+3');
    expect(formatSigned(-2, 'th')).toBe('-2');
    expect(formatSigned(0, 'th')).toBe('0');
    expect(formatSigned(1000, 'en')).toBe('+1000');
    expect(formatSigned(-1000, 'th')).toBe('-1000');
    expect(formatSigned(7, 'ja')).toBe('+7');
  });
});
