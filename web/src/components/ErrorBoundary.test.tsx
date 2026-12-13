// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, urlWithoutSheet } from './ErrorBoundary';

function Boom(): never {
  throw new Error('synthetic render failure');
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>ok</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('ok')).toBeTruthy();
  });

  it('shows a localized fallback with a reload when a child throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReload = vi.fn();
    render(
      <ErrorBoundary onReload={onReload}>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('โหลดข้อมูลไม่สำเร็จ');
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('reloads without the sheet, day and sheet view params', () => {
    expect(urlWithoutSheet('/fpl-dashboard/', '?gw=15&m=1001&day=2026-12-13&sv=list&lang=en', '')).toBe(
      '/fpl-dashboard/?gw=15&lang=en',
    );
    expect(urlWithoutSheet('/fpl-dashboard/', '?m=1001', '#x')).toBe('/fpl-dashboard/#x');
  });
});
