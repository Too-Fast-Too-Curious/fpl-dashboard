// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GwStepper } from './GwStepper';

afterEach(cleanup);

const prev = () => screen.getByRole('button', { name: 'Gameweek ก่อนหน้า' });
const next = () => screen.getByRole('button', { name: 'Gameweek ถัดไป' });

describe('GwStepper at the ends', () => {
  it('keeps focus on the first-GW arrow and ignores its click', () => {
    const onChange = vi.fn();
    render(<GwStepper gw={1} maxGw={15} live={false} onChange={onChange} />);
    prev().focus();
    fireEvent.click(prev());
    expect(onChange).not.toHaveBeenCalled();
    expect(prev().getAttribute('aria-disabled')).toBe('true');
    expect((prev() as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(prev());
    expect(next().getAttribute('aria-disabled')).toBeNull();
  });

  it('keeps focus on the last-GW arrow and ignores its click', () => {
    const onChange = vi.fn();
    render(<GwStepper gw={15} maxGw={15} live={false} onChange={onChange} />);
    next().focus();
    fireEvent.click(next());
    expect(onChange).not.toHaveBeenCalled();
    expect(next().getAttribute('aria-disabled')).toBe('true');
    expect((next() as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(next());
  });

  it('steps in both directions inside the range', () => {
    const onChange = vi.fn();
    render(<GwStepper gw={7} maxGw={15} live={false} onChange={onChange} />);
    fireEvent.click(prev());
    fireEvent.click(next());
    expect(onChange.mock.calls).toEqual([[6], [8]]);
  });
});
