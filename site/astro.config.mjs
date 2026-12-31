import { defineConfig } from 'astro/config';

// The publishing workflow gives the address of the website (.github/workflows/deploy.yml).
// On this computer there is none, and the website stays at http://localhost:4321/.
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  base: process.env.SITE_BASE || '/',
  vite: { worker: { format: 'es' } }, // the worker of the chess page only loads the networks it plays with
  i18n: { defaultLocale: 'en', locales: ['en', 'fr'] },
});
