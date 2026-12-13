/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from https://pksng.github.io/fpl-dashboard/
export default defineConfig({
  base: '/fpl-dashboard/',
  plugins: [react()],
  server: {
    // The locale files live at the repo root (locales/web), one level above web/.
    fs: { allow: ['..'] },
  },
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
