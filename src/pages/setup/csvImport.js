/**
 * "Import from a spreadsheet": read pasted or uploaded CSV (or tab-separated
 * text copied from Excel), match the columns, and check every row in plain
 * words before anything is saved. Pure functions, no network.
 */

import { isBelowCost } from '../../forms/rules';

export const IMPORT_FIELDS = ['name', 'category', 'unit', 'costPrice', 'sellingPrice', 'sku', 'barcode'];
export const REQUIRED_FIELDS = ['name', 'category', 'costPrice', 'sellingPrice'];
export const MAX_IMPORT_ROWS = 1000;

export const EXAMPLE_CSV = [
  'name,category,unit,cost price,selling price,sku,barcode',
  'Urea 50kg,Fertilizer,bag,4200,4900,,',
  'Wheat Seed 40kg,Seeds,bag,5200,6000,,',
  'Pesticide Spray 1L,Pesticides,litre,950,1200,,',
].join('\n');

const HEADER_ALIASES = {
  name: ['name', 'product', 'product name', 'item', 'item name'],
  category: ['category', 'category name', 'group', 'type'],
  unit: ['unit', 'uom', 'unit of measure'],
  costPrice: ['cost price', 'cost', 'costprice', 'purchase price', 'buying price', 'buy price'],
  sellingPrice: ['selling price', 'price', 'sellingprice', 'sale price', 'sell price', 'retail price'],
  sku: ['sku', 'code', 'item code', 'product code'],
  barcode: ['barcode', 'bar code', 'ean', 'upc'],
};

const UNIT_ALIASES = {
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms'],
  bag: ['bag', 'bags', 'bori', 'sack'],
  piece: ['piece', 'pieces', 'pc', 'pcs', 'nos', 'no', 'each', 'unit', 'units'],
  litre: ['litre', 'litres', 'liter', 'liters', 'l', 'ltr', 'ltrs'],
  box: ['box', 'boxes', 'carton', 'cartons', 'ctn'],
};

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');

function detectDelimiter(text) {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? '';
  if (first.includes('\t')) return '\t';
  const commas = (first.match(/,/g) ?? []).length;
  const semis = (first.match(/;/g) ?? []).length;
  return semis > commas ? ';' : ',';
}

/** Split CSV text into rows of cells. Handles quotes, "" inside quotes and new lines in quotes. */
export function parseCsv(input) {
  const text = String(input ?? '').replace(/^﻿/, '');
  const delim = detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

/** Which column holds which field: { name: 0, category: 1, ... } (missing fields left out). */
export function matchColumns(headerRow = []) {
  const map = {};
  headerRow.forEach((h, idx) => {
    const n = norm(h);
    for (const field of IMPORT_FIELDS) {
      if (map[field] === undefined && HEADER_ALIASES[field].includes(n)) {
        map[field] = idx;
        break;
      }
    }
  });
  return map;
}

/** 'kg' | 'bag' | 'piece' | 'litre' | 'box', 'piece' when empty, null when not recognised. */
export function normalizeUnit(raw) {
  const n = norm(raw).replace(/\.$/, '');
  if (!n) return 'piece';
  return Object.keys(UNIT_ALIASES).find((u) => UNIT_ALIASES[u].includes(n)) ?? null;
}

/** "Rs. 1,200.50" -> 1200.5; '' -> null; not a number -> NaN. */
export function parseAmount(raw) {
  const s = String(raw ?? '').trim().replace(/,/g, '');
  if (!s) return null;
  // one number, optionally with a currency word or symbol around it
  const m = s.match(/^[^\d-]*?(-?\d+(?:\.\d+)?)[^\d]*$/);
  return m ? Number(m[1]) : NaN;
}

const lower = (s) => String(s ?? '').trim().toLowerCase();

/**
 * Read and check an import. Errors are i18n keys with values, so the screen can
 * explain each problem in plain words.
 * existing: { names, skus, barcodes } already in the shop (any case).
 * Returns { missingColumns, tooMany, rows: [{ line, values, errors }] }.
 */
export function readImport(text, existing = {}) {
  const all = parseCsv(text);
  if (all.length === 0) return { missingColumns: [], tooMany: false, rows: [], empty: true };

  const columns = matchColumns(all[0]);
  const missingColumns = REQUIRED_FIELDS.filter((f) => columns[f] === undefined);
  if (missingColumns.length) return { missingColumns, tooMany: false, rows: [], empty: false };

  const body = all.slice(1);
  const names = new Set((existing.names ?? []).map(lower));
  const skus = new Set((existing.skus ?? []).map(lower).filter(Boolean));
  const barcodes = new Set((existing.barcodes ?? []).map(lower).filter(Boolean));
  const seen = { name: new Map(), sku: new Map(), barcode: new Map() };

  const rows = body.slice(0, MAX_IMPORT_ROWS).map((cells, i) => {
    const line = i + 2; // spreadsheet row number (header is row 1)
    const get = (f) => (columns[f] === undefined ? '' : (cells[columns[f]] ?? '').trim());
    const rawUnit = get('unit');
    const values = {
      name: get('name'),
      category: get('category'),
      unit: normalizeUnit(rawUnit),
      costPrice: parseAmount(get('costPrice')),
      sellingPrice: parseAmount(get('sellingPrice')),
      sku: get('sku').toUpperCase(),
      barcode: get('barcode'),
    };
    const errors = [];
    const add = (key, v = {}) => errors.push({ key: `setup.import.errors.${key}`, values: v });

    if (!values.name) add('nameMissing');
    else if (values.name.length < 2) add('nameShort');
    else if (names.has(lower(values.name))) add('nameExists');
    else if (seen.name.has(lower(values.name))) add('nameTwice', { line: seen.name.get(lower(values.name)) });

    if (!values.category) add('categoryMissing');
    if (values.unit === null) add('unitUnknown', { unit: rawUnit });

    for (const f of ['costPrice', 'sellingPrice']) {
      if (values[f] === null) add(`${f}Missing`);
      else if (!Number.isFinite(values[f]) || values[f] < 0) add(`${f}Invalid`, { value: get(f) });
    }
    const priceOk = (v) => Number.isFinite(v) && v >= 0;
    if (priceOk(values.costPrice) && priceOk(values.sellingPrice) && isBelowCost(values.costPrice, values.sellingPrice)) {
      add('sellingBelowCost');
    }

    for (const f of ['sku', 'barcode']) {
      const v = lower(values[f]);
      if (!v) continue;
      if ((f === 'sku' ? skus : barcodes).has(v)) add(`${f}Taken`, { value: values[f] });
      else if (seen[f].has(v)) add(`${f}Twice`, { value: values[f], line: seen[f].get(v) });
    }

    if (values.name && !seen.name.has(lower(values.name))) seen.name.set(lower(values.name), line);
    for (const f of ['sku', 'barcode']) {
      const v = lower(values[f]);
      if (v && !seen[f].has(v)) seen[f].set(v, line);
    }
    return { line, values, errors };
  });

  return { missingColumns: [], tooMany: body.length > MAX_IMPORT_ROWS, rows, empty: body.length === 0 };
}

/** Category names used by good rows that the shop doesn't have yet (first spelling wins). */
export function categoriesToCreate(rows, existingCategories = []) {
  const have = new Set(existingCategories.map((c) => lower(c.name)));
  const out = new Map();
  for (const r of rows) {
    if (r.errors.length) continue;
    const k = lower(r.values.category);
    if (k && !have.has(k) && !out.has(k)) out.set(k, r.values.category.trim());
  }
  return [...out.values()];
}

/** POST /items body for a good row, given the category ids by lower-case name. */
export function itemPayload(row, categoryIdByName) {
  const v = row.values;
  return {
    name: v.name,
    categoryId: categoryIdByName.get(lower(v.category)),
    unit: v.unit,
    costPrice: v.costPrice,
    sellingPrice: v.sellingPrice,
    ...(v.sku ? { sku: v.sku } : {}),
    ...(v.barcode ? { barcode: v.barcode } : {}),
  };
}
