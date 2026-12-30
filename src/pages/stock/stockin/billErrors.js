import { parseServerError } from '../../../forms';

/** Body keys of one line (POST /purchases, POST /stock/add) → the box on the line. */
export const LINE_FIELDS = {
  packs: 'quantity', packSize: 'quantity', packCost: 'costPrice', quantity: 'quantity', costPrice: 'costPrice', sellingPrice: 'sellingPrice', batchNumber: 'lotCode',
};
/** Body keys of the whole bill → the box on the page. */
export const PAGE_FIELDS = {
  paidAmount: 'paid', branchId: 'branch', note: 'note', paidFromAccountId: 'paidFrom', billNumber: 'billNumber', billDate: 'billDate',
};
export const NO_SERVER_ERROR = { fields: {}, lines: {}, form: null };

/**
 * A refused bill → { fields: { box: message }, lines: { [line key]: { box: message } }, form }.
 * 'lines.3.quantity' counts in the lines as they were sent, so it is kept by the
 * line's own key: it stays on its line when others are removed.
 * A message about a line but no box of it lands in 'line'.
 *   sent:   the lines of the request, in order
 *   hidden: body keys whose box is not on the page now; their message goes above Save
 *   nameOf(line): the product's name
 */
export function billErrors(err, sent, { hidden = [], canSetPrice = true, nameOf = () => '' } = {}) {
  const parsed = parseServerError(err, {
    fieldNames: Object.keys(PAGE_FIELDS).filter((key) => !hidden.includes(key)),
    lists: ['lines'],
  });
  const fields = {};
  for (const [key, message] of Object.entries(parsed.fieldErrors)) fields[PAGE_FIELDS[key]] = message;

  // Read from the answer itself: one line can have more than one wrong box
  const lines = {};
  let onLine = null; // the first message without a box
  const errors = Object.keys(parsed.lineErrors ?? {}).length ? err.response.data.errors : {};
  for (const [path, message] of Object.entries(errors)) {
    const [, index, key] = path.match(/^lines\.(\d+)(?:\.(.+))?$/) ?? [];
    const line = index === undefined ? null : sent[Number(index)];
    if (!line) continue;
    const text = { text: message || err.response.data.message };
    const box = key === 'sellingPrice' && !canSetPrice ? 'line' : (LINE_FIELDS[key] ?? 'line');
    lines[line.key] = { [box]: text, ...lines[line.key] };
    if (box === 'line' && !onLine) onLine = { key: 'stockIn.errors.onLine', values: { name: nameOf(line), message: text.text } };
  }
  const marked = Object.keys(fields).length || Object.keys(lines).length;
  const rest = err?.response ? { text: err.response.data?.message } : null;
  return { fields, lines, form: parsed.formError ?? onLine ?? (marked ? 'stockIn.errors.fix' : rest) };
}

/** 409 BILL_ALREADY_ENTERED → the bill that is there already ({ _id, … }), else null. */
export function existingBill(err) {
  const data = err?.response?.data;
  return data?.code === 'BILL_ALREADY_ENTERED' ? (data.data?.existing ?? {}) : null;
}

/** 400 PACK_CHANGED: the product's pack is not the one this bill was typed with. */
export const packChanged = (err) => err?.response?.data?.code === 'PACK_CHANGED';
