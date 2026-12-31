/**
 * The buttons at the top of Home: what a shopkeeper does many times a day.
 * `to` opens the page, with its form already open where there is one
 * (forms/useFormInUrl). `right` is what the person needs besides seeing the page.
 */
import { COUNTER_LINK, NAV_SECTIONS, canSeeItem } from '../../navigation/navConfig';
import { can } from '../../utils/features';

export const QUICK_ACTIONS = [
  { key: 'newSale', to: '/pos', right: ['sales', 'create'], icon: 'counter', primary: true },
  { key: 'receivePayment', to: '/payments?new=1', right: ['payments', 'record'], icon: 'cash' },
  { key: 'addExpense', to: '/expenses?new=1', right: ['expenses', 'create'], icon: 'expense' },
  { key: 'stockIn', to: '/stock/in', right: ['stock', 'addPurchase'], icon: 'stockIn' },
  { key: 'addProduct', to: '/items?new=1', right: ['items', 'create'], icon: 'box' },
  { key: 'paySupplier', to: '/suppliers?pay=1', right: ['suppliers', 'pay'], icon: 'truck' },
  { key: 'addCustomer', to: '/customers?new=1', right: ['customers', 'create'], icon: 'people' },
  { key: 'closeDay', to: '/day-close', right: ['dayClose', 'close'], icon: 'drawer' },
];

const PAGES = [COUNTER_LINK, ...NAV_SECTIONS.flatMap((section) => section.items)];
const pageOf = (action) => PAGES.find((page) => page.to === action.to.split('?')[0]);

/** The buttons this person may use: they can open the page AND do the thing. */
export function quickActionsFor(user, permissions, loading = false) {
  return QUICK_ACTIONS.filter((action) => {
    const page = pageOf(action);
    return Boolean(page) && canSeeItem(page, user, permissions, loading) && can(user, permissions, ...action.right);
  });
}
