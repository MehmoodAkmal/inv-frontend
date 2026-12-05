/**
 * Feature carousel slides. Text lives in i18n under landing.carousel.slides.<id>
 * (tab, title, desc, p1–p3, alt). Screenshots are in public/landing/
 * as <image>-light|dark.webp plus @2x versions, taken from the demo data
 * ("Ali Traders") with a Playwright script (capture.mjs).
 */
export const SLIDES = [
  { id: 'home', image: 'owner-home', icon: 'home' },
  { id: 'counter', image: 'counter', icon: 'counter' },
  { id: 'offline', image: 'counter-phone', icon: 'wifiOff', kind: 'phone' },
  { id: 'stock', image: 'stock-levels', icon: 'levels' },
  { id: 'transfers', image: 'transfers', icon: 'transfer' },
  { id: 'reports', image: 'business-summary', icon: 'summary' },
  { id: 'dues', image: 'customer-dues', icon: 'dues' },
  { id: 'dayClose', image: 'day-close', icon: 'drawer' },
  { id: 'setup', image: 'setup', icon: 'checklist' },
];

export const BULLETS = ['p1', 'p2', 'p3'];
