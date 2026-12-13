import { describe, expect, it } from 'vitest';

// Every .ts/.tsx under src except tests and testdata (the locale JSON is not a .ts file and lives outside src).
const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../**/testdata/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const THAI = /[฀-๿]/;

describe('no Thai left in source', () => {
  it('scans the source tree', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
  });

  it('finds no Thai characters in .ts/.tsx outside tests, testdata and the locale files', () => {
    const hits = Object.entries(sources)
      .filter(([, text]) => THAI.test(text))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });
});
