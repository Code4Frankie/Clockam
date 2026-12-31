// Title and description for every public page. This list also drives the prerendered HTML files, the sitemap
// and (through a test) the site auditor's idea of which pages are public. Add new public pages here.
export const PUBLIC_PAGES = {
  '/': {
    title: 'ClockAm: fingerprint clock-in and attendance for workplaces',
    description: 'Record staff clock-in and clock-out with phone, laptop or scanner fingerprints, flag late arrivals and export attendance reports for payroll.',
  },
  '/features': {
    title: 'What ClockAm does | ClockAm',
    description: 'See who is in, late or absent today, run a front-desk fingerprint kiosk, flag late arrivals automatically and export attendance as a CSV for payroll.',
  },
  '/how-it-works': {
    title: 'How ClockAm works | ClockAm',
    description: 'Create your workplace, enrol each fingerprint once, then clock in from a front-desk kiosk or a phone browser. Managers see it straight away.',
  },
  '/where-it-fits': {
    title: 'Who ClockAm is for | ClockAm',
    description: 'ClockAm records attendance for businesses, schools and government offices, from staff clock-ins and breaks to students present in class.',
  },
  '/faq': {
    title: 'Questions about ClockAm | ClockAm',
    description: 'Does ClockAm store fingerprints? Does everyone need a smartphone? What happens if the internet drops? Short answers to common questions.',
  },
  '/privacy': {
    title: 'Privacy notice | ClockAm',
    description: 'What information ClockAm handles when people arrive at and leave a workplace, why it is needed, and who can see it.',
  },
  '/terms': {
    title: 'Terms of use | ClockAm',
    description: 'The terms for using ClockAm, the clock-in and attendance service run by Frankiecode Solutions.',
  },
  '/login': {
    title: 'Sign in | ClockAm',
    description: 'Sign in to ClockAm with your Workplace ID, email and password to clock in, see attendance and export reports.',
  },
  '/register': {
    title: 'Create your workplace | ClockAm',
    description: 'Create a ClockAm account for your business, school or government office, then add your people and start taking attendance.',
  },
};

export const publicPage = (pathname) => PUBLIC_PAGES[pathname.replace(/\/+$/, '') || '/'];
export const canonicalUrl = (site, pathname) => `${site}${pathname.replace(/\/+$/, '') || '/'}`;
