// Generates public/robots.txt and public/sitemap.xml at build time from the site URL and the public page list.
import { mkdirSync, writeFileSync } from 'node:fs';
import { PUBLIC_PAGES, canonicalUrl } from '../src/seo.js';
import { siteUrl } from './site-url.js';

mkdirSync('public', { recursive: true });

// Private pages are kept out of search with X-Robots-Tag headers (vercel.json). They are NOT blocked here,
// because a crawler must be able to fetch a page to see its noindex header.
writeFileSync('public/robots.txt', ['User-agent: *', 'Allow: /', `Sitemap: ${siteUrl}/sitemap.xml`, ''].join('\n'));

const urls = Object.keys(PUBLIC_PAGES).map((p) => `  <url><loc>${canonicalUrl(siteUrl, p)}</loc></url>`).join('\n');
writeFileSync('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`Wrote robots.txt and sitemap.xml for ${siteUrl}`);
