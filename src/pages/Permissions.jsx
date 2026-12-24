import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Card, FormError, Spinner } from '../design-system';
import {
  messageText,
  parseServerError,
  UnsavedChangesDialog,
  useFocusOnError,
  useUnsavedChangesGuard,
} from '../forms';
import { getRolePermissions, updateRolePermissions } from '../services/permissionService';
import { changedKeys } from './permissions/permissionDiff';
import { usableCatalog } from './permissions/usableRights';
import PermissionCard from './permissions/PermissionCard';
import UnsavedBar from './permissions/UnsavedBar';

const ROLES = ['manager', 'cashier'];
const EMPTY_ROLES = { manager: {}, cashier: {} };

export default function Permissions() {
  const { t } = useTranslation();
  const [rolePermissions, setRolePermissions] = useState(EMPTY_ROLES);
  // The last copy the server has: compared with rolePermissions to find unsaved changes
  const [savedPermissions, setSavedPermissions] = useState(EMPTY_ROLES);
  // What can be ticked, per role (rights that do nothing for a role are left out)
  const [catalogs, setCatalogs] = useState(EMPTY_ROLES);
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
      setCatalogs(
        Object.fromEntries(
          ROLES.map((role, i) => {
            const { catalog, notUsed } = results[i].data.data;
            return [role, usableCatalog(catalog, role, notUsed)];
          })
        )
      );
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
          changedKeys(catalogs[role], savedPermissions[role], rolePermissions[role]).length,
        ])
      ),
    [catalogs, savedPermissions, rolePermissions]
  );
  const dirtyCount = ROLES.reduce((total, role) => total + dirtyByRole[role], 0);
  const canEdit = !loading && !loadError;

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
  // True only when every changed role saved (the leave dialog then carries on)
  const save = async () => {
    if (savingRef.current) return false; // a second tap while saving does nothing
    const roles = ROLES.filter((role) => dirtyByRole[role] > 0);
    if (!roles.length) return true;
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
        return false;
      }
      toast.success(t('permissions.saved'));
      return true;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const guard = useUnsavedChangesGuard({ when: canEdit && dirtyCount > 0, onSave: save });
  return (
    <div className="w-full max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-fg">{t('permissions.title')}</h1>
        <p className="text-sm text-muted mt-1">{t('permissions.subtitle')}</p>
        <p className="text-sm text-muted mt-1">{t('permissions.keepCustom')}</p>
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
            <PermissionCard
              key={role}
              title={t(`roles.${role}`)}
              subtitle={t(
                customRoles[role] ? 'permissions.customDefaults' : 'permissions.systemDefaults'
              )}
              permissions={rolePermissions[role]}
              catalog={catalogs[role]}
              changed={changedKeys(catalogs[role], savedPermissions[role], rolePermissions[role])}
              onToggle={(module, action) => toggle(role, module, action)}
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
      <UnsavedChangesDialog
        guard={guard}
        count={dirtyCount}
        errorText={messageText(t, saveError)}
      />
    </div>
  );
}
