/**
 * Report downloads. A report describes what to export as a spec:
 *   { sections: [{ title?, columns: [{ label, money?, pct?, number? }], rows: [[cell, …]] }] }
 * A cell is a value, or { value, kind } when one column mixes money, counts and percents.
 * and the frame adds the header lines (business, title, period, branch, compare, date).
 *
 * CSV ("Excel (CSV)"): UTF-8 with a BOM so Excel shows Urdu and symbols correctly;
 * money stays a plain number so it can be added up in Excel.
 */

const quote = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/** A cell may be a plain value or { value, kind: 'money' | 'pct' | 'number' } (mixed tables). */
export const cellValue = (v) => (v && typeof v === 'object' ? v.value : v);

const URDU = /\p{Script=Arabic}/u;

/** Does any of these texts have Urdu letters? The PDF's fonts have none. */
export const hasUrdu = (...texts) => texts.some((v) => typeof v === 'string' && URDU.test(v));

/** Is there an Urdu name in the tables to save? */
export const specHasUrdu = (spec) =>
  (spec?.sections ?? []).some((s) => hasUrdu(s.title) || s.rows.some((r) => r.some((c) => hasUrdu(cellValue(c)))));

const rounded = (raw) => {
  const v = cellValue(raw);
  if (v === null || v === undefined) return '';
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v;
};

/** meta: { businessName, title, periodLabel, branchLabel, compareLabel, generatedAt, currency, labels } */
export function buildReportCsv(spec, meta) {
  const L = meta.labels ?? {};
  const lines = [];
  const row = (cells) => lines.push(cells.map(quote).join(','));
  if (meta.businessName) row([meta.businessName]);
  row([meta.title]);
  if (meta.periodLabel) row([L.period ?? 'Period', meta.periodLabel]);
  row([L.branch ?? 'Branch', meta.branchLabel ?? '']);
  if (meta.compareLabel) row([L.compare ?? 'Compared with', meta.compareLabel]);
  if (meta.currency) row([L.currency ?? 'Amounts in', meta.currency]);
  row([L.generated ?? 'Generated', meta.generatedAt ?? '']);
  for (const section of spec?.sections ?? []) {
    lines.push('');
    if (section.title) row([section.title]);
    row(section.columns.map((c) => c.label));
    for (const r of section.rows) row(r.map(rounded));
  }
  return lines.join('\r\n');
}

export const CSV_BOM = '﻿';

/** Save text as a file in the browser. */
export function downloadText(filename, text, type = 'text/csv;charset=utf-8;') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadReportCsv(filename, spec, meta) {
  downloadText(filename, CSV_BOM + buildReportCsv(spec, meta));
}

/** File name such as "business-summary_2026-11_lahore-branch". */
export function reportFileName(reportId, periodKey, branchLabel) {
  const slug = (s) =>
    String(s ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  return [reportId, periodKey, slug(branchLabel)].filter(Boolean).join('_');
}
