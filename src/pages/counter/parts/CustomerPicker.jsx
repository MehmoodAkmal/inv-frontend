import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { ShortPhone } from '../../customers/ShortPhone';
import AddCustomerDialog from './AddCustomerDialog';
import CounterIcon from './CounterIcon';

const norm = (s) => String(s ?? '').toLowerCase();
const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');
const FULL_PHONE = 10; // digits, without the leading 0

/** Of another branch's customer only the last 3 digits are known: a whole number, or just those 3, finds them. */
function endsLike(customer, term) {
  if (!customer.phoneLast3 || /\p{L}/u.test(term)) return false;
  const digits = digitsOf(term);
  return digits === customer.phoneLast3 || (digits.length >= FULL_PHONE && digits.endsWith(customer.phoneLast3));
}
const phoneFound = (c, term) => (c.phone ? norm(c.phone).includes(term) : endsLike(c, term));

/**
 * Who is buying on credit: search by name or phone, see what they already owe,
 * or add a new customer (when allowed and online). Another branch's customer
 * (balanceHidden) shows no phone and no balance, never "0".
 */
export default function CustomerPicker({ customers, value, onChange, canAdd, online, branchId, onAdded }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const selected = customers.find((c) => c.id === value) ?? null;

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-primary bg-primary/5 p-3">
        <div className="min-w-0">
          <p className="truncate text-body-sm font-semibold text-fg">{selected.name}</p>
          <p className="text-caption text-muted">
            {selected.phone ? `${selected.phone} · ` : ''}
            <ShortPhone last3={selected.phoneLast3} />
            {selected.phoneLast3 ? ' · ' : ''}
            {selected.balanceHidden ? t('counter.customer.balanceHidden') : t('counter.customer.owes', { amount: fmtCurr(selected.balance ?? 0) })}
          </p>
        </div>
        <Button variant="secondary" className="h-12 shrink-0" onClick={() => onChange(null)}>
          {t('counter.customer.change')}
        </Button>
      </div>
    );
  }

  const term = norm(q.trim());
  const matches = (term ? customers.filter((c) => norm(c.name).includes(term) || phoneFound(c, term)) : customers).slice(0, 6);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="counter-customer" className="text-body-sm font-medium text-fg">
        {t('counter.customer.label')}
      </label>
      <input
        id="counter-customer"
        type="text"
        autoComplete="off"
        placeholder={t('counter.customer.search')}
        className="h-12 w-full rounded-md border border-border bg-surface-raised px-3 text-body-sm text-fg placeholder:text-muted focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto p-0.5 *:shrink-0" aria-label={t('counter.customer.results')}>
        {matches.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onChange(c.id)}
              className={cn(
                'flex min-h-12 w-full items-center justify-between gap-2 rounded-md border border-border bg-surface-raised px-3 text-start hover:bg-fg/5',
                focusRing
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-body-sm font-medium text-fg">{c.name}</span>
                {c.phone && <span className="block text-caption text-muted">{c.phone}</span>}
                <ShortPhone last3={c.phoneLast3} className="block text-start text-caption text-muted" />
              </span>
              {c.balanceHidden ? (
                <span className="max-w-[50%] text-end text-caption text-muted">{t('counter.customer.balanceHidden')}</span>
              ) : (
                <span className={cn('money shrink-0 text-caption', c.balance > 0 ? 'text-warning' : 'text-muted')}>
                  {fmtCurr(c.balance ?? 0)}
                </span>
              )}
            </button>
          </li>
        ))}
        {!matches.length && <li className="px-1 text-caption text-muted">{t('counter.customer.none')}</li>}
      </ul>
      {canAdd && (
        <Button
          variant="secondary"
          className="h-12"
          disabled={!online}
          onClick={() => setAdding(true)}
          title={online ? undefined : t('counter.customer.needsInternet')}
        >
          <CounterIcon name="userPlus" />
          {t('counter.customer.add')}
        </Button>
      )}
      {canAdd && !online && <p className="text-caption text-muted">{t('counter.customer.needsInternet')}</p>}
      {adding && (
        <AddCustomerDialog
          open={adding}
          onOpenChange={setAdding}
          branchId={branchId}
          initialName={q.trim()}
          onAdded={(c) => {
            onAdded(c);
            onChange(c.id);
          }}
        />
      )}
    </div>
  );
}
