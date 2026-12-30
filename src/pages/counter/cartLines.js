/**
 * The kinds of cart lines (cartMath.js only knows quantity × price):
 *   loose     { itemId, unit, price, qty }
 *   by amount the same + amount: the exact total; qty is what it weighs
 *   in packs  the same + pack { name, size, unit }: qty counts packs, price is
 *             of one pack, and unit is the pack's name, so it is always whole
 */
import { isOpenPrice } from '../../utils/openPrice';
import { packOf } from '../../utils/packs';
import { roundQty } from '../../utils/quantity';
import { lineAmount } from '../../utils/saleLine';
import { cartTotals, itemCount, lineTotal, round2 } from './cartMath';

export const packKey = (itemId) => `${itemId}:pack`;

/** What tells a line from the others: a product can be there loose and in packs. Not stored, so old saved carts have it too. */
export const keyOf = (line) => (line.pack ? packKey(line.itemId) : line.itemId);

export const byAmount = (line) => line.amount !== undefined && line.amount !== null;

/** The line as cartMath must see it: an amount is 1 × that amount. */
const mathLine = (line) => (byAmount(line) ? { ...line, qty: 1, price: line.amount } : line);

export const lineMoney = (line) => lineTotal(mathLine(line));

export const cartSums = (lines, discount) => ({ ...cartTotals(lines.map(mathLine), discount), count: itemCount(lines) });

/** What a line takes from the stock, in the product's unit. */
export const unitsOf = (line) => (line.pack ? roundQty(line.qty * line.pack.size) : line.qty);

/** What the whole cart takes from one product's stock. */
export const unitsInCart = (lines, itemId) =>
  roundQty(lines.reduce((sum, l) => (l.itemId === itemId ? sum + unitsOf(l) : sum), 0));

/** The weight an amount buys, rounded down to a gram: Rs 50 at 160 is 0.312 kg. 0 = less than a gram. */
export const qtyForAmount = (amount, price) => (price > 0 ? Math.floor((amount / price) * 1000 + 1e-6) / 1000 : 0);

/** The price the owner set for a whole pack, or null (then it costs the same as loose). */
export function ownPackPrice(item) {
  const price = Number(packOf(item)?.price);
  return !isOpenPrice(item) && price > 0 ? price : null;
}

/** What one pack costs, when one unit costs `price`. Null while there is no price. */
export const packPriceAt = (item, price) => ownPackPrice(item) ?? (price > 0 ? lineAmount(packOf(item).size, price) : null);

/** The product as if its pack were the product: for the price rules of a line in packs. */
export function packAsItem(item) {
  const pack = packOf(item);
  const min = Number(item.minPrice);
  return {
    ...item,
    unit: pack.name,
    sellingPrice: packPriceAt(item, Number(item.sellingPrice)) ?? 0,
    minPrice: min > 0 ? lineAmount(pack.size, min) : null,
  };
}

/** "Sugar", or "Sugar (bag)" for the line in packs. */
export const lineName = (line, t) => (line.pack ? `${line.name} (${t(`packs.${line.pack.name}`)})` : line.name);

/**
 * The body of the sale with how each line was sold, from buildSalePayload and
 * the lines it was built from. quantity is always in the product's unit: the
 * offline stock and the server count with it. The queue stores this body as it is.
 */
export function withSoldAs(payload, lines) {
  if (!lines.some((l) => l.pack || byAmount(l))) return payload;
  return {
    ...payload,
    items: payload.items.map((body, i) => {
      const line = lines[i];
      if (byAmount(line)) return { ...body, amount: round2(line.amount) };
      if (!line.pack) return body;
      const packPrice = round2(line.price);
      // The server works out the price of one unit itself
      return { ...body, quantity: unitsOf(line), sellingPrice: round2(packPrice / line.pack.size), packs: line.qty, packPrice };
    }),
  };
}
