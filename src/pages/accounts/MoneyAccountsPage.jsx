import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Badge,
  BranchDot,
  Button,
  Card,
  CardHeader,
  FormError,
  PageHeader,
  RowActions,
  branchColorClass,
} from '../../design-system';
import { messageText, parseServerError } from '../../forms';
import { useBranchSelection } from '../../navigation/branchSelection';
import {
  createMoneyAccount,
  deactivateMoneyAccount,
  updateMoneyAccount,
} from '../../services/moneyAccountService';
import ListSkeleton from '../stock/parts/ListSkeleton';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import MoneyAccountDialog from './MoneyAccountDialog';
import { allAccountsQuery, refreshMoneyAccounts } from './moneyAccountQueries';
import { groupAccounts } from './moneyAccountRules';

function AccountRow({ account, onEdit, onDeactivate, onReactivate }) {
  const { t } = useTranslation();
  const off = account.isActive === false;
  const fixed = account.isDrawer || account.isSystem === true;
  return (
    <li className="flex min-h-touch items-center gap-3 px-4 py-3" data-testid={`money-account-${account._id}`}>
      <div className="min-w-0 flex-1">
        <p className={off ? 'truncate text-body-sm font-semibold text-muted' : 'truncate text-body-sm font-semibold text-fg'}>
          {account.name}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted">
          <span>{t(`moneyAccounts.kinds.${account.moneyKind}`)}</span>
          {account.last4 && (
            <span>
              · <span dir="ltr">{t('moneyAccounts.last4', { last4: account.last4 })}</span>
            </span>
          )}
        </p>
      </div>
      {account.isDrawer && <Badge variant="primary">{t('moneyAccounts.drawer')}</Badge>}
      {account.isSystem === true && !account.isDrawer && <Badge variant="primary">{t('moneyAccounts.system')}</Badge>}
      {off && <Badge variant="neutral">{t('moneyAccounts.off')}</Badge>}
      <RowActions
        name={account.name}
        actions={[
          // A drawer and a system account ("Cash with owner") can only be renamed (never turned off or moved).
          { id: 'rename', label: t('rowActions.moneyAccount.rename'), icon: 'edit', onSelect: () => onEdit(account), hidden: !account.isDrawer },
          { id: 'renameSystem', label: t('rowActions.moneyAccount.renameSystem'), icon: 'edit', onSelect: () => onEdit(account), hidden: !fixed || account.isDrawer },
          { id: 'edit', label: t('rowActions.moneyAccount.edit'), icon: 'edit', onSelect: () => onEdit(account), hidden: fixed },
          { id: 'reactivate', label: t('rowActions.moneyAccount.reactivate'), icon: 'reactivate', onSelect: () => onReactivate(account), hidden: fixed || !off },
          { id: 'deactivate', label: t('rowActions.moneyAccount.deactivate'), icon: 'deactivate', danger: true, onSelect: () => onDeactivate(account), hidden: fixed || off },
        ]}
      />
    </li>
  );
}

/**
 * Money accounts (owner): each branch's cash drawer (made by the server) and
 * the bank / JazzCash / Easypaisa / other accounts the owner adds, grouped by
 * branch and Head office. Phase 1 shows no balances.
 * Every problem shows inline: in the form, in the confirm box, or above the list.
 */
export default function MoneyAccountsPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { branches, selectedBranchId } = useBranchSelection();
  const list = useQuery(allAccountsQuery());
  const [editing, setEditing] = useState(null); // null = closed, {} = new, account = edit
  const [turningOff, setTurningOff] = useState(null);
  const [rowError, setRowError] = useState(null);

  const allBranches = branches ?? [];
  const activeBranches = allBranches.filter((b) => b.isActive !== false);
  const defaultBranchId =
    selectedBranchId && selectedBranchId !== 'all'
      ? String(selectedBranchId)
      : activeBranches.length === 1
        ? String(activeBranches[0]._id)
        : '';
  const groups = groupAccounts(list.data ?? [], allBranches);
  const say = (err) => messageText(t, parseServerError(err).formError);

  const deactivate = useMutation({
    mutationFn: (a) => deactivateMoneyAccount(a._id),
    onSuccess: (_res, a) => {
      toast.success(t('moneyAccounts.toast.deactivated', { name: a.name }));
      setTurningOff(null);
      refreshMoneyAccounts(qc);
    },
  });

  const reactivate = useMutation({
    mutationFn: (a) => updateMoneyAccount(a._id, { isActive: true }),
    onMutate: () => setRowError(null),
    onSuccess: (_res, a) => {
      toast.success(t('moneyAccounts.toast.reactivated', { name: a.name }));
      refreshMoneyAccounts(qc);
    },
    onError: (err) => setRowError(say(err)),
  });

  const save = (body) => (editing?._id ? updateMoneyAccount(editing._id, body) : createMoneyAccount(body));
  const saved = (account, body) => {
    toast.success(
      editing?._id ? t('moneyAccounts.toast.saved') : t('moneyAccounts.toast.added', { name: account?.name ?? body.name })
    );
    setEditing(null);
    refreshMoneyAccounts(qc);
  };

  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        title={t('moneyAccounts.title')}
        description={t('moneyAccounts.description')}
        actions={<Button onClick={() => setEditing({})}>{t('moneyAccounts.add')}</Button>}
      />
      <p className="rounded-md bg-fg/5 p-3 text-body-sm text-muted">{t('moneyAccounts.noBalances')}</p>
      <p className="text-body-sm" data-testid="moves-link">
        <Link to="/accounts/moves" className="font-medium text-primary hover:underline">
          {t('moneyAccounts.movesLink')}
        </Link>
      </p>

      <FormError message={rowError} />

      {list.isLoading ? (
        <ListSkeleton rows={3} className="h-28" />
      ) : list.isError ? (
        <FormError message={t('moneyAccounts.loadFailed')} onRetry={() => list.refetch()} />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <Card key={g.id} data-testid={`money-group-${g.id}`}>
              <CardHeader
                title={
                  g.branchId ? (
                    <span className="flex items-center gap-2">
                      <BranchDot colorClass={branchColorClass(g.branchId, allBranches)} />
                      {g.name}
                    </span>
                  ) : (
                    t('moneyAccounts.headOffice')
                  )
                }
                description={g.branchId ? t('moneyAccounts.branchHint') : t('moneyAccounts.headOfficeHint')}
              />
              {g.accounts.length === 0 ? (
                <p className="px-4 py-4 text-body-sm text-muted">{t('moneyAccounts.empty')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {g.accounts.map((a) => (
                    <AccountRow
                      key={a._id}
                      account={a}
                      onEdit={(acc) => {
                        setRowError(null);
                        setEditing(acc);
                      }}
                      onDeactivate={(acc) => {
                        setRowError(null);
                        deactivate.reset();
                        setTurningOff(acc);
                      }}
                      onReactivate={(acc) => reactivate.mutate(acc)}
                    />
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      <MoneyAccountDialog
        editing={editing}
        onOpenChange={(o) => !o && setEditing(null)}
        branches={activeBranches}
        defaultBranchId={defaultBranchId}
        onSave={save}
        onSaved={saved}
      />

      <ConfirmDialog
        open={Boolean(turningOff)}
        onOpenChange={(o) => {
          if (o) return;
          deactivate.reset();
          setTurningOff(null);
        }}
        title={t('moneyAccounts.confirm.deactivateTitle', { name: turningOff?.name ?? '' })}
        description={t('moneyAccounts.confirm.deactivateBody')}
        confirmLabel={t('moneyAccounts.confirm.deactivate')}
        loading={deactivate.isPending}
        error={deactivate.isError ? say(deactivate.error) : undefined}
        onConfirm={() => turningOff && deactivate.mutate(turningOff)}
      />
    </div>
  );
}
