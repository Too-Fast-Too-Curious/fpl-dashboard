import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted Kanit + Barlow Condensed, woff2 with unicode-range (no Google Fonts request).
import './fonts.css';
import './styles.css';
import { applyThemePref, readThemePref } from './lib/theme';
import { I18nProvider } from './i18n/I18nProvider';
import { initLocale } from './i18n/locale';
import App from './App';
import { CartoonDefs } from './components/PlayerAvatar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { registerServiceWorker } from './lib/serviceWorker';
import { APP_VERSION } from './lib/version';

// Apply a saved light/dark choice before the first render.
applyThemePref(readThemePref());
// Set <html lang> and put ?lang=en|ja|zh in the URL (when not Thai) before the first render.
initLocale();
// Installable app and offline data (production builds only).
registerServiceWorker(APP_VERSION);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Shared shading gradients for every cartoon player, mounted once. */}
    <CartoonDefs />
    <I18nProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </I18nProvider>
  </StrictMode>,
);
