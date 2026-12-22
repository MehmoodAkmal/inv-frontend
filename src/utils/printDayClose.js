import { escapeHtml, openPrintWindow } from './printReceipt';

/** Urdu needs a Nastaliq / Naskh font; Courier has no Urdu letters. */
const URDU_FONTS = "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', Tahoma, sans-serif";
const LATIN_FONTS = "'Courier New', Courier, monospace";

function rowHtml(r) {
  if (r.kind === 'divider') return '<hr />';
  if (r.kind === 'title') return `<div class="title">${escapeHtml(r.value)}</div>`;
  if (r.kind === 'text' || !r.label) return `<div class="text">${escapeHtml(r.value)}</div>`;
  return `<div class="row${r.kind === 'total' ? ' total' : ''}"><span class="label">${escapeHtml(
    r.label
  )}</span><span class="value">${escapeHtml(r.value)}</span></div>`;
}

/**
 * Builds the 80mm slip of a day close. rows: closeSummaryRows(); every value
 * is escaped. Urdu prints right to left in an Urdu font. footer: an optional
 * last line.
 */
export function dayCloseHtml({ rows = [], lang = 'en', title = '', footer = '' }) {
  const ur = lang === 'ur';
  return `<!DOCTYPE html>
<html lang="${ur ? 'ur' : 'en'}" dir="${ur ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: ${ur ? URDU_FONTS : LATIN_FONTS};
      font-size: ${ur ? '12px' : '11px'};
      line-height: ${ur ? '2' : '1.4'};
      color: #000;
      background: #fff;
      width: 100%;
      max-width: 80mm;
      margin: 0 auto;
      padding: 8px 6px;
    }
    .title { text-align: center; font-size: 14px; font-weight: 900; }
    .row { display: flex; justify-content: space-between; gap: 8px; }
    .label { min-width: 0; overflow-wrap: anywhere; }
    .value { text-align: end; font-weight: 700; overflow-wrap: anywhere; }
    .total { font-size: 13px; font-weight: 900; }
    .text { margin-top: 2px; overflow-wrap: anywhere; }
${footer ? '    .footer { text-align: center; margin-top: 8px; }\n' : ''}    hr { border: none; border-top: 1px dashed #666; margin: 6px 0; }
    @media print {
      body { padding: 4px 0; }
      @page { margin: 0; size: auto; }
    }
  </style>
</head>
<body>
  ${rows.map(rowHtml).join('\n  ')}${footer ? `\n  <div class="footer">${escapeHtml(footer)}</div>` : ''}
</body>
</html>`;
}

/** Prints a day close on an 80mm thermal slip. */
export function printDayClose({ rows, lang, title, footer }) {
  openPrintWindow(dayCloseHtml({ rows, lang, title, footer }));
}
