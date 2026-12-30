/**
 * "Sell this loose" (plans/loose-sale.md section 8): plain rules, no React.
 * All stock of a product counted in bags, boxes or pieces moves to a product
 * counted loose, at the same value. The old product is switched off.
 */
import { unitAllowsDecimals } from '../../../utils/quantity';
import { packOf, unitCost } from '../../../utils/packs';
import { buildPayload, initialForm, validateProduct } from '../products/productFormUtils';

/** Only a product counted in whole ones can be moved; kg and litre are loose already. */
export const canRepack = (item) => Boolean(item) && !unitAllowsDecimals(item.unit || 'piece');

/** Units the loose product may have. A box of 24 pieces can itself be counted in pieces. */
export const looseUnits = (unit) => ['kg', 'litre', ...(['bag', 'box', 'piece'].includes(unit) ? ['piece'] : [])];

/** May this product take the stock of `item`? */
export const canTakeStock = (target, item) =>
  target.isActive !== false && String(target._id) !== String(item._id) && (target.unit !== item.unit || item.unit === 'piece');

const USUAL_PACK = { kg: 'bag', litre: 'can', piece: 'carton' };
export const usualPack = (unit, oldUnit) => (oldUnit === 'bag' ? 'bag' : USUAL_PACK[unit]);

/** What is typed about the new product: { name, unit, packName, size, price, packPrice }. */
export function startFields(item, name) {
  const fixed = !item.dailyRate && !item.openPrice && Number(item.sellingPrice) > 0;
  return { name, unit: 'kg', packName: usualPack('kg', item.unit), size: '', price: '', packPrice: fixed ? String(item.sellingPrice) : '' };
}

/** The new product as the product form would have it, so it follows the same rules. Its cost is the old one's, for one unit. */
function newProductForm(item, fields) {
  const level = Number(item.reorderLevel) * Number(fields.size);
  return {
    ...initialForm({ item }),
    name: fields.name,
    unit: fields.unit,
    sku: '',
    barcode: '',
    costPrice: unitCost(String(item.costPrice ?? 0), fields.size),
    sellingPrice: fields.price,
    reorderLevel: Number.isFinite(level) ? String(Math.round(level * 1000) / 1000) : '',
    dailyRate: false,
    openPrice: false,
    minPrice: '',
    packOn: true,
    packName: fields.packName,
    packSize: fields.size,
    packPrice: fields.packPrice,
  };
}

const BOXES = { name: 'name', unit: 'unit', packName: 'packName', packSize: 'size', sellingPrice: 'price', packPrice: 'packPrice', costPrice: 'size', categoryId: 'name' };

/** Problems with the new product by box, as keys under productForm.errors or whole 'validation.*' keys. */
export function newProductErrors(item, fields) {
  const errors = validateProduct(newProductForm(item, fields));
  const out = {};
  for (const [key, problem] of Object.entries(errors)) out[BOXES[key] ?? 'name'] ??= problem;
  if (errors.packSize) out.size = errors.packSize; // without a size there is no cost either
  return out;
}

/** Body of POST /items for the new product. */
export const newProductBody = (item, fields) => buildPayload(newProductForm(item, fields));

/** The size of a product that is there already: what it says itself, if it has a pack. */
export const sizeOf = (target) => (packOf(target) ? String(packOf(target).size) : '');

/** The last move of this product: { name, size }, from the note of its movement. For a second run after a return. */
export function lastMove(movements = []) {
  const note = movements.find((m) => m.type === 'repack_out')?.note ?? '';
  const [, name, size] = /^Moved to "(.+)": 1 \S+ = ([\d.]+) /.exec(note) ?? [];
  return name ? { name, size } : null;
}

/** Where each reason is solved. */
export const BLOCKER_LINKS = { TRANSFER_ON_WAY: '/stock/transfers', COUNT_OPEN: '/stock/counts', LOTS_MISSING: '/pos', NOTHING_TO_MOVE: '/stock' };

/** The reason of a refused move: { why } or null for any other error. */
export function blockedWhy(err) {
  const data = err?.response?.data;
  return data?.code === 'REPACK_BLOCKED' ? { why: data.why, message: data.message } : null;
}

/** Products that are switched off but still have stock (a bag came back): [{ item, quantity }]. Only those that can be moved. */
export function leftOverStock(stockRows = []) {
  const found = new Map();
  for (const row of stockRows) {
    const item = row.itemId;
    if (!item?._id || item.isActive !== false || !canRepack(item) || !(Number(row.quantity) > 0)) continue;
    const old = found.get(String(item._id));
    found.set(String(item._id), { item, quantity: (old?.quantity ?? 0) + Number(row.quantity) });
  }
  return [...found.values()];
}
