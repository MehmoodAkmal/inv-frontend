import NavIcon from '../../navigation/navIcons';

// Extra outline icons (24x24, stroke) for the website. Anything not listed here
// falls back to the app's navigation icons (home, counter, levels, transfer…).
const PATHS = {
  check: 'M5 13l4 4L19 7',
  chevronStart: 'M15 19l-7-7 7-7',
  chevronEnd: 'M9 5l7 7-7 7',
  chevronDown: 'M19 9l-7 7-7-7',
  info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  arrowEnd: 'M14 5l7 7m0 0l-7 7m7-7H3',
  wifiOff: 'M3 3l18 18M8.5 16.4a5 5 0 017 0M5.1 12.9a10 10 0 015.4-2.8m3.6.1a10 10 0 014.8 2.7M1.7 9.4a15 15 0 014.5-2.9m4.4-1a15 15 0 0111.7 3.9M12 20h.01',
  returns: 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6',
  layers: 'M12 3l9 5-9 5-9-5 9-5zm-9 9l9 5 9-5M3 16l9 5 9-5',
  download: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4',
  language:
    'M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129',
  bag: 'M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z',
  sprout: 'M12 21v-9m0 0C12 8 9 5 5 5c0 4 3 7 7 7zm0 0c0-4 3-7 7-7 0 4-3 7-7 7z',
  medical: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z',
  phone: 'M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z',
  wrench:
    'M14.7 6.3a4 4 0 00-5.4 5.4l-6 6a1.4 1.4 0 002 2l6-6a4 4 0 005.4-5.4l-2.5 2.5-2-2 2.5-2.5z',
};

/** Decorative icon (aria-hidden). Flips start/end chevrons in right-to-left pages. */
export default function LandingIcon({ name, className = 'h-5 w-5', strokeWidth = 1.8 }) {
  const d = PATHS[name];
  if (!d) return <NavIcon name={name} className={className} />;
  const flips = name === 'chevronStart' || name === 'chevronEnd' || name === 'arrowEnd';
  return (
    <svg
      className={`${className}${flips ? ' rtl:-scale-x-100' : ''}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}
