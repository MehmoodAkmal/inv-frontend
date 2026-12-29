/**
 * Open price: the owner lets the seller agree the price with the customer at
 * the Counter. sellingPrice is then only the usual price, and 0 means there is
 * none: show words for it, never "Rs 0".
 */
export const isOpenPrice = (item) => item?.openPrice === true;

export const noPrice = (item) => isOpenPrice(item) && !(Number(item.sellingPrice) > 0);
