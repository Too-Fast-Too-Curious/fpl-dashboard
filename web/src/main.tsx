import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted Kanit + Barlow Condensed, woff2 with unicode-range (no Google Fonts request).
import './fonts.css';
import './styles.css';
import { applyThemePref, readThemePref } from './lib/theme';
import { I18nProvider } from './i18n/I18nProvider';
import App from './App';

// Apply a saved light/dark choice before the first render.
applyThemePref(readThemePref());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);
