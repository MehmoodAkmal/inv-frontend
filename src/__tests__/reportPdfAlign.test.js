import { describe, expect, it } from 'vitest';
import { buildReportPdf } from '../pages/reports/reportPdf';

describe('report PDF columns', () => {
  it('lines up each heading with the values under it', () => {
    const columns = [
      { label: 'Item' },
      { label: 'This period', money: true },
      { label: 'Change %', pct: true },
      { label: 'Qty', number: true },
    ];
    const doc = buildReportPdf(
      { sections: [{ title: 'Profit and loss', columns, rows: [['Sales', 383770, 12.5, 4]] }] },
      { title: 'Profit and loss', branchLabel: 'All branches', currencySymbol: 'Rs.' }
    );
    const { head, body } = doc.lastAutoTable;
    const align = (row) => columns.map((_, i) => row.cells[i].styles.halign);
    expect(align(head[0])).toEqual(['left', 'right', 'right', 'right']);
    expect(align(body[0])).toEqual(align(head[0]));
  });
});
