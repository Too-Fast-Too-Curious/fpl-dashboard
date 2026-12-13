import { describe, expect, it } from 'vitest';
import { applySheetView, nextTabIndex, parseSheetView } from './sheetView';

describe('parseSheetView', () => {
  it('is lineup by default and for unknown values', () => {
    expect(parseSheetView('')).toBe('lineup');
    expect(parseSheetView('?gw=1')).toBe('lineup');
    expect(parseSheetView('?sv=pitch')).toBe('lineup');
    expect(parseSheetView('?sv=')).toBe('lineup');
  });
  it('reads sv=list', () => {
    expect(parseSheetView('?gw=15&m=7&sv=list')).toBe('list');
  });
});

describe('applySheetView', () => {
  it('adds sv=list and keeps every other param', () => {
    const p = new URLSearchParams(applySheetView('?gw=15&tab=season&m=7', 'list'));
    expect(p.get('sv')).toBe('list');
    expect(p.get('gw')).toBe('15');
    expect(p.get('tab')).toBe('season');
    expect(p.get('m')).toBe('7');
  });
  it('removes sv for the default lineup view', () => {
    expect(applySheetView('?gw=15&sv=list&m=7', 'lineup')).toBe('gw=15&m=7');
  });
});

describe('nextTabIndex', () => {
  it('moves with arrows and wraps', () => {
    expect(nextTabIndex('ArrowRight', 0, 2)).toBe(1);
    expect(nextTabIndex('ArrowRight', 1, 2)).toBe(0);
    expect(nextTabIndex('ArrowLeft', 0, 2)).toBe(1);
    expect(nextTabIndex('ArrowLeft', 1, 2)).toBe(0);
  });
  it('jumps with Home and End, ignores other keys', () => {
    expect(nextTabIndex('Home', 1, 2)).toBe(0);
    expect(nextTabIndex('End', 0, 2)).toBe(1);
    expect(nextTabIndex('Enter', 0, 2)).toBeNull();
  });
});
