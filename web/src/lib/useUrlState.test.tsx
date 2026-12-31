// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUrlState } from './useUrlState';

beforeEach(() => {
  window.history.replaceState(null, '', '/fpl-dashboard/?gw=15');
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('closeSheet', () => {
  it('steps back at most once when called twice before popstate', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const { result } = renderHook(() => useUrlState());
    act(() => result.current[1]({ m: 1001 }));
    act(() => {
      result.current[2]();
      result.current[2]();
    });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('steps back again for a sheet opened after the previous close landed', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const { result } = renderHook(() => useUrlState());
    act(() => result.current[1]({ m: 1001 }));
    act(() => result.current[2]());
    act(() => {
      window.history.replaceState(null, '', '/fpl-dashboard/?gw=15');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    act(() => result.current[1]({ m: 1002 }));
    act(() => result.current[2]());
    expect(back).toHaveBeenCalledTimes(2);
  });

  it('closing a deep-linked sheet drops m and sv in place', () => {
    window.history.replaceState(null, '', '/fpl-dashboard/?gw=15&m=1001&sv=list&lang=en');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const { result } = renderHook(() => useUrlState());
    const before = window.history.length;
    act(() => result.current[2]());
    expect(back).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?gw=15&lang=en');
    expect(window.history.length).toBe(before);
    expect(result.current[0].m).toBeNull();
  });
});

describe('profile (?p=)', () => {
  it('switches managers in place, so one close leaves the profile', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const { result } = renderHook(() => useUrlState());
    act(() => result.current[1]({ p: 1001 }));
    const length = window.history.length;
    act(() => result.current[1]({ p: 1002 }, true));
    expect(result.current[0].p).toBe(1002);
    expect(window.history.length).toBe(length);
    act(() => result.current[2]());
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('closing a deep-linked profile drops p in place', () => {
    window.history.replaceState(null, '', '/fpl-dashboard/?gw=15&p=1001');
    const { result } = renderHook(() => useUrlState());
    act(() => result.current[2]());
    expect(window.location.search).toBe('?gw=15');
    expect(result.current[0].p).toBeNull();
  });
});

describe('recap link (?recap=1)', () => {
  it('is read from the URL and removed without touching the profile', () => {
    window.history.replaceState(null, '', '/fpl-dashboard/?p=1001&recap=1');
    const { result } = renderHook(() => useUrlState());
    expect(result.current[0]).toMatchObject({ p: 1001, recap: true });
    act(() => result.current[1]({ recap: null }, true));
    expect(result.current[0]).toMatchObject({ p: 1001, recap: false });
    expect(window.location.search).toBe('?p=1001');
  });
});
