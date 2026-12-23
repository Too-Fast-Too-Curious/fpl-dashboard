// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { Tabs } from './Tabs';

beforeEach(() => window.history.replaceState(null, '', '/?lang=en'));
afterEach(cleanup);

it('shows the word on the open tab and an icon, still named, on the others', () => {
  const onChange = vi.fn();
  render(
    <I18nProvider>
      <Tabs value="fixtures" onChange={onChange} />
    </I18nProvider>,
  );
  const tabs = screen.getAllByRole('tab');
  expect(tabs).toHaveLength(5);
  expect(tabs.filter((e) => e.textContent).map((e) => e.id)).toEqual(['tab-fixtures']);
  expect(tabs.map((e) => e.querySelector('svg') !== null)).toEqual([true, false, true, true, true]);
  expect(tabs.every((e) => e.getAttribute('aria-label'))).toBe(true);
  fireEvent.click(tabs[4]!);
  expect(onChange).toHaveBeenCalledWith('bot');
});
