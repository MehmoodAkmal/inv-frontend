import { useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { RadioGroup } from '../../design-system';
import { hasChoice, usePickerAccounts } from './moneyAccountQueries';

/**
 * Where the money went, as chips: the branch's cash drawer (value '') and
 * every other account. Hidden when only the drawer exists.
 * value '' / null = the drawer. `drawerLabel` renames the drawer chip (Stock in
 * after go-live, with no supplier: "Not paid from shop money").
 */
export function MoneyAccountChips({ accounts, value, onChange, label, error, name, onBlur, ref, disabled, className, testId, drawerLabel }) {
  const { t } = useTranslation();
  if (!hasChoice(accounts)) return null;
  const options = accounts.map((a) =>
    a.isDrawer
      ? { value: '', label: drawerLabel ?? t('moneyAccounts.picker.drawer') }
      : { value: String(a._id), label: a.name }
  );
  // The drawer always comes first, even when the list has none (it is the default).
  if (!accounts.some((a) => a.isDrawer)) options.unshift({ value: '', label: drawerLabel ?? t('moneyAccounts.picker.drawer') });
  return (
    <div data-testid={testId ?? 'money-account-picker'} className={className}>
      <RadioGroup
        label={label ?? t('moneyAccounts.picker.label')}
        orientation="horizontal"
        name={name}
        value={value ? String(value) : ''}
        onChange={(v) => onChange?.(v)}
        onBlur={onBlur}
        error={error}
        ref={ref}
        disabled={disabled}
        options={options}
      />
    </div>
  );
}

/**
 * MoneyAccountPicker for a form: reads the branch's accounts
 * (GET /money-accounts?branchId=) and shows the chips when there is a choice.
 * Spread useForm's field('moneyAccountId') into it.
 */
function LoadedPicker({ branchId, ...props }) {
  const accounts = usePickerAccounts(branchId);
  return <MoneyAccountChips accounts={accounts} {...props} />;
}

export default function MoneyAccountPicker(props) {
  // Without a query client (a page mounted on its own) there is nothing to
  // read: the money goes to the drawer, as before.
  const qc = useContext(QueryClientContext);
  if (!qc || !props.branchId) return null;
  return <LoadedPicker {...props} />;
}
