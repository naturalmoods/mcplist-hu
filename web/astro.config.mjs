import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// Az oldal címe egy helyen, a site.json-ban van: innen olvassa a prober és a heti szkript is.
const { url } = JSON.parse(readFileSync(new URL('./site.json', import.meta.url), 'utf8'));

export default defineConfig({
  site: url,
  trailingSlash: 'ignore',
  redirects: { '/info': '/' },
  outDir: process.env.OUT_DIR ?? './dist',
  integrations: [sitemap()],
  vite: { plugins: [tailwindcss()], server: { allowedHosts: ['.ts.net'] } },
});
