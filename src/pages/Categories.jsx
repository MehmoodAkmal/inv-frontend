import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  getCategories,
  createCategories,
  updateCategory,
  deactivateCategory,
} from '../services/categoryService';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Spinner from '../components/ui/Spinner';
import { Checkbox, FormError, RowActions } from '../design-system';
import { useAuth } from '../context/AuthContext';
import { formatCategoryName } from '../utils/formatters';
import CategoryForm from './categories/CategoryForm';
import { formatDate } from '../utils/dates';

export default function Categories() {
  const { t } = useTranslation();
  const { user, permissions } = useAuth();
  const can = (action) =>
    ['admin', 'superAdmin'].includes(user?.role) || Boolean(permissions?.categories?.[action]);
  const canCreate = can('create');
  const canEdit = can('edit');
  const canDeactivate = can('deactivate');
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  // Deactivate confirm
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [target, setTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  // Reactivate (one click from the ⋮ menu); a failure shows above the table
  const [actionError, setActionError] = useState(null);

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const { data } = await getCategories({ includeInactive });
      setCategories(data.data);
    } catch {
      // Shown in place of the table, with "Try again"
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // ── Modal helpers ──────────────────────────────────────────
  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
  };

  // Errors stay in the form (under the name, or above the buttons); only success is a toast.
  // Edit renames one category; Add takes several names separated by commas.
  const saveCategory = (name) => updateCategory(editing._id, { name: formatCategoryName(name) });
  const afterSave = () => {
    toast.success(t('categoriesPage.updated'));
    closeModal();
    fetchCategories();
  };
  const afterAddMany = ({ created, skipped }) => {
    if (created.length) {
      toast.success(t('categoryForm.result.created', { count: created.length }));
      fetchCategories();
    }
    // Skipped names stay listed in the dialog until it is closed
    if (!skipped.length) closeModal();
  };

  const handleReactivate = async (cat) => {
    setActionError(null);
    try {
      await updateCategory(cat._id, { isActive: true });
      toast.success(t('categoryForm.reactivated', { name: formatCategoryName(cat.name) }));
      fetchCategories();
    } catch (err) {
      setActionError(err.response?.data?.message || t('validation.unexpected'));
    }
  };

  // ── Deactivate helpers ─────────────────────────────────────
  const handleDeactivate = async () => {
    setDeactivating(true);
    try {
      await deactivateCategory(target._id);
      toast.success(t('categoriesPage.deactivated'));
      setConfirmOpen(false);
      setTarget(null);
      fetchCategories();
    } catch (err) {
      setConfirmOpen(false);
      setTarget(null);
      setActionError(err.response?.data?.message || t('categoriesPage.deactivateFailed'));
    } finally {
      setDeactivating(false);
    }
  };

  return (
    <div>
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-fg">{t('categoriesPage.title')}</h1>
          <p className="text-sm text-gray-500 mt-0.5 dark:text-muted">{t('categoriesPage.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          {(canEdit || canDeactivate) && (
            <Checkbox label={t('filters.showInactive')} checked={includeInactive} onChange={setIncludeInactive} />
          )}
          {canCreate && (
            <button className="btn-primary" onClick={openCreate}>
              <svg className="w-4 h-4 me-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              {t('categoriesPage.add')}
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-4">
          <FormError message={actionError} />
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner size="lg" className="text-primary-600" />
          </div>
        ) : loadFailed ? (
          <div className="p-5">
            <FormError message={t('catalog.loadCategoriesFailed')} onRetry={fetchCategories} />
          </div>
        ) : categories.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <svg
              className="w-10 h-10 mx-auto mb-3 opacity-40"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"
              />
            </svg>
            <p className="text-sm">{t('categoriesPage.empty')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-border">
              <thead className="bg-gray-50 dark:bg-surface">
                <tr>
                  {[
                    t('categoriesPage.cols.name'),
                    t('categoriesPage.cols.status'),
                    t('categoriesPage.cols.created'),
                    ...(canEdit || canDeactivate ? [t('categoriesPage.cols.actions')] : []),
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-5 py-3 text-start text-xs font-semibold text-gray-500 uppercase tracking-wider dark:text-muted"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100 dark:bg-surface-raised dark:divide-border">
                {categories.map((cat) => (
                  <tr key={cat._id} className="hover:bg-gray-50 transition-colors dark:hover:bg-fg/5">
                    <td className="px-5 py-4 text-sm font-medium text-gray-900 dark:text-fg">
                      {formatCategoryName(cat.name)}
                    </td>
                    <td className="px-5 py-4">
                      <span className={cat.isActive ? 'badge-active' : 'badge-inactive'}>
                        {cat.isActive ? t('common.active') : t('common.inactive')}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-muted">
                      {formatDate(cat.createdAt)}
                    </td>
                    {(canEdit || canDeactivate) && (
                      <td className="px-3 py-1 text-end">
                        <RowActions
                          name={formatCategoryName(cat.name)}
                          actions={[
                            {
                              id: 'edit',
                              label: t('rowActions.category.edit'),
                              icon: 'edit',
                              hidden: !canEdit,
                              onSelect: () => openEdit(cat),
                            },
                            {
                              id: 'reactivate',
                              label: t('rowActions.category.reactivate'),
                              icon: 'reactivate',
                              hidden: !(canEdit && !cat.isActive),
                              onSelect: () => handleReactivate(cat),
                            },
                            {
                              id: 'deactivate',
                              label: t('rowActions.category.deactivate'),
                              icon: 'deactivate',
                              danger: true,
                              hidden: !(canDeactivate && cat.isActive),
                              onSelect: () => {
                                setTarget(cat);
                                setConfirmOpen(true);
                              },
                            },
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit modal */}
      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        title={editing ? t('categoryForm.editTitle') : t('categoryForm.addTitle')}
      >
        <CategoryForm
          key={editing?._id ?? 'new'}
          initialName={editing?.name ?? ''}
          isEdit={Boolean(editing)}
          allowMany={!editing}
          onSave={saveCategory}
          onSaved={afterSave}
          onSaveMany={(names) => createCategories(names)}
          onSavedMany={afterAddMany}
          onCancel={closeModal}
        />
      </Modal>

      {/* Deactivate confirm */}
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setTarget(null);
        }}
        onConfirm={handleDeactivate}
        loading={deactivating}
        title={t('categoriesPage.deactivateTitle')}
        message={t('categoriesPage.deactivateBody', { name: target ? formatCategoryName(target.name) : '' })}
      />
    </div>
  );
}
