import { escapeHtml, openPrintWindow } from './printReceipt';

/** Urdu needs a Nastaliq / Naskh font; the Latin stack has no Urdu letters. */
const URDU_FONTS = "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', Tahoma, sans-serif";
const LATIN_FONTS = "'Segoe UI', Arial, Helvetica, sans-serif";

/**
 * Builds an A4 page for a ledger report (trial balance or one account).
 *  - title, lines: heading and the lines under it (as of, branch, ...)
 *  - columns: [{ label, end?: true }]  (end = a number column, aligned to the end)
 *  - rows: [[cell, ...]], footRows: [[cell, ...]] in bold at the bottom
 * Every value is escaped. Urdu prints right to left in an Urdu font.
 */
export function ledgerPrintHtml({ title = '', lines = [], columns = [], rows = [], footRows = [], lang = 'en' }) {
  const ur = lang === 'ur';
  const cell = (tag, c, i) =>
    `<${tag}${columns[i]?.end ? ' class="num"' : ''}>${escapeHtml(c ?? '')}</${tag}>`;
  const tr = (cells, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}>${cells.map((c, i) => cell('td', c, i)).join('')}</tr>`;
  return `<!DOCTYPE html>
<html lang="${ur ? 'ur' : 'en'}" dir="${ur ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: ${ur ? URDU_FONTS : LATIN_FONTS}; font-size: ${ur ? '12px' : '11px'}; line-height: ${ur ? '2' : '1.45'}; color: #000; background: #fff; margin: 0; padding: 16px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .meta { color: #333; margin: 0 0 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { padding: 4px 6px; border-bottom: 1px solid #bbb; text-align: start; vertical-align: top; }
    th { border-bottom: 2px solid #000; font-weight: 700; }
    .num { text-align: end; direction: ltr; unicode-bidi: isolate; white-space: nowrap; font-variant-numeric: tabular-nums; }
    tr.foot td { font-weight: 800; border-top: 2px solid #000; }
    @media print { @page { size: A4; margin: 12mm; } body { padding: 0; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  ${lines.filter(Boolean).map((l) => `<p class="meta">${escapeHtml(l)}</p>`).join('\n  ')}
  <table>
    <thead><tr>${columns.map((c, i) => cell('th', c.label, i)).join('')}</tr></thead>
    <tbody>
      ${rows.map((r) => tr(r)).join('\n      ')}
      ${footRows.map((r) => tr(r, 'foot')).join('\n      ')}
    </tbody>
  </table>
</body>
</html>`;
}

/** Opens the print dialog for a ledger report. */
export function printLedger(args) {
  openPrintWindow(ledgerPrintHtml(args));
}
