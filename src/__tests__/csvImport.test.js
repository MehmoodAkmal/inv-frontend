import { describe, it, expect } from 'vitest';
import { categoriesToCreate, itemPayload, matchColumns, normalizeUnit, parseAmount, parseCsv, readImport } from '../pages/setup/csvImport';

const errorKeys = (row) => row.errors.map((e) => e.key.replace('setup.import.errors.', ''));

describe('parseCsv', () => {
  it('reads commas, quotes, doubled quotes, new lines inside quotes and CRLF', () => {
    const text = '﻿name,category\r\n"Urea, 50kg","Fert ""A"""\r\n"Two\nlines",Seeds\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ['name', 'category'],
      ['Urea, 50kg', 'Fert "A"'],
      ['Two\nlines', 'Seeds'],
    ]);
  });

  it('reads rows pasted from Excel (tabs) and semicolon files', () => {
    expect(parseCsv('name\tcost price\nUrea\t4,200')).toEqual([['name', 'cost price'], ['Urea', '4,200']]);
    expect(parseCsv('name;price\nUrea;4900')).toEqual([['name', 'price'], ['Urea', '4900']]);
  });
});

describe('column matching and values', () => {
  it('accepts common header spellings in any order', () => {
    expect(matchColumns(['Selling_Price', 'Product Name', 'COST', 'Group', 'UOM', 'Bar Code', 'Item Code'])).toEqual({
      sellingPrice: 0, name: 1, costPrice: 2, category: 3, unit: 4, barcode: 5, sku: 6,
    });
  });

  it('understands units and money written the way shops write them', () => {
    expect(normalizeUnit('')).toBe('piece');
    expect(normalizeUnit('PCS')).toBe('piece');
    expect(normalizeUnit('Kgs')).toBe('kg');
    expect(normalizeUnit('Liter')).toBe('litre');
    expect(normalizeUnit('dozen')).toBeNull();
    expect(parseAmount('Rs. 1,200.50')).toBe(1200.5);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('free')).toBeNaN();
  });
});

describe('readImport', () => {
  it('says which required columns are missing', () => {
    const r = readImport('name,unit\nUrea,bag');
    expect(r.missingColumns).toEqual(['category', 'costPrice', 'sellingPrice']);
    expect(r.rows).toEqual([]);
  });

  it('checks every row and explains each problem in plain words', () => {
    const text = [
      'name,category,unit,cost price,selling price,sku,barcode',
      'Urea 50kg,Fertilizer,bag,4200,4900,UREA-1,111',
      ',Fertilizer,bag,1,2,,',
      'DAP,,dozen,abc,,,',
      'urea 50KG,Fertilizer,bag,1,2,,',
      'Seed,Seeds,kg,-5,10,urea-1,111',
      'Spray,Pesticides,litre,900,1200,OLD-1,999',
      'Old one,Seeds,kg,1,2,,',
    ].join('\n');
    const r = readImport(text, { names: ['Old One'], skus: ['OLD-1'], barcodes: ['999'] });
    expect(r.missingColumns).toEqual([]);
    expect(r.rows.map((x) => x.line)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(errorKeys(r.rows[0])).toEqual([]);
    expect(r.rows[0].values).toMatchObject({ name: 'Urea 50kg', unit: 'bag', costPrice: 4200, sellingPrice: 4900, sku: 'UREA-1', barcode: '111' });
    expect(errorKeys(r.rows[1])).toEqual(['nameMissing']);
    expect(errorKeys(r.rows[2])).toEqual(['categoryMissing', 'unitUnknown', 'costPriceInvalid', 'sellingPriceMissing']);
    expect(r.rows[2].errors[1].values).toEqual({ unit: 'dozen' });
    expect(errorKeys(r.rows[3])).toEqual(['nameTwice']);
    expect(r.rows[3].errors[0].values).toEqual({ line: 2 });
    expect(errorKeys(r.rows[4])).toEqual(['costPriceInvalid', 'skuTwice', 'barcodeTwice']);
    expect(errorKeys(r.rows[5])).toEqual(['skuTaken', 'barcodeTaken']);
    expect(errorKeys(r.rows[6])).toEqual(['nameExists']);
  });

  it('skips a row that sells below cost, and lets equal prices through', () => {
    const r = readImport('name,category,cost price,selling price\nUrea,Fertilizer,4200,4100\nDAP,Fertilizer,5000,5000\nSeed,Seeds,abc,10', {});
    expect(errorKeys(r.rows[0])).toEqual(['sellingBelowCost']);
    expect(errorKeys(r.rows[1])).toEqual([]);
    // a price that is not a number is reported as such, not as below cost
    expect(errorKeys(r.rows[2])).toEqual(['costPriceInvalid']);
  });

  it('lists new categories once (any spelling) and builds the item body', () => {
    const r = readImport('name,category,cost price,selling price\nA1,Seeds,1,2\nA2,seeds,1,2\nA3,Fertilizer,1,2\nA4,Tools,x,2', {});
    expect(categoriesToCreate(r.rows, [{ name: 'fertilizer' }])).toEqual(['Seeds']);
    expect(itemPayload(r.rows[0], new Map([['seeds', 'c9']]))).toEqual({
      name: 'A1', categoryId: 'c9', unit: 'piece', costPrice: 1, sellingPrice: 2,
    });
  });
});
