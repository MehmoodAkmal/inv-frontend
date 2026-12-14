import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  FormError,
  Spinner,
} from '../design-system';
import { messageText, parseServerError, useFocusOnError } from '../forms';
import useUnsavedChangesGuard from '../forms/useUnsavedChangesGuard';
import { getRolePermissions, updateRolePermissions } from '../services/permissionService';
import { changedKeys, changedModules } from './permissions/permissionDiff';
import UnsavedBar from './permissions/UnsavedBar';

const ROLES = ['manager', 'cashier'];
const MODULE_LABELS = {
  sales: 'Sales',
  stock: 'Stock',
  customers: 'Customers',
  payments: 'Payments',
  expenses: 'Expenses',
  salary: 'Salary',
  reports: 'Reports',
  categories: 'Categories',
  items: 'Items',
  branches: 'Branches',
  transfers: 'Send stock between branches',
  adjustments: 'Stock corrections',
  stockCounts: 'Stock counts',
  returns: 'Customer returns',
  dayClose: 'Close the day (cash count)',
  suppliers: 'Suppliers',
};
const ACTION_LABELS = {
  view: 'View',
  editPrice: 'Change prices on manual sales (Sales page)',
  create: 'Create',
  edit: 'Edit',
  deactivate: 'Deactivate',
  addPurchase: 'Add purchase',
  record: 'Record',
  viewLedger: 'View ledger',
  dashboard: 'Dashboard',
  profitLoss: 'Profit & loss',
  lowStock: 'Low stock',
  send: 'Send',
  receive: 'Receive',
  approve: 'Approve',
  review: 'Review',
  close: 'Close the day',
  pay: 'Pay',
};

function RoleCard({ role, permissions, saved, catalog, custom, onToggle }) {
  const { t } = useTranslation();
  const [openModules, setOpenModules] = useState(() => new Set());
  const toggleModule = (module) =>
    setOpenModules((current) => {
      const next = new Set(current);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      return next;
    });
  const enabledCount = Object.entries(catalog).reduce(
    (total, [module, actions]) =>
      total + actions.filter((action) => permissions?.[module]?.[action]).length,
    0
  );
  const totalCount = Object.values(catalog).reduce((total, actions) => total + actions.length, 0);
  const unsavedCount = changedKeys(catalog, saved, permissions).length;
  const changed = changedModules(catalog, saved, permissions);
  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 bg-primary/5 border-b border-border flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-fg capitalize">{role}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {custom ? 'Custom organization defaults' : 'Built-in system defaults'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {unsavedCount > 0 && (
            <Badge variant="warning">{t('permissions.unsavedRole', { count: unsavedCount })}</Badge>
          )}
          <Badge variant="primary">
            {enabledCount}/{totalCount} enabled
          </Badge>
        </div>
      </div>
      <div className="divide-y divide-border">
        {Object.entries(catalog).map(([module, actions]) => {
          const isOpen = openModules.has(module);
          const enabled = actions.filter((action) => permissions?.[module]?.[action]).length;
          return (
            <div key={module}>
              <button
                type="button"
                onClick={() => toggleModule(module)}
                aria-expanded={isOpen}
                className="w-full px-5 py-3 flex items-center justify-between text-start hover:bg-fg/5 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <svg
                    className="w-4 h-4 text-muted rtl:-scale-x-100"
                    aria-hidden="true"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d={isOpen ? 'M5 9l7 7 7-7' : 'M9 5l7 7-7 7'}
                    />
                  </svg>
                  <span className="text-sm font-semibold text-fg">
                    {MODULE_LABELS[module]}
                  </span>
                  {changed.has(module) && (
                    <>
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warning" />
                      <span className="sr-only">{t('permissions.changed')}</span>
                    </>
                  )}
                </span>
                <span className="text-xs text-muted">
                  {enabled}/{actions.length}
                </span>
              </button>
              {isOpen && (
                <div className="px-5 pb-4 grid grid-cols-2 gap-x-4">
                  {actions.map((action) => (
                    <Checkbox
                      key={action}
                      label={ACTION_LABELS[action]}
                      checked={Boolean(permissions?.[module]?.[action])}
                      onChange={() => onToggle(role, module, action)}
                      className="rounded-lg px-2 hover:bg-fg/5"
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

const EMPTY_ROLES = { manager: {}, cashier: {} };

export default function Permissions() {
  const { t } = useTranslation();
  const [rolePermissions, setRolePermissions] = useState(EMPTY_ROLES);
  // The last copy the server has: compared with rolePermissions to find unsaved changes
  const [savedPermissions, setSavedPermissions] = useState(EMPTY_ROLES);
  const [catalog, setCatalog] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [customRoles, setCustomRoles] = useState({});
  // Problems show inline: a failed load (with "Try again") or a failed save (in the bar).
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const savingRef = useRef(false);
  const { formErrorRef, focusError } = useFocusOnError();
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const results = await Promise.all(ROLES.map((role) => getRolePermissions(role)));
      const loaded = {
        manager: results[0].data.data.permissions,
        cashier: results[1].data.data.permissions,
      };
      setRolePermissions(loaded);
      setSavedPermissions(loaded);
      setCatalog(results[0].data.data.catalog);
      setCustomRoles({
        manager: results[0].data.data.hasCustomDefault,
        cashier: results[1].data.data.hasCustomDefault,
      });
    } catch (err) {
      console.error('getRolePermissions error:', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const dirtyByRole = useMemo(
    () =>
      Object.fromEntries(
        ROLES.map((role) => [
          role,
          changedKeys(catalog, savedPermissions[role], rolePermissions[role]).length,
        ])
      ),
    [catalog, savedPermissions, rolePermissions]
  );
  const dirtyCount = ROLES.reduce((total, role) => total + dirtyByRole[role], 0);
  const canEdit = !loading && !loadError;
  const guard = useUnsavedChangesGuard(canEdit && dirtyCount > 0);

  const toggle = (role, module, action) => {
    setSaveError(null);
    setRolePermissions((current) => ({
      ...current,
      [role]: {
        ...current[role],
        [module]: { ...current[role]?.[module], [action]: !current[role]?.[module]?.[action] },
      },
    }));
  };
  const discard = () => {
    setRolePermissions(savedPermissions);
    setSaveError(null);
  };
  const save = async () => {
    if (savingRef.current) return; // a second tap while saving does nothing
    const roles = ROLES.filter((role) => dirtyByRole[role] > 0);
    if (!roles.length) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    const sent = Object.fromEntries(roles.map((role) => [role, rolePermissions[role]]));
    try {
      // Each role saves on its own: one failing keeps only that role unsaved
      const results = await Promise.allSettled(
        roles.map((role) => updateRolePermissions(role, sent[role]))
      );
      const savedNow = {};
      let failure = null;
      results.forEach((result, index) => {
        const role = roles[index];
        if (result.status === 'fulfilled') {
          savedNow[role] = result.value?.data?.data?.permissions ?? sent[role];
        } else if (!failure) {
          failure = result.reason;
        }
      });
      if (Object.keys(savedNow).length) {
        setSavedPermissions((current) => ({ ...current, ...savedNow }));
        setCustomRoles((current) => ({
          ...current,
          ...Object.fromEntries(Object.keys(savedNow).map((role) => [role, true])),
        }));
      }
      if (failure) {
        // No fields here: the server's message (or a network / server problem) goes in FormError
        setSaveError(parseServerError(failure).formError ?? { key: 'validation.unexpected' });
        focusError();
      } else {
        toast.success(t('permissions.saved'));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  return (
    <div className="w-full max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-fg">Roles &amp; Access</h1>
        <p className="text-sm text-muted mt-1">{t('permissions.subtitle')}</p>
      </div>
      <FormError
        message={loadError && !loading ? t('accountForms.loadPermissionsFailed') : null}
        onRetry={load}
        className="mb-4"
      />
      {loading ? (
        <Card className="flex justify-center py-20">
          <Spinner className="h-8 w-8 text-primary" />
        </Card>
      ) : (
        <div
          className="grid grid-cols-1 md:grid-cols-2 items-start"
          style={{ columnGap: '32px', rowGap: '20px' }}
        >
          {ROLES.map((role) => (
            <RoleCard
              key={role}
              role={role}
              permissions={rolePermissions[role]}
              saved={savedPermissions[role]}
              catalog={catalog}
              custom={customRoles[role]}
              onToggle={toggle}
            />
          ))}
        </div>
      )}
      {canEdit && (dirtyCount > 0 || saving) && (
        <UnsavedBar
          count={dirtyCount}
          saving={saving}
          error={messageText(t, saveError)}
          errorRef={formErrorRef}
          onDiscard={discard}
          onSave={save}
        />
      )}
      <Dialog open={Boolean(guard.pendingHref)} onOpenChange={(open) => !open && guard.stay()}>
        <DialogContent
          title={t('permissions.leaveTitle')}
          description={t('permissions.leaveBody', { count: dirtyCount })}
        >
          <DialogFooter>
            <Button variant="secondary" onClick={guard.stay}>
              {t('permissions.stay')}
            </Button>
            <Button variant="danger" onClick={guard.leave}>
              {t('permissions.leave')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
