/**
 * Feature groups, by job. Text lives in i18n under landing.groups.<id>
 * (name, promise, p1..pN). Each point has an icon. `shots` are screenshots from
 * public/landing (alt text: landing.groups.alts.<alt>). Only say what the app
 * really does, and say "available" for anything a plan can switch off.
 */
export const GROUPS = [
  {
    id: 'sell',
    icon: 'counter',
    points: ['wifiOff', 'receipt', 'cash', 'scale', 'tag'],
    shots: [
      { name: 'counter-phone', kind: 'phone', alt: 'counterPhone' },
      { name: 'counter', kind: 'desktop', alt: 'counter' },
    ],
  },
  {
    id: 'stock',
    icon: 'levels',
    span: 'lg:col-span-2',
    points: ['levels', 'stockIn', 'count', 'transfer', 'download'],
    shots: [{ name: 'stock-levels', kind: 'desktop', alt: 'stock' }],
  },
  {
    id: 'money',
    icon: 'dues',
    span: 'lg:col-span-2',
    points: ['dues', 'checklist', 'truck', 'salary', 'drawer'],
    shots: [{ name: 'customer-dues', kind: 'desktop', alt: 'dues' }],
  },
  {
    id: 'reports',
    icon: 'reports',
    span: 'lg:col-span-2',
    points: ['home', 'trend', 'download'],
    shots: [{ name: 'owner-home', kind: 'desktop', alt: 'ownerHome' }],
  },
  {
    id: 'branches',
    icon: 'building',
    span: 'lg:col-span-3',
    selfStart: true,
    points: ['building', 'compare', 'lock'],
  },
  {
    id: 'safety',
    icon: 'lock',
    span: 'lg:col-span-3',
    selfStart: true,
    points: ['team', 'drawer', 'adjust', 'checklist'],
    shots: [{ name: 'day-close', kind: 'desktop', alt: 'dayClose' }],
  },
];

/** The strip under the groups: landing.groups.extras.<id>. */
export const EXTRAS = [
  { id: 'langs', icon: 'language' },
  { id: 'theme', icon: 'sun' },
  { id: 'install', icon: 'download' },
];
