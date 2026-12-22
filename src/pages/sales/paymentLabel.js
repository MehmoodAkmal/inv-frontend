/** Where the money went: a non-cash account's name (or kind); cash with no account stays "Cash". */
export function paymentLabel(type, account, t) {
  if (type !== 'cash') return t('filters.credit');
  if (account && typeof account === 'object' && account.moneyKind && account.moneyKind !== 'cash') {
    return String(account.name ?? '').trim() || t(`moneyAccounts.kinds.${account.moneyKind}`);
  }
  return t('filters.cash');
}
