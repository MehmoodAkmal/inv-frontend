import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  FormError,
  Input,
  NativeSelect,
  RadioGroup,
} from '../../design-system';
import { StillNeeded, useForm } from '../../forms';
import { MONEY_KINDS } from '../../services/moneyAccountService';
import { HEAD_OFFICE, createBody, defaultPlace, moneyAccountErrors, updateBody } from './moneyAccountRules';

/**
 * Add / edit a money account. A drawer or system account (Cash with owner) can only be renamed.
 * The server does not choose a place for a new account, so the form does:
 * bank → Head office, anything else → the branch (until the owner picks one).
 * Problems show under the field or in FormError above the buttons.
 * onSave(body) does the request; onSaved(account) after it worked.
 */
function AccountForm({ account, branches, defaultBranchId, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const mode = !account ? 'create' : account.isDrawer || account.isSystem ? 'drawer' : 'edit';
  // The owner picked the place: changing the kind no longer moves it.
  const [placePicked, setPlacePicked] = useState(mode !== 'create');

  const { values, field, setValues, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: account
      ? {
          name: account.name ?? '',
          moneyKind: account.moneyKind,
          branchId: account.branchId ? String(account.branchId) : HEAD_OFFICE,
          last4: account.last4 ?? '',
        }
      : { name: '', moneyKind: 'jazzcash', branchId: defaultPlace('jazzcash', defaultBranchId), last4: '' },
    validate: (v) => moneyAccountErrors(v, { mode }),
    onSubmit: async (v) => {
      const body = account ? updateBody(v, account) : createBody(v);
      if (account && !Object.keys(body).length) {
        onCancel();
        return;
      }
      const res = await onSave(body);
      await onSaved(res?.data?.data ?? null, body);
    },
  });

  const kindField = field('moneyKind');
  const placeField = field('branchId');
  const last4Field = field('last4');
  const cash = values.moneyKind === 'cash';
  const kinds = MONEY_KINDS.map((k) => ({ value: k, label: t(`moneyAccounts.kinds.${k}`) }));

  const missing = missingOf({ name: t('moneyAccounts.form.name'), branchId: t('moneyAccounts.form.branch') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {mode === 'drawer' && (
        <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="drawer-note">
          {account.isSystem && !account.isDrawer ? t('moneyAccounts.form.systemNote') : t('moneyAccounts.form.drawerNote')}
        </p>
      )}
      <Input
        label={t('moneyAccounts.form.name')}
        required
        maxLength={80}
        autoComplete="off"
        placeholder={mode === 'drawer' ? undefined : t('moneyAccounts.form.namePlaceholder')}
        {...field('name')}
      />

      {mode === 'create' && (
        <RadioGroup
          label={t('moneyAccounts.form.kind')}
          required
          orientation="horizontal"
          options={kinds}
          {...kindField}
          onChange={(kind) => {
            kindField.onChange(kind);
            setValues({
              ...(kind === 'cash' ? { last4: '' } : {}),
              ...(placePicked ? {} : { branchId: defaultPlace(kind, defaultBranchId) }),
            });
          }}
        />
      )}
      {mode === 'edit' && (
        <div>
          <p className="text-body-sm font-medium text-fg">{t('moneyAccounts.form.kind')}</p>
          <p className="mt-1 text-body-sm text-fg">{t(`moneyAccounts.kinds.${account.moneyKind}`)}</p>
        </div>
      )}

      {mode !== 'drawer' && (
        <NativeSelect
          label={t('moneyAccounts.form.branch')}
          hint={t('moneyAccounts.form.branchHint')}
          required
          placeholder={t('dayClose.choose.pickBranch')}
          options={[
            { value: HEAD_OFFICE, label: t('moneyAccounts.form.headOffice') },
            ...branches
              .filter((b) => b.isActive !== false)
              .map((b) => ({ value: String(b._id), label: b.name })),
          ]}
          {...placeField}
          onChange={(v) => {
            setPlacePicked(true);
            placeField.onChange(v);
          }}
        />
      )}

      {mode !== 'drawer' && !cash && (
        <Input
          label={t('moneyAccounts.form.last4')}
          hint={t('moneyAccounts.form.last4Hint')}
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          dir="ltr"
          {...last4Field}
          onChange={(e) => last4Field.onChange((e?.target?.value ?? e ?? '').toString().replace(/\D/g, ''))}
        />
      )}

      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('moneyAccounts.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0}>
          {account ? t('moneyAccounts.form.save') : t('moneyAccounts.form.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** editing: null = closed, {} = new account, an account = edit it. */
export default function MoneyAccountDialog({ editing, onOpenChange, ...props }) {
  const { t } = useTranslation();
  const open = Boolean(editing);
  const account = editing && editing._id ? editing : null;
  const title = !account
    ? t('moneyAccounts.form.addTitle')
    : account.isSystem && !account.isDrawer
      ? t('moneyAccounts.form.systemRenameTitle')
      : account.isDrawer
      ? t('moneyAccounts.form.renameTitle')
      : t('moneyAccounts.form.editTitle');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        {open && (
          <AccountForm
            key={account?._id ?? 'new'}
            account={account}
            onCancel={() => onOpenChange(false)}
            {...props}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
