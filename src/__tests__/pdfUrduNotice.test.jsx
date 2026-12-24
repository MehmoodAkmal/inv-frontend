import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import ExportButtons from '../pages/reports/parts/ExportButtons';
import { hasUrdu, specHasUrdu } from '../pages/reports/reportExport';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: null }) }));

const NOTICE = 'The PDF cannot show Urdu names. Use Excel (CSV).';
const RESPONSE = { data: {} };
const spec = (...names) => () => ({ sections: [{ title: 'Products', columns: [{ label: 'Product' }], rows: names.map((n) => [n, 12]) }] });

function show(getExport, frame = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExportButtons
        reportId="products"
        response={RESPONSE}
        getExport={getExport}
        frame={{ isOwner: true, branchId: 'all', branchName: () => 'Lahore', user: { organizationId: 'org1' }, ...frame }}
      />
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('PDF and Urdu names (PERF-PB3)', () => {
  it('says to use Excel when a name is in Urdu, and ties the text to the PDF button', () => {
    show(spec('Urea', 'چینی'));
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download PDF' })).toHaveAccessibleDescription(NOTICE);
  });

  it('says nothing without Urdu, or before the report has loaded', () => {
    show(spec('Urea', 'Café 1L'));
    show(null);
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('also looks at the chosen branch and the shop name', () => {
    show(spec('Urea'), { branchId: 'b1', branchName: () => 'لاہور' });
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
  });

  it('is not fooled by the Urdu app language', async () => {
    await act(() => setLanguage('ur'));
    show((tr) => ({ sections: [{ title: tr('reports.dues.customersTitle'), columns: [], rows: [['Ali']] }] }));
    expect(document.body.textContent).not.toMatch(/اردو نام/);
  });

  it('finds Urdu inside plain and mixed cells', () => {
    expect(hasUrdu('DAP', 5, null, 'ڈی اے پی')).toBe(true);
    expect(specHasUrdu(spec({ value: 'چینی', kind: 'number' })())).toBe(true);
    expect(specHasUrdu(spec('Sugar')())).toBe(false);
    expect(specHasUrdu(null)).toBe(false);
  });
});
