// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import type { Tab } from '../lib/useUrlState';
import { Tabs } from './Tabs';

beforeEach(() => window.history.replaceState(null, '', '/?lang=en'));
afterEach(cleanup);

const tabs = (value: Tab) => {
  render(
    <I18nProvider>
      <Tabs value={value} onChange={() => {}} />
    </I18nProvider>,
  );
  return screen.getAllByRole('tab');
};
const selected = (els: HTMLElement[]) => els.filter((e) => e.getAttribute('aria-selected') === 'true').map((e) => e.id);

it('has three tabs, and the charts belong to the season tab', () => {
  const els = tabs('chart');
  expect(els.map((e) => e.id)).toEqual(['tab-week', 'tab-fixtures', 'tab-season']);
  expect(selected(els)).toEqual(['tab-season']);
});

it('selects no tab on the bot page but stays reachable by keyboard', () => {
  const els = tabs('bot');
  expect(selected(els)).toEqual([]);
  expect(els.map((e) => e.tabIndex)).toEqual([0, -1, -1]);
});
