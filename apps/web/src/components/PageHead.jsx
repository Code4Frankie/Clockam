import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { canonicalUrl, publicPage } from '../seo.js';

// Puts one tag in <head>, or removes it when value is null.
function setTag(selector, tag, attrs, attr, value) {
  let el = document.head.querySelector(selector);
  if (value == null) { el?.remove(); return; }
  if (!el) {
    el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    document.head.append(el);
  }
  el.setAttribute(attr, value);
}

// The first page load already has the right tags (scripts/prerender.js). This keeps them right as people move between pages.
export default function PageHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = publicPage(pathname);
    const url = page ? canonicalUrl(__SITE_URL__, pathname) : null;
    document.title = page?.title ?? 'ClockAm';
    setTag('link[rel="canonical"]', 'link', { rel: 'canonical' }, 'href', url);
    setTag('meta[property="og:url"]', 'meta', { property: 'og:url' }, 'content', url);
    setTag('meta[name="robots"]', 'meta', { name: 'robots' }, 'content', page ? null : 'noindex, nofollow');
    if (page) {
      setTag('meta[name="description"]', 'meta', { name: 'description' }, 'content', page.description);
      setTag('meta[property="og:title"]', 'meta', { property: 'og:title' }, 'content', page.title);
      setTag('meta[property="og:description"]', 'meta', { property: 'og:description' }, 'content', page.description);
    }
  }, [pathname]);
  return null;
}
