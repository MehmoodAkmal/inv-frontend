import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * PDF version of a report (loaded only when someone clicks "PDF").
 * The built-in PDF fonts only cover Latin text, so labels are passed in English
 * and a currency symbol outside ASCII is replaced by the currency code.
 */
export function buildReportPdf(spec, meta) {
  // Wide tables (many columns) read better on a landscape page
  const widest = Math.max(0, ...(spec?.sections ?? []).map((sec) => sec.columns.length));
  const landscape = meta.landscape ?? widest > 7;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const ascii = (s) => String(s ?? '').replace(/[^\x20-\x7E]/g, '').trim();
  const symbol = /^[\x20-\x7E]+$/.test(meta.currencySymbol ?? '') ? meta.currencySymbol : meta.currencyCode;
  const money = (v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return ascii(v);
    const s = Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
    return `${v < 0 ? '-' : ''}${symbol ? `${symbol} ` : ''}${s}`;
  };
  const cell = (col, raw) => {
    if (raw && typeof raw === 'object') return cell({ [raw.kind]: true }, raw.value);
    const v = raw;
    if (v === null || v === undefined) return '-';
    if (col?.money) return money(v);
    if (col?.pct) return typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(1)}%` : ascii(v) || '-';
    if (typeof v === 'number') return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return ascii(v);
  };

  const alignOf = (col) => (col.money || col.pct || col.number ? 'right' : 'left');

  let y = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  // An Urdu name has no letters in these fonts: leave the line out then
  const business = ascii(meta.businessName);
  if (business) {
    doc.text(business, margin, y);
    y += 7;
  }
  doc.setFontSize(12);
  doc.setTextColor(79, 70, 229);
  doc.text(ascii(meta.title), margin, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const L = meta.labels ?? {};
  const lines = [
    meta.periodLabel && `${L.period ?? 'Period'}: ${ascii(meta.periodLabel)}`,
    `${L.branch ?? 'Branch'}: ${ascii(meta.branchLabel)}`,
    meta.compareLabel && `${L.compare ?? 'Compared with'}: ${ascii(meta.compareLabel)}`,
    `${L.generated ?? 'Generated'}: ${ascii(meta.generatedAt)}`,
  ].filter(Boolean);
  for (const line of lines) {
    doc.text(line, margin, y);
    y += 4.5;
  }
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  for (const section of spec?.sections ?? []) {
    if (section.title) {
      if (y > doc.internal.pageSize.getHeight() - 30) {
        doc.addPage();
        y = 16;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(ascii(section.title), margin, y);
      y += 2.5;
    }
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      // columnStyles only reach the body: a number column's heading needs its own
      head: [section.columns.map((c) => ({ content: ascii(c.label), styles: { halign: alignOf(c) } }))],
      body: section.rows.map((r) => r.map((v, i) => cell(section.columns[i], v))),
      styles: { fontSize: 8.5, cellPadding: 1.8, textColor: [15, 23, 42] },
      headStyles: { fillColor: [241, 245, 249], textColor: [71, 85, 105], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries(
        section.columns.map((c, i) => [i, { halign: alignOf(c) }])
      ),
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Developed by Smart Counter POS', margin, doc.internal.pageSize.getHeight() - 8);
    doc.text(`${i} / ${pages}`, pageWidth - margin, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
  }
  return doc;
}

export function downloadReportPdf(filename, spec, meta) {
  buildReportPdf(spec, meta).save(filename);
}
