// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, useT } from './I18nProvider';
import { LangSelect } from './LangSelect';
import { initLocale, LANG_STORAGE_KEY } from './locale';

function Probe() {
  const t = useT();
  return <p data-testid="probe">{t('zone.win')}</p>;
}

const picker = () => screen.getByRole<HTMLSelectElement>('combobox');

function setup(url = '/fpl-dashboard/?gw=3') {
  window.history.replaceState(null, '', url);
  return render(
    <I18nProvider>
      <LangSelect />
      <Probe />
    </I18nProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'th';
});
afterEach(cleanup);

describe('I18nProvider', () => {
  it('defaults to Thai and sets <html lang>', () => {
    setup();
    expect(screen.getByTestId('probe').textContent).toBe('กินฟรี');
    expect(document.documentElement.lang).toBe('th');
    expect(window.location.search).toBe('?gw=3');
  });

  it('switches to English: text, html lang, ?lang=en and localStorage', () => {
    setup();
    fireEvent.change(picker(), { target: { value: 'en' } });
    expect(screen.getByTestId('probe').textContent).toBe('Free coffee');
    expect(document.documentElement.lang).toBe('en');
    expect(window.location.search).toBe('?gw=3&lang=en');
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe('en');
    expect(picker().value).toBe('en');
    expect(screen.getByRole('combobox', { name: 'Language' })).toBe(picker());
  });

  it('switches to Japanese: text, html lang, ?lang=ja and localStorage', () => {
    setup();
    fireEvent.change(picker(), { target: { value: 'ja' } });
    expect(screen.getByTestId('probe').textContent).toBe('タダ飲み');
    expect(document.documentElement.lang).toBe('ja');
    expect(window.location.search).toBe('?gw=3&lang=ja');
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe('ja');
    expect(screen.getByRole('combobox', { name: '言語' })).toBe(picker());
  });

  it('switches to Chinese: text, html lang, ?lang=zh and localStorage', () => {
    setup();
    fireEvent.change(picker(), { target: { value: 'zh' } });
    expect(screen.getByTestId('probe').textContent).toBe('免费喝');
    expect(document.documentElement.lang).toBe('zh');
    expect(window.location.search).toBe('?gw=3&lang=zh');
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe('zh');
    expect(screen.getByRole('combobox', { name: '语言' })).toBe(picker());
  });

  it('opens on ?lang=ja', () => {
    setup('/fpl-dashboard/?lang=ja&gw=3');
    expect(screen.getByTestId('probe').textContent).toBe('タダ飲み');
    expect(document.documentElement.lang).toBe('ja');
    expect(picker().value).toBe('ja');
  });

  it('lists every language in its own name with a lang attribute', () => {
    setup();
    const opts = [...picker().options].map((o) => [o.value, o.lang, o.textContent]);
    expect(opts).toEqual([
      ['th', 'th', 'ไทย'],
      ['en', 'en', 'English'],
      ['ja', 'ja', '日本語'],
      ['zh', 'zh', '中文'],
    ]);
    expect(picker().getAttribute('aria-label')).toBe('ภาษา');
  });

  it('switching back to Thai drops ?lang from the URL', () => {
    setup('/fpl-dashboard/?lang=en&gw=3');
    expect(screen.getByTestId('probe').textContent).toBe('Free coffee');
    act(() => fireEvent.change(picker(), { target: { value: 'th' } }));
    expect(window.location.search).toBe('?gw=3');
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe('th');
  });

  it('puts ?lang=en into the URL when English comes from localStorage', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en');
    setup('/fpl-dashboard/?gw=3');
    expect(window.location.search).toBe('?gw=3&lang=en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('drops an unknown ?lang from the URL', () => {
    setup('/fpl-dashboard/?lang=xx&gw=3');
    expect(window.location.search).toBe('?gw=3');
    expect(screen.getByTestId('probe').textContent).toBe('กินฟรี');
  });

  it('initLocale sets html lang before any render', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en');
    window.history.replaceState(null, '', '/fpl-dashboard/');
    expect(initLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(window.location.search).toBe('?lang=en');
  });

  it('remembers the choice on the next visit', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'en');
    setup('/fpl-dashboard/');
    expect(screen.getByTestId('probe').textContent).toBe('Free coffee');
  });

  it('remembers Japanese and puts ?lang=ja into the URL', () => {
    window.localStorage.setItem(LANG_STORAGE_KEY, 'ja');
    setup('/fpl-dashboard/?gw=3');
    expect(screen.getByTestId('probe').textContent).toBe('タダ飲み');
    expect(window.location.search).toBe('?gw=3&lang=ja');
  });
});
