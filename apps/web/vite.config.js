import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { siteUrl } from './scripts/site-url.js';

export default defineConfig({
  plugins: [react()],
  define: { __SITE_URL__: JSON.stringify(siteUrl) },
  // One copy of React everywhere. The build-time page renderer carries its own copy too, so it can never mix two versions.
  resolve: { dedupe: ['react', 'react-dom', 'react-router-dom'] },
  ssr: { noExternal: true },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
});
