// The public address of the site, without a trailing slash.
// SITE_URL can be set in Vercel; otherwise Vercel's production URL variable is used, then the live ClockAm address.
const { SITE_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
export const siteUrl = (SITE_URL || (VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : 'https://clockam.vercel.app')).replace(/\/+$/, '');
