// Runs after the two Vite builds. Writes one HTML file per public page (dist/login/index.html and so on) with its own
// title, description, canonical link and page content, so crawlers and link previews that do not run JavaScript see them.
// Every other address is served dist/app.html (see the rewrite in vercel.json): the empty app, marked noindex.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PUBLIC_PAGES, canonicalUrl } from '../src/seo.js';
import { siteUrl } from './site-url.js';

const { render } = await import('../dist-ssr/entry-server.js');
const template = readFileSync('dist/index.html', 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Fails the build if index.html no longer has the tag, instead of quietly shipping pages without it.
function swap(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`prerender: ${pattern} not found in index.html`);
  return html.replace(pattern, () => replacement);
}

for (const [path, { title, description }] of Object.entries(PUBLIC_PAGES)) {
  const url = canonicalUrl(siteUrl, path);
  const body = render(path);
  if (!/<h1\b/.test(body)) throw new Error(`prerender: ${path} rendered without an <h1>`);
  let html = swap(template, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = swap(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${esc(description)}" />`);
  html = swap(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`);
  html = swap(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(description)}" />`);
  html = swap(html, /<\/head>/, `  <link rel="canonical" href="${esc(url)}" />\n    <meta property="og:url" content="${esc(url)}" />\n  </head>`);
  html = swap(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>`);
  mkdirSync(`dist${path}`, { recursive: true });
  writeFileSync(`dist${path.replace(/\/$/, '')}/index.html`, html);
}

let app = swap(template, /<title>[^<]*<\/title>/, '<title>ClockAm</title>');
app = swap(app, /<\/head>/, '  <meta name="robots" content="noindex, nofollow" />\n  </head>');
writeFileSync('dist/app.html', app);
rmSync('dist-ssr', { recursive: true, force: true });
console.log(`Prerendered ${Object.keys(PUBLIC_PAGES).length} public pages and app.html`);
