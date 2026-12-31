import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { siteUrl } from './scripts/site-url.js';

export default defineConfig({
  plugins: [react()],
  define: { __SITE_URL__: JSON.stringify(siteUrl) },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
});
