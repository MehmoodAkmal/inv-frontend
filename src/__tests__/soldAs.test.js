import { describe, it, expect, beforeEach } from 'vitest';
import i18n, { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { buildSalePayload } from '../pages/counter/cartMath';
import { cartSums, keyOf, lineMoney, packPriceAt, qtyForAmount, unitsInCart, withSoldAs } from '../pages/counter/cartLines';
import { counterProblem } from '../pages/counter/checkoutRules';
import { applySaleToCatalog } from '../pages/counter/offline/catalogCache';
import { receiptFromCart, receiptFromSale } from '../pages/counter/receipt';
import { linesSummary, todayRows } from '../pages/counter/todaySales';
import { cartReducer, emptyCart, followCatalog, repricedLines } from '../pages/counter/useCart';
import { refundFor, returnableItems } from '../pages/sales/returnUtils';
import { priceLines } from '../pages/sales/review/reviewUtils';
import { buildPayload, dearerThanLoose, initialForm, validateProduct } from '../pages/stock/products/productFormUtils';
import { receiptHtml } from '../utils/printReceipt';
import { howMuch, soldText } from '../utils/saleLine';

// Selling by amount and in whole packs (plans/loose-sale.md, releases 3 and 4).
// The numbers in brackets are the examples of section 6.

const SUGAR = { id: 'i1', name: 'Sugar', unit: 'kg', sellingPrice: 160, stock: 500, pack: { name: 'bag', size: 50, price: 7700 } };
const BISCUIT = { id: 'i2', name: 'Biscuit', unit: 'piece', sellingPrice: 50, stock: 100, pack: { name: 'carton', size: 24, price: 1150 } };
const FISH = { id: 'i3', name: 'Fish', unit: 'kg', sellingPrice: 800, openPrice: true, minPrice: 700, stock: 100, pack: { name: 'packet', size: 5 } };
const run = (...actions) => actions.reduce(cartReducer, emptyCart());
const add = (item, how) => ({ type: 'add', item, ...how });
const rs = (item, amount) => add(item, { amount, qty: qtyForAmount(amount, item.sellingPrice) });
const catalog = (...items) => Object.fromEntries(items.map((i) => [i.id, i]));
const reprice = (...items) => ({ type: 'reprice', items: catalog(...items) });
const body = (cart) => {
  const totals = cartSums(cart.lines, cart.discount);
  return withSoldAs(buildSalePayload({ branchId: 'b1', lines: cart.lines, totals, payment: cart.payment }), cart.lines);
};
const t = i18n.t.bind(i18n);
const plain = (s) => s.replace(/[⁦-⁩]/g, '');

beforeEach(() => setLanguage('en'));

describe('by amount', () => {
  it('rounds the weight down to a gram and keeps the exact total (6, 7, 12)', () => {
    expect([[50, 160], [100, 160], [50, 60000], [40, 160], [0.29, 1]].map(([a, p]) => qtyForAmount(a, p))).toEqual([0.312, 0.625, 0, 0.25, 0.29]);
    const cart = run(rs(SUGAR, 50));
    expect(cart.lines[0]).toMatchObject({ qty: 0.312, amount: 50, price: 160 });
    expect(lineMoney(cart.lines[0])).toBe(50);
    expect(cartSums(cart.lines, cart.discount)).toEqual({ subtotal: 50, discount: 0, total: 50, count: 0.312 });
    expect(body(cart)).toMatchObject({ amountPaid: 50, items: [{ itemId: 'i1', quantity: 0.312, sellingPrice: 160, amount: 50 }] });
  });

  it('the amount always fits the weight the way the server checks it', () => {
    for (const price of [0.5, 1, 7.77, 33.33, 159.99, 160, 1160, 9999.99]) {
      for (const amount of [1, 10, 49.99, 50, 333.33, 1000]) {
        const qty = qtyForAmount(amount, price);
        const above = amount - qty * price;
        expect(above >= -1e-6 && above <= price * 0.001 + 1e-6, `${amount} at ${price}`).toBe(true);
      }
    }
  });

  it('Rs 40 more is one line of Rs 90 with 562 g (8)', () => {
    const cart = run(rs(SUGAR, 50), rs(SUGAR, 40));
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ amount: 90, qty: 0.562 });
  });

  it('a weight added to an amount, or the other way, keeps what was said for each', () => {
    for (const actions of [[rs(SUGAR, 50), add(SUGAR, { qty: 0.25 })], [add(SUGAR, { qty: 0.25 }), rs(SUGAR, 50)]]) {
      expect(run(...actions).lines[0]).toMatchObject({ amount: 90, qty: 0.562 });
    }
  });

  it('a weight typed by hand, or + and −, makes it a normal line', () => {
    for (const action of [{ type: 'setQty', itemId: 'i1', qty: 0.5 }, { type: 'step', key: 'i1', delta: 1 }]) {
      const [line] = run(rs(SUGAR, 50), action).lines;
      expect(line).not.toHaveProperty('amount');
      expect(body({ ...emptyCart(), lines: [line] }).items[0]).not.toHaveProperty('amount');
    }
    expect(run(add(SUGAR), { type: 'setAmount', key: 'i1', amount: 50 }).lines[0]).toMatchObject({ amount: 50, qty: 0.312 });
    const before = run(add(SUGAR));
    expect(cartReducer(before, { type: 'setAmount', key: 'i1', amount: 0.05 })).toBe(before);
  });

  it('a new price keeps the Rs 50, changes the weight and asks to weigh again (11)', () => {
    const before = run(rs(SUGAR, 50));
    const dearer = { ...SUGAR, sellingPrice: 170 };
    const after = cartReducer(before, reprice(dearer));
    expect(after.lines[0]).toMatchObject({ amount: 50, qty: 0.294, price: 170, weighAgain: true });
    expect(repricedLines(before.lines, catalog(dearer))).toEqual([{ itemId: 'i1', name: 'Sugar', price: 170, amount: 50, qty: 0.294, unit: 'kg' }]);
    expect(cartReducer(after, reprice(dearer))).toBe(after); // settles
    expect(JSON.stringify(body(after))).not.toContain('weighAgain');
    expect(cartReducer(after, { type: 'setAmount', key: 'i1', amount: 50 }).lines[0]).not.toHaveProperty('weighAgain');
    // Not even a gram at the new price: the weight stays, at the price of the shop
    expect(cartReducer(before, reprice({ ...SUGAR, sellingPrice: 90000 })).lines[0]).not.toHaveProperty('amount');
  });

  it('a price agreed again on an open product does the same', () => {
    const cart = run(rs(FISH, 400), { type: 'setPrice', key: 'i3', price: 1000 });
    expect(cart.lines[0]).toMatchObject({ amount: 400, qty: 0.4, price: 1000, weighAgain: true });
  });

  it('lowest price and discount limit work on the total', () => {
    const check = (cart, limit) => {
      const totals = cartSums(cart.lines, cart.discount);
      return counterProblem({ lines: cart.lines, branchId: 'b1', totals, payment: cart.payment, discount: cart.discount, limit, online: true });
    };
    const off = (value) => ({ type: 'discount', patch: { value } });
    expect(check(run(rs(FISH, 400)), 50)).toBeNull();
    expect(check(run(rs(FISH, 400), { type: 'setPrice', key: 'i3', price: 650 }), 50)).toBe('priceBelowLowest');
    expect(check(run(rs(FISH, 400), off('51')), 50)).toBe('discountTooLow'); // 0.5 kg may not go under 350
    expect(check(run(rs(SUGAR, 50), off('2.50')), 5)).toBeNull();
    expect(check(run(rs(SUGAR, 50), off('2.51')), 5)).toBe('overLimit');
  });
});

describe('whole packs', () => {
  it('a bag has its own line, price and key; loose sugar is another line (13, 14)', () => {
    const cart = run(add(SUGAR, { packs: 1 }), add(SUGAR, { qty: 20 }));
    expect(cart.lines.map(keyOf)).toEqual(['i1:pack', 'i1']);
    expect(cartSums(cart.lines, cart.discount).total).toBe(10900);
    expect(unitsInCart(cart.lines, 'i1')).toBe(70);
    expect(body(cart).items).toEqual([
      { itemId: 'i1', quantity: 50, sellingPrice: 154, packs: 1, packPrice: 7700 },
      { itemId: 'i1', quantity: 20, sellingPrice: 160 },
    ]);
  });

  it('the stock saved on the device goes down in kg', () => {
    const cart = run(add(SUGAR, { packs: 2 }), rs(SUGAR, 50), add(BISCUIT, { packs: 1 }));
    const after = applySaleToCatalog({ items: catalog(SUGAR, BISCUIT), customers: {} }, { items: body(cart).items });
    expect(after.items.i1.stock).toBeCloseTo(399.688, 6);
    expect(after.items.i2.stock).toBe(76);
  });

  it('without a price of its own a bag costs size × price; an open one what was agreed', () => {
    expect(packPriceAt({ ...SUGAR, pack: { name: 'bag', size: 49.5 } }, 159.99)).toBe(7919.51); // rounded as the server does
    expect(run(add(FISH, { packs: 1 })).lines[0]).toMatchObject({ price: 4000, listPrice: 4000, minPrice: 3500, open: true, agreed: false });
    expect(run(add(FISH, { packs: 1, unitPrice: 750 })).lines[0]).toMatchObject({ price: 3750, agreed: true });
    expect(run(add({ ...FISH, sellingPrice: 0 }, { packs: 1 })).lines[0].price).toBeNull();
    // Even when an old catalog still has a pack price on it
    expect(run(add({ ...FISH, pack: { ...FISH.pack, price: 1 } }, { packs: 1 })).lines[0].price).toBe(4000);
  });

  it('counts whole packs: +, −, the box, and one line however often it is added', () => {
    const cart = run(add(SUGAR, { packs: 1 }), add(SUGAR, { packs: 2 }), { type: 'step', key: 'i1:pack', delta: 1 });
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0].qty).toBe(4);
    expect(cartReducer(cart, { type: 'setQty', key: 'i1:pack', qty: 2.7 }).lines[0].qty).toBe(2);
    // An action for the loose line does not touch the bag
    expect(cartReducer(cart, { type: 'setQty', itemId: 'i1', qty: 9 })).toBe(cart);
  });

  it('remove and select go by line', () => {
    const cart = run(add(SUGAR, { qty: 1 }), add(SUGAR, { packs: 1 }));
    expect(cart.selectedId).toBe('i1:pack');
    const left = cartReducer(cart, { type: 'remove', key: 'i1:pack' });
    expect(left.lines.map(keyOf)).toEqual(['i1']);
    expect(left.selectedId).toBe('i1');
  });

  it('replaces the loose line it was chosen for', () => {
    const cart = run(add(SUGAR, { qty: 50 }), add(SUGAR, { packs: 1, replace: 'i1' }));
    expect(cart.lines.map(keyOf)).toEqual(['i1:pack']);
  });

  describe('the owner changes the product while a cart is open', () => {
    const cart = () => run(add(SUGAR, { packs: 1 }), add(SUGAR, { qty: 0.25 }));
    const change = (item) => ({ next: cartReducer(cart(), reprice(item)), told: repricedLines(cart().lines, catalog(item)) });

    it('nothing different: the same cart', () => {
      const same = cart();
      expect(cartReducer(same, reprice(structuredClone(SUGAR)))).toBe(same);
    });

    it('another bag price, or its own price taken away', () => {
      const { next, told } = change({ ...SUGAR, pack: { ...SUGAR.pack, price: 7800 } });
      expect(next.lines[0]).toMatchObject({ price: 7800, listPrice: 7800, qty: 1 });
      expect(told).toEqual([{ itemId: 'i1', name: 'Sugar', price: 7800, pack: { name: 'bag', size: 50, unit: 'kg' } }]);
      expect(change({ ...SUGAR, pack: { name: 'bag', size: 50 } }).next.lines[0].price).toBe(8000);
    });

    it('another size: a bag stays a bag', () => {
      const { next, told } = change({ ...SUGAR, pack: { name: 'packet', size: 48, price: 7700 } });
      expect(next.lines[0]).toMatchObject({ qty: 1, unit: 'packet', pack: { name: 'packet', size: 48, unit: 'kg' } });
      expect(told).toHaveLength(1);
      expect(cartReducer(next, reprice({ ...SUGAR, pack: { name: 'packet', size: 48, price: 7700 } }))).toBe(next);
    });

    it('no pack any more: the same goods, loose, on one line', () => {
      const { next, told } = change({ ...SUGAR, pack: undefined });
      expect(next.lines).toEqual([expect.objectContaining({ itemId: 'i1', unit: 'kg', price: 160, qty: 50.25 })]);
      expect(next.selectedId).toBe('i1');
      expect(told).toEqual([{ itemId: 'i1', name: 'Sugar', price: 160, packGone: true, qty: 50, unit: 'kg' }]);
      expect(followCatalog(next.lines, catalog({ ...SUGAR, pack: undefined }))).toBe(next.lines);
    });

    it('an agreed price of a whole pack stays', () => {
      const open = run(add(FISH, { packs: 1 }), { type: 'setPrice', key: 'i3:pack', price: 3900 });
      expect(cartReducer(open, reprice({ ...FISH, sellingPrice: 900 })).lines[0]).toMatchObject({ price: 3900, listPrice: 4500 });
    });
  });
});

describe('a cart without any of it', () => {
  it('sends exactly the body it sent before', () => {
    const cart = run(add({ ...SUGAR, pack: undefined }, { qty: 1.5 }));
    const lines = cart.lines;
    const old = buildSalePayload({ branchId: 'b1', lines, totals: cartSums(lines, cart.discount), payment: cart.payment });
    expect(withSoldAs(old, lines)).toBe(old);
    expect(lines[0]).toEqual({ itemId: 'i1', name: 'Sugar', sku: null, unit: 'kg', listPrice: 160, price: 160, qty: 1.5 });
  });
});

const cartReceipt = (cart) =>
  receiptFromCart({
    key: 'k1', lines: cart.lines, totals: cartSums(cart.lines, cart.discount), payment: { type: 'cash' }, cash: { given: 1, change: 0 }, branchId: 'b1', branchName: 'Lahore', soldAt: '2026-12-30T10:00:00.000Z',
  });
const SALE = {
  _id: 'sale12345678', createdAt: new Date().toISOString(), paymentType: 'cash', subtotal: 7790, discount: 0, totalAmount: 7790, amountPaid: 7790,
  items: [
    { _id: 'x1', itemId: 'i1', itemName: 'Sugar', quantity: 50, sellingPrice: 154, lineTotal: 7700, packs: 1, packName: 'bag', packSize: 50, packPrice: 7700 },
    { _id: 'x2', itemId: 'i1', itemName: 'Sugar', quantity: 0.312, sellingPrice: 160, lineTotal: 50, amount: 50 },
    { _id: 'x3', itemId: 'i2', itemName: 'Tea', quantity: 2, sellingPrice: 20, lineTotal: 40 },
  ],
};

describe('receipts and lists', () => {
  const cells = (receipt) => {
    const doc = new DOMParser().parseFromString(receiptHtml({ sale: receipt }), 'text/html');
    return [...doc.querySelectorAll('.receipt-table tbody tr')].filter((r) => r.children.length === 3).map((r) => [...r.children].map((c) => plain(c.textContent)));
  };

  it('from the cart: "1 bag (50 kg)" at the price of a bag, "312 g" for exactly Rs 50', () => {
    const receipt = cartReceipt(run(add(SUGAR, { packs: 1 }), rs(SUGAR, 50), add(BISCUIT, { packs: 2 }), add(BISCUIT)));
    expect(cells(receipt)).toEqual([
      ['1 bag (50 kg)', '7,700.00', '7,700.00'],
      ['312 g', '160.00', '50.00'],
      ['2 cartons (48 pieces)', '1,150.00', '2,300.00'],
      ['1 piece', '50.00', '50.00'],
    ]);
  });

  it('a reprint, where the unit is not known; an old line looks as before', () => {
    expect(cells(receiptFromSale(SALE))).toEqual([['1 bag', '7,700.00', '7,700.00'], ['0.312', '160.00', '50.00'], ['2', '20.00', '40.00']]);
    expect(receiptFromSale(SALE).lineItems[2]).toEqual({ itemId: 'i2', itemName: 'Tea', quantity: 2, sellingPrice: 20, lineTotal: 40 });
  });

  it('in Urdu', () => {
    setLanguage('ur');
    expect(cells(cartReceipt(run(add(SUGAR, { packs: 2 }), rs(SUGAR, 50)))).map((c) => c[0])).toEqual(['2 بوریاں (100 کلو)', '312 گرام']);
  });

  it("today's sales", () => {
    const [row] = todayRows([SALE], [], 'b1');
    expect(linesSummary(row.lines, (n) => `+${n}`, (l) => soldText(l, t))).toBe('Sugar × 1 bag, Sugar × 0.312 +1');
    const receipt = cartReceipt(run(add(SUGAR, { packs: 1 }), rs(SUGAR, 50)));
    const [queued] = todayRows([], [{ key: 'q', branchId: 'b1', soldAt: new Date().toISOString(), payload: { paymentType: 'cash' }, receipt }], 'b1');
    expect(linesSummary(queued.lines, () => '', (l) => soldText(l, t))).toBe('Sugar × 1 bag (50 kg), Sugar × 312 g');
  });

  it('sales waiting to be sent', () => {
    const { lineItems } = cartReceipt(run(add(SUGAR, { packs: 1 }), rs(SUGAR, 50), add(BISCUIT)));
    expect(lineItems.map((l) => howMuch(l, t))).toEqual(['1 bag (50 kg)', '312 g', 1]);
  });

  it('sales to review say how it was sold', () => {
    expect(priceLines({ items: SALE.items.map((l) => ({ ...l, listPrice: 170 })) })).toEqual([
      { itemName: 'Sugar', sellingPrice: 154, listPrice: 170, packs: 1, packName: 'bag', packPrice: 7700, quantity: 50 },
      { itemName: 'Sugar', sellingPrice: 160, listPrice: 170, amount: 50, quantity: 0.312 },
      { itemName: 'Tea', sellingPrice: 20, listPrice: 170 },
    ]);
  });
});

describe('returns', () => {
  const sale = (items, extra = {}) => {
    const subtotal = items.reduce((s, l) => s + l.lineTotal, 0);
    return { subtotal, discount: 0, totalAmount: subtotal, returnedAmount: 0, items, ...extra };
  };
  const [BAG, RS50, TEA] = SALE.items;

  it('every line of a product with a pack or an amount is its own row; others are grouped as before', () => {
    const rows = returnableItems(sale([BAG, RS50, TEA, { ...TEA, _id: 'x4' }]));
    expect(rows.map((r) => [r.key, r.itemId, r.saleLineId, r.max])).toEqual([['x1', 'i1', 'x1', 50], ['x2', 'i1', 'x2', 0.312], ['i2', 'i2', undefined, 4]]);
  });

  it('Rs 50 comes back as Rs 50, in one go or in parts (9, 10)', () => {
    expect(refundFor(sale([RS50]), { x2: 0.312 }).refund).toBe(50);
    expect(refundFor(sale([RS50]), { x2: 0.1 }).refund).toBe(16.03);
    expect(refundFor(sale([{ ...RS50, returnedQuantity: 0.1 }], { returnedAmount: 16.03 }), { x2: 0.212 }).refund).toBe(33.97);
  });

  it('10 kg from a bag at the price that was paid (16, 17)', () => {
    expect(refundFor(sale([BAG, TEA]), { x1: 10 }).refund).toBe(1540);
    const bag48 = { ...BAG, quantity: 48, packSize: 48, sellingPrice: 7700 / 48 };
    expect(refundFor(sale([bag48, TEA]), { x1: 10 }).refund).toBe(1604.17);
    expect(refundFor(sale([{ ...bag48, returnedQuantity: 10 }, TEA], { returnedAmount: 1604.17 }), { x1: 38 }).refund).toBe(6095.83);
  });

  it('the line that is named is the one that comes back, with its share of the discount', () => {
    const loose = { _id: 'x9', itemId: 'i1', itemName: 'Sugar', quantity: 20, sellingPrice: 160, lineTotal: 3200 };
    const mixed = sale([BAG, loose], { discount: 1090, totalAmount: 9810 });
    expect(refundFor(mixed, { x9: 10 })).toMatchObject({ gross: 1600, discountShare: 160, refund: 1440 });
    expect(refundFor(mixed, { x1: 10 })).toMatchObject({ gross: 1540, discountShare: 154, refund: 1386 });
    expect(refundFor(mixed, { x1: 50, x9: 20 })).toMatchObject({ refund: 9810, completes: true });
  });
});

describe('product form: price of a whole pack', () => {
  const ITEM = { _id: 'i1', name: 'Sugar', categoryId: 'c1', unit: 'kg', costPrice: 140, sellingPrice: 160, pack: SUGAR.pack };
  const start = (patch) => initialForm({ item: { ...ITEM, ...patch } });
  const send = (form, initial = start()) => buildPayload(form, { isEdit: true, initial });
  const errors = (patch, initial = start()) => validateProduct({ ...initial, ...patch }, { initial });

  it('goes with the pack, only when something changed', () => {
    expect(start().packPrice).toBe('7700');
    expect(send(start())).not.toHaveProperty('pack');
    expect(send({ ...start(), packPrice: '7800' }).pack).toEqual({ name: 'bag', size: 50, price: 7800 });
    expect(send({ ...start(), packPrice: '' }).pack).toEqual({ name: 'bag', size: 50 });
    expect(send({ ...start(), packSize: '48' }).pack).toEqual({ name: 'bag', size: 48, price: 7700 });
  });

  it('not for a daily or open product', () => {
    for (const type of ['dailyRate', 'openPrice']) {
      expect(send({ ...start(), [type]: true }).pack).toEqual({ name: 'bag', size: 50 });
      expect(errors({ [type]: true, packPrice: '1' })).toEqual({});
    }
  });

  it('above 0 and not below the cost, but an untouched old one never blocks', () => {
    expect(errors({ packPrice: '7000' })).toEqual({});
    expect(errors({ packPrice: '6999.99' })).toEqual({ packPrice: 'validation.priceBelowCost' });
    expect(errors({ packPrice: '0' })).toEqual({ packPrice: 'packPrice' });
    expect(errors({ costPrice: '155' })).toEqual({ packPrice: 'validation.priceBelowCost' });
    const old = start({ costPrice: 155 });
    expect(errors({ name: 'Sugar fine' }, old)).toEqual({});
    // Shown as 7,000.00: the cost of a bag counts with 2 decimals too
    expect(errors({ costPrice: String(7000 / 48), packSize: '48', packPrice: '7000' })).toEqual({});
    expect(validateProduct({ ...start(), packPrice: '1' }, { initial: start(), costHidden: true })).toEqual({});
  });

  it('says when a bag costs more than the same goods loose', () => {
    expect(dearerThanLoose({ ...start(), packPrice: '8000' })).toBeNull();
    expect(dearerThanLoose({ ...start(), packPrice: '8000.01' })).toBe(8000);
    expect(dearerThanLoose({ ...start(), packPrice: '9000', dailyRate: true })).toBeNull();
  });
});

it('every new text is in both languages, with the same {{placeholders}}', () => {
  const get = (o, path) => path.split('.').reduce((x, k) => x[k], o);
  const marks = (s) => (s.match(/{{\w+}}/g) ?? []).sort();
  const packs = ['wholePrice', 'wholeCosts', 'wholeCount'].flatMap((g) => Object.keys(en.packs[g]).map((k) => `packs.${g}.${k}`));
  for (const key of [
    ...packs, 'counter.weight.byAmount', 'counter.weight.tooSmall', 'counter.weight.priceFirst', 'counter.weight.again', 'counter.cart.addPack', 'counter.cart.overStockPacks',
    'counter.msg.onlyLeftPacks', 'counter.msg.packUpdated', 'counter.msg.packGone', 'counter.errors.amountMismatch', 'counter.errors.packChanged', 'productForm.pack.priceHint',
    'productForm.pack.dearer', 'productForm.errors.packPrice', 'salesPage.detail.byAmount', 'salesReview.packLine', 'salesReview.amountLine', 'returns.packHint',
  ]) {
    expect(get(ur, key), key).toMatch(/[؀-ۿ]/);
    expect(marks(get(ur, key)), key).toEqual(marks(get(en, key)));
  }
});
