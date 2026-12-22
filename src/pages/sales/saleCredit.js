/**
 * What was left on credit when the sale was made. It never changes with later
 * customer payments (those go to the customer's ledger), so it is not "balance
 * due". An older server only sends balanceDue.
 */
export const leftOnCredit = (sale) => Number(sale?.leftOnCreditAtSale ?? sale?.balanceDue) || 0;
