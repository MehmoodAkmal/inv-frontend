import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Button, Card, FormError, Spinner, buttonVariants } from '../design-system';
import { ConfirmDialog } from '../components/ui';
import {
  messageText,
  parseServerError,
  UnsavedChangesDialog,
  useFocusOnError,
  useUnsavedChangesGuard,
} from '../forms';
import {
  getStaffPermissions,
  resetStaffPermissions,
  updateStaffPermissions,
} from '../services/staffService';
import { usableCatalog } from './permissions/usableRights';
import PermissionCard from './permissions/PermissionCard';
import UnsavedBar from './permissions/UnsavedBar';
import { changedOverrideKeys, resolveOverrides, toggleOverride } from './permissions/overrides';

/** Access rights of one manager or cashier (owner only): /staff/:id/permissions */
export default function StaffPermissions() {
  const { t } = useTranslation();
  const { id } = useParams();
  // { user, roleDefault, catalog }
  const [person, setPerson] = useState(null);
  const [saved, setSaved] = useState({});
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState(null);
  const savingRef = useRef(false);
  const { formErrorRef, focusError } = useFocusOnError();

  // Bumped by "Try again" to ask the server once more
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getStaffPermissions(id)
      .then((res) => {
        if (!active) return;
        const { user, roleDefault, overrides, catalog, notUsed } = res.data.data;
        // Rights that do nothing for this role are left out; their stored values stay in the draft
        setPerson({ user, roleDefault, catalog: usableCatalog(catalog, user.role, notUsed) });
        setSaved(overrides ?? {});
        setDraft(overrides ?? {});
      })
      .catch((err) => {
        console.error('getStaffPermissions error:', err);
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  const retry = () => {
    setLoading(true);
    setLoadFailed(false);
    setAttempt((current) => current + 1);
  };

  const ready = !loading && !loadFailed && Boolean(person);
  const changed = ready ? changedOverrideKeys(person.catalog, saved, draft) : [];
  const hasSavedCustom = Object.keys(saved).length > 0;
  const name = person
    ? `${person.user.firstName || ''} ${person.user.lastName || ''}`.trim()
    : '';

  const toggle = (module, action) => {
    setSaveError(null);
    setDraft((current) => toggleOverride(person.roleDefault, current, module, action));
  };
  const discard = () => {
    setDraft(saved);
    setSaveError(null);
  };
  const save = async () => {
    if (savingRef.current) return false;
    if (!changed.length) return true;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await updateStaffPermissions(id, draft);
      const stored = res.data?.data?.overrides ?? draft;
      setSaved(stored);
      setDraft(stored);
      toast.success(t('permissions.saved'));
      return true;
    } catch (err) {
      setSaveError(parseServerError(err).formError ?? { key: 'validation.unexpected' });
      focusError();
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const reset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      await resetStaffPermissions(id);
      setSaved({});
      setDraft({});
      setSaveError(null);
      setResetOpen(false);
      toast.success(t('staffAccess.resetDone'));
    } catch (err) {
      setResetError(parseServerError(err).formError ?? { key: 'validation.unexpected' });
    } finally {
      setResetting(false);
    }
  };
  const closeReset = () => {
    if (resetting) return;
    setResetOpen(false);
    setResetError(null);
  };
  const guard = useUnsavedChangesGuard({ when: changed.length > 0, onSave: save });

  return (
    <div className="w-full max-w-3xl">
      <div className="mb-6">
        <Link to="/staff" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          {t('staffAccess.back')}
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-fg">
          {name ? t('staffAccess.title', { name }) : t('staffAccess.titlePlain')}
        </h1>
        <p className="mt-1 text-sm text-muted">{t('staffAccess.subtitle')}</p>
        <p className="mt-1 text-sm text-muted">{t('staffAccess.delayNote')}</p>
      </div>
      <FormError
        message={loadFailed && !loading ? t('accountForms.loadPermissionsFailed') : null}
        onRetry={retry}
        className="mb-4"
      />
      {loading && (
        <Card className="flex justify-center py-20">
          <Spinner className="h-8 w-8 text-primary" />
        </Card>
      )}
      {ready && (
        <>
          <div className="mb-3 flex justify-end">
            <Button
              variant="secondary"
              disabled={!hasSavedCustom || saving}
              onClick={() => setResetOpen(true)}
            >
              {t('staffAccess.reset')}
            </Button>
          </div>
          <PermissionCard
            title={t(`roles.${person.user.role}`)}
            subtitle={t(hasSavedCustom ? 'staffAccess.hasCustom' : 'staffAccess.followsShop')}
            permissions={resolveOverrides(person.catalog, person.roleDefault, draft)}
            catalog={person.catalog}
            changed={changed}
            isCustom={(module, action) => draft[module]?.[action] !== undefined}
            onToggle={toggle}
          />
        </>
      )}
      {ready && (changed.length > 0 || saving) && (
        <UnsavedBar
          count={changed.length}
          saving={saving}
          error={messageText(t, saveError)}
          errorRef={formErrorRef}
          onDiscard={discard}
          onSave={save}
        />
      )}
      <ConfirmDialog
        isOpen={resetOpen}
        onClose={closeReset}
        onConfirm={reset}
        title={t('staffAccess.resetTitle')}
        message={t('staffAccess.resetBody', { name })}
        loading={resetting}
      >
        {resetError ? <FormError message={messageText(t, resetError)} /> : null}
      </ConfirmDialog>
      <UnsavedChangesDialog
        guard={guard}
        count={changed.length}
        errorText={messageText(t, saveError)}
      />
    </div>
  );
}
