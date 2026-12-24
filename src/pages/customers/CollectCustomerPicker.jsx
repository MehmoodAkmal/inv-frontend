import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Field, FormError, SearchInput, Spinner, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { useDateFormat } from '../../utils/dates';
import { useCustomerLookup } from './useCollectCustomer';
import SwitchedOffBadge from './SwitchedOffBadge';
import { ShortPhone } from './ShortPhone';

function Details({ customer, showBranch }) {
  const { phone, phoneLast3, branch } = customer;
  const place = showBranch ? branch?.name : null;
  return (
    <span className="block text-caption text-muted">
      {phone ? <bdi dir="ltr">{phone}</bdi> : <ShortPhone last3={phoneLast3} />}
      {(phone || phoneLast3) && place ? ' · ' : ''}
      {place && <bdi>{place}</bdi>}
    </span>
  );
}

function Balance({ collect }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { formatDateTime } = useDateFormat();
  const { balance, balanceAt, notShared, failed, refresh } = collect;
  if (notShared) return <FormError message={t('validation.customersNotShared')} />;
  if (failed) return <FormError message={t('paymentsPage.form.balanceFailed')} onRetry={refresh} />;
  if (balance === null) {
    return (
      <p className="flex items-center gap-2 text-body-sm text-muted">
        <Spinner size="sm" />
        {t('paymentsPage.form.balanceLoading')}
      </p>
    );
  }
  return (
    <div>
      <p className="text-body font-semibold text-fg" data-testid="collect-balance">
        {balance > 0 ? t('paymentsPage.form.outstanding', { amount: fmtCurr(balance) }) : t('paymentsPage.form.nothingOwed')}
      </p>
      {balanceAt && (
        <p className="text-caption text-muted">{t('paymentsPage.form.balanceAt', { time: formatDateTime(balanceAt) })}</p>
      )}
    </div>
  );
}

function Search({ onPick, knownRows, showBranch, error, inputRef, autoFocus }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { text, setText, rows, failed, searching, answered, tooShort, retry } = useCustomerLookup(knownRows);
  const label = t('paymentsPage.form.customer');

  return (
    <div className="flex flex-col gap-2">
      <Field label={label} required hint={t('paymentsPage.form.searchHint')} error={error}>
        {(aria) => (
          <SearchInput
            {...aria}
            ref={inputRef}
            label={label}
            placeholder={t('paymentsPage.form.searchPh')}
            autoComplete="off"
            autoFocus={autoFocus}
            maxLength={100}
            value={text}
            onChange={setText}
            // Enter searches; it must not send the payment form
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          />
        )}
      </Field>
      <div role="status" className="text-body-sm text-muted empty:hidden">
        {searching && t('paymentsPage.form.searching')}
        {answered && !rows.length && t('paymentsPage.form.noCustomer')}
        {tooShort && t('paymentsPage.form.typeMore')}
      </div>
      {failed && <FormError message={t('paymentsPage.form.searchFailed')} onRetry={retry} />}
      {rows.length > 0 && (
        <ul
          className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border bg-surface-raised"
          aria-label={t('paymentsPage.form.results')}
        >
          {rows.map((c) => (
            <li key={c._id}>
              <button
                type="button"
                onClick={() => onPick(c)}
                className={cn(
                  'flex min-h-touch w-full items-center justify-between gap-3 px-3 py-2 text-start text-body-sm hover:bg-primary/10',
                  focusRing
                )}
              >
                <span className="min-w-0">
                  <span className="block break-words font-medium text-fg">
                    <bdi>{c.name}</bdi> <SwitchedOffBadge customer={c} />
                  </span>
                  <Details customer={c} showBranch={showBranch} />
                </span>
                {c.ownBranch === false ? (
                  <Badge variant="neutral" className="shrink-0">{t('customers.otherBranch')}</Badge>
                ) : (
                  c.currentBalance > 0 && (
                    <span className="shrink-0 text-caption text-warning">
                      {t('paymentsPage.form.owes', { amount: fmtCurr(c.currentBalance) })}
                    </span>
                  )
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Who is paying: search the whole shop, pick one, then see what they owe and
 * when that was read. value: the row picked, or null. collect: useBalanceToCollect(value).
 */
export default function CollectCustomerPicker({ value, onChange, collect, knownRows, showBranch, error, inputRef }) {
  const { t } = useTranslation();
  // The list the person was on is gone after a choice: keep the keyboard in place
  const [moved, setMoved] = useState(false);
  const choose = (row) => {
    setMoved(true);
    onChange(row);
  };

  if (!value) {
    return (
      <Search onPick={choose} knownRows={knownRows} showBranch={showBranch} error={error} inputRef={inputRef} autoFocus={moved} />
    );
  }
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={t('paymentsPage.form.customer')}>
      <span className="text-body-sm font-medium text-fg" aria-hidden="true">{t('paymentsPage.form.customer')}</span>
      <div className="flex flex-col gap-2 rounded-md border border-primary bg-primary/5 p-3" data-testid="collect-customer">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words text-body-sm font-semibold text-fg">
              <bdi>{value.name}</bdi> <SwitchedOffBadge customer={value} />
            </p>
            <Details customer={value} showBranch={showBranch} />
          </div>
          <Button variant="secondary" className="min-h-touch shrink-0" autoFocus={moved} onClick={() => choose(null)}>
            {t('paymentsPage.form.changeCustomer')}
          </Button>
        </div>
        <div aria-live="polite">
          <Balance collect={collect} />
        </div>
      </div>
      {error && <p className="text-caption font-medium text-danger">{error}</p>}
    </div>
  );
}
