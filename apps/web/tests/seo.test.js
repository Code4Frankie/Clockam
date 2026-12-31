import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PUBLIC_PAGES, canonicalUrl, publicPage } from '../src/seo.js';
import { PUBLIC_PATHS } from '../../api/src/seo/analyze.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const routes = [...read('src/App.jsx').matchAll(/<Route path="(\/[^"]*)"/g)].map((m) => m[1]);
const vercel = JSON.parse(read('vercel.json'));

test('the site auditor and the web app agree on which pages are public', () => {
  assert.deepEqual([...PUBLIC_PATHS].sort(), Object.keys(PUBLIC_PAGES).sort());
});

test('every route is either a public page or sends noindex', () => {
  assert.ok(routes.length > 20);
  const noindex = vercel.headers
    .filter((h) => h.headers.some((x) => x.key === 'X-Robots-Tag' && /noindex/.test(x.value)))
    .map((h) => new RegExp(`^${h.source.replace(/\/:path\*$/, '(?:/.*)?')}$`));
  for (const r of routes) {
    assert.notEqual(!!PUBLIC_PAGES[r], noindex.some((re) => re.test(r)), r);
  }
  for (const p of Object.keys(PUBLIC_PAGES)) assert.ok(routes.includes(p), p);
});

test('public titles and descriptions are unique and a good length', () => {
  const pages = Object.entries(PUBLIC_PAGES);
  for (const [p, { title, description }] of pages) {
    assert.ok(title.length >= 10 && title.length <= 60, `${p} title: ${title.length}`);
    assert.ok(description.length >= 50 && description.length <= 160, `${p} description: ${description.length}`);
  }
  assert.equal(new Set(pages.map(([, m]) => m.title)).size, pages.length);
  assert.equal(new Set(pages.map(([, m]) => m.description)).size, pages.length);
});

test('page lookup and canonical links ignore a trailing slash', () => {
  assert.equal(publicPage('/login/'), PUBLIC_PAGES['/login']);
  assert.equal(publicPage('/dashboard'), undefined);
  assert.equal(canonicalUrl('https://x', '/'), 'https://x/');
  assert.equal(canonicalUrl('https://x', '/login/'), 'https://x/login');
});
