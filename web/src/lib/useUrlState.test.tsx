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
