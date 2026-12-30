import { describe, it, expect, beforeEach } from 'vitest';
import i18n, { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { PACK_NAMES, packCostText, packOf, packText, packsToQty, splitPacks, unitCost, unitCountText } from '../utils/packs';
import {
  buildPayload, initialForm, shownPackCost, validateProduct, withCost, withPackCost, withPackOn, withPackSize, withUnit,
} from '../pages/stock/products/productFormUtils';
import {
  buildPurchase, buildStockInRequests, followPack, lineBoxes, lineCost, lineQty, lineSellsBelowCost, lineValue, stockInTotal, switchLine, validateStockIn,
} from '../pages/stock/stockin/stockInUtils';
import { cartReducer, emptyCart } from '../pages/counter/useCart';

const SUGAR = { _id: 'i1', name: 'Sugar', categoryId: 'c1', unit: 'kg', costPrice: 7000 / 48, sellingPrice: 160, pack: { name: 'bag', size: 48 } };
const kg = (size = 50) => ({ unit: 'kg', pack: { name: 'bag', size } });
const biscuits = { unit: 'piece', pack: { name: 'carton', size: 24 } };
const plain = (s) => s?.replace(/[⁦-⁩]/g, '');
const text = (qty, item) => plain(packText(qty, item, i18n.t.bind(i18n)) ?? undefined) ?? null;

beforeEach(() => setLanguage('en'));

describe('a quantity in packs', () => {
  it('whole packs and the rest', () => {
    expect(splitPacks(170, 50)).toEqual({ packs: 3, rest: 20, negative: false });
    expect(splitPacks(148.5, 49.5)).toEqual({ packs: 3, rest: 0, negative: false });
    expect(splitPacks(0.3, 0.1)).toEqual({ packs: 3, rest: 0, negative: false }); // no 0.1 + 0.2 noise
    expect(packsToQty(3, 49.5)).toBe(148.5);
    expect(packsToQty(3, 0.1)).toBe(0.3);
  });

  it('is said in words, with the right plural', () => {
    expect(text(170, kg())).toBe('3 bags + 20 kg');
    expect(text(150, kg())).toBe('3 bags');
    expect(text(50, kg())).toBe('1 bag');
    expect(text(50.25, kg())).toBe('1 bag + 0.25 kg');
    expect(text(53, biscuits)).toBe('2 cartons + 5 pieces');
    expect(text(25, biscuits)).toBe('1 carton + 1 piece');
    expect(text(60000, kg())).toBe('1,200 bags');
    expect(text(17, { unit: 'litre', pack: { name: 'can', size: 16 } })).toBe('1 can + 1 litre');
  });

  it('says nothing for 0, less than one pack, or no pack: the plain number is enough', () => {
    for (const qty of [0, 20, 49.999, -20, null, undefined, '']) expect(text(qty, kg())).toBeNull();
    expect(text(170, { unit: 'kg' })).toBeNull();
    for (const pack of [null, { name: 'bag', size: 0 }, { name: 'sack', size: 50 }]) expect(packOf({ pack })).toBeNull();
  });

  it('keeps the minus on both parts of a stock below 0', () => {
    expect(text(-170, kg())).toBe('−3 bags − 20 kg');
    expect(text(-50, kg())).toBe('−1 bag');
  });

  it('in Urdu, one bag and more', () => {
    setLanguage('ur');
    expect(text(170, kg())).toBe('3 بوریاں + 20 کلو');
    expect(text(50, kg())).toBe('1 بوری');
    expect(text(53, biscuits)).toBe('2 کارٹن + 5 عدد');
    expect(unitCountText(1200, 'kg', i18n.t.bind(i18n))).toBe('1,200 کلو');
  });

  it('has every word in both languages, with the same {{placeholders}}', () => {
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[p + k, v]]));
    const urdu = Object.fromEntries(flat(ur.packs));
    for (const [key, words] of flat(en.packs)) {
      expect(urdu[key], key).toMatch(/[؀-ۿ]/);
      expect(urdu[key].match(/{{\w+}}/g), key).toEqual(words.match(/{{\w+}}/g));
    }
    for (const name of PACK_NAMES) for (const group of ['howMany', 'costOf', 'perPack', 'many']) expect(en.packs[group][name]).toBeTruthy();
    for (const key of ['unitWarning', 'unitWarningNoQty', 'pack.on', 'pack.name', 'pack.size', 'pack.costHint', 'errors.packName', 'errors.packSize', 'errors.packWhole']) {
      const at = (o) => key.split('.').reduce((x, k) => x[k], o.productForm);
      expect((at(ur).match(/{{\w+}}/g) ?? []).sort(), key).toEqual((at(en).match(/{{\w+}}/g) ?? []).sort());
    }
  });

  it('cost of one unit in full, cost of one pack in money', () => {
    expect(Number(unitCost('7000', 48)) * 240).toBe(35000);
    expect(packCostText(7000 / 48, 48)).toBe('7000');
    expect([unitCost('', 48), unitCost('7000', ''), unitCost('.', 48), packCostText('', 48), packCostText(5, '')]).toEqual(['', '', '', '', '']);
  });
});

describe('product form', () => {
  const start = () => initialForm({ item: SUGAR });
  const send = (form, options = {}) => buildPayload(form, { isEdit: true, initial: start(), ...options });

  it('a product without a pack sends exactly what it sent before', () => {
    expect(buildPayload(initialForm({ item: { ...SUGAR, pack: undefined } }), { isEdit: true, initial: initialForm({ item: { ...SUGAR, pack: undefined } }) })).not.toHaveProperty('pack');
    expect(buildPayload({ ...initialForm(), name: 'New', costPrice: '1', sellingPrice: '2' })).not.toHaveProperty('pack');
  });

  it('sends the pack only when it changed, whole; null takes it away', () => {
    expect(send(start())).not.toHaveProperty('pack');
    expect(send({ ...start(), name: 'Other' })).not.toHaveProperty('pack');
    expect(send(withPackSize(start(), '50')).pack).toEqual({ name: 'bag', size: 50 });
    expect(send({ ...start(), packName: 'packet' }).pack).toEqual({ name: 'packet', size: 48 });
    expect(send(withPackOn(start(), false)).pack).toBeNull();
    expect(send(withPackOn(withPackOn(start(), false), true))).not.toHaveProperty('pack');
  });

  it('sends it along with a new unit, or the server would drop it', () => {
    expect(send({ ...start(), unit: 'piece' }).pack).toEqual({ name: 'bag', size: 48 });
    expect(send(withPackOn({ ...start(), unit: 'piece' }, false)).pack).toBeNull();
  });

  it('the cost of a bag gives the full cost of a kg; the size typed later too', () => {
    let form = withPackOn({ ...initialForm(), unit: 'kg' }, true);
    expect(form.packName).toBe('bag');
    form = withPackSize(withPackCost(form, '7000'), '48');
    expect(Number(form.costPrice)).toBe(7000 / 48);
    expect(shownPackCost(form)).toBe('7000');
    form = withPackSize(form, '50');
    expect(form.costPrice).toBe('140');
    form = withCost(form, '150');
    expect(shownPackCost(form)).toBe('7500');
    expect(withPackSize(form, '40').costPrice).toBe('150'); // a cost of one kg is not changed by the size
    expect(withPackCost(form, '').costPrice).toBe('');
  });

  it('shows the bag cost of a saved product and leaves its own cost alone', () => {
    expect(shownPackCost(start())).toBe('7000');
    const odd = initialForm({ item: { ...SUGAR, costPrice: 145.83 } });
    expect(shownPackCost(odd)).toBe('6999.84');
    expect(withPackCost(withPackCost(odd, '69', odd.costPrice), '6999.84', odd.costPrice).costPrice).toBe('145.83');
  });

  it('checks the pack like the server', () => {
    const errors = (patch) => validateProduct({ ...start(), ...patch }, { initial: start() });
    expect(errors({})).toEqual({});
    expect(errors({ packSize: '49.5' })).toEqual({});
    for (const packSize of ['', '0', '.']) expect(errors({ packSize })).toEqual({ packSize: 'packSize' });
    expect(errors({ packSize: '49.5555' }).packSize).toBe('validation.qtyDecimals');
    expect(errors({ unit: 'piece', packSize: '49.5' }).packSize).toBe('packWhole');
    expect(errors({ unit: 'bag' }).packName).toBe('packName');
    expect(errors({ packOn: false, packSize: '' })).toEqual({});
  });
});

describe('a bill in bags', () => {
  const line = (patch) => ({ key: 'l1', itemId: 'i1', sellingPrice: '', lotCode: '', ...lineBoxes(SUGAR), ...patch });

  it('starts in bags with the last cost of a bag, or loose without a pack', () => {
    expect(line()).toMatchObject({ inPacks: true, packs: '', packCost: '7000', pack: { name: 'bag', size: 48 } });
    expect(lineBoxes({ costPrice: 12 })).toEqual({ quantity: '', costPrice: '12', savedCost: 12 });
    expect(lineBoxes({ ...SUGAR, costPrice: undefined }).packCost).toBe('');
  });

  it('5 bags at 7,000 are 240 kg for exactly 35,000, sent as bags', () => {
    const l = line({ packs: '5' });
    expect([lineQty(l), lineValue(l), stockInTotal([l, l])]).toEqual([240, 35000, 70000]);
    expect(buildPurchase({ branchId: 'b1', lines: [l] }).lines).toEqual([{ itemId: 'i1', packs: 5, packSize: 48, packCost: 7000 }]);
    expect(buildPurchase({ branchId: 'b1', lines: [switchLine(l, false)] }).lines).toEqual([{ itemId: 'i1', quantity: 240, costPrice: 7000 / 48 }]);
  });

  it('for POST /stock/add the same goods go in kg', () => {
    const [body] = buildStockInRequests({ branchId: 'b1', supplierId: 's1', lines: [line({ packs: '5' })], paid: 500 });
    expect(body).toEqual({ itemId: 'i1', branchId: 'b1', quantity: 240, costPrice: 7000 / 48, supplierId: 's1', paidAmount: 500 });
  });

  it('only whole bags; the cost and the loss warning count per bag', () => {
    const check = (patch) => validateStockIn({ branchId: 'b1', lines: [line(patch)] }).lines.l1;
    expect(check({ packs: '5' })).toBeUndefined();
    expect(check({ packs: '' })).toEqual({ quantity: 'stockIn.errors.quantity' });
    expect(check({ packs: '2.5' })).toEqual({ quantity: 'stockIn.errors.packsWhole' });
    expect(check({ packs: '5', packCost: '' })).toEqual({ costPrice: 'stockIn.errors.costPrice' });
    expect(lineValue(line({ packs: '2.5' }))).toBe(0);
    expect(lineSellsBelowCost(line({ packCost: '7680' }), SUGAR)).toBe(false);
    expect(lineSellsBelowCost(line({ packCost: '7700' }), SUGAR)).toBe(true);
  });

  it('switching keeps the goods; a part of a bag cannot become bags', () => {
    const l = line({ packs: '5' });
    const loose = switchLine(l, false);
    expect(loose).toMatchObject({ quantity: '240', costPrice: String(7000 / 48) });
    expect(switchLine(loose, true)).toMatchObject({ packs: '5', packCost: '7000' });
    expect(switchLine({ ...loose, quantity: '100' }, true)).toMatchObject({ packs: '', packCost: '7000' });
    expect(switchLine(line(), false).quantity).toBe('');
    expect(switchLine(l, true)).toBe(l);
  });

  it('follows a pack changed on the product, with the numbers typed', () => {
    const l = line({ packs: '5', packCost: '7100' });
    expect(followPack(l, SUGAR)).toBe(l);
    const now = followPack(l, { ...SUGAR, pack: { name: 'bag', size: 50 } });
    expect(now).toMatchObject({ packs: '5', packCost: '7100' });
    expect([lineQty(now), lineCost(now)]).toEqual([250, '142']);
    expect(followPack(l, { ...SUGAR, pack: undefined })).toMatchObject({ inPacks: false, pack: null, quantity: '240' });
  });
});

describe('cart', () => {
  it('adds a weight; a tap still adds 1', () => {
    const item = { id: 'i1', name: 'Sugar', unit: 'kg', sellingPrice: 160 };
    const add = (state, qty) => cartReducer(state, { type: 'add', item, ...(qty ? { qty } : {}) });
    const cart = add(add(add(emptyCart(), 0.25), 0.125), undefined);
    expect(cart.lines[0].qty).toBe(1.375);
    expect(cart.lines).toHaveLength(1);
  });
});

describe('product form: the unit is chosen after the switch', () => {
  const on = (unit) => withPackOn({ unit, packName: '', packSize: '' }, true);
  it('kg takes bags, pieces take cartons, until a size is typed', () => {
    expect(withUnit(on('piece'), 'kg').packName).toBe('bag');
    expect(withUnit(on('kg'), 'piece').packName).toBe('carton');
    expect(withUnit({ ...on('piece'), packSize: '24' }, 'kg').packName).toBe('carton');
  });
  it('without the switch nothing is chosen', () => {
    expect(withUnit({ unit: 'piece', packName: '', packSize: '' }, 'kg').packName).toBe('');
  });
});
