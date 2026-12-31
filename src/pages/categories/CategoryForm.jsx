import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, DialogFooter, FormError, Input } from '../../design-system';
import { StillNeeded, useForm } from '../../forms';
import { formatCategoryName } from '../../utils/formatters';
import {
  CATEGORY_MANY_FIELD_MAP,
  MANY_MAX_LENGTH,
  NAME_MAX,
  bulkResult,
  categoryManySchema,
  categorySchema,
  isInactiveDuplicate,
  splitCategoryNames,
} from './categoryFormRules';
import SkippedCategories from './SkippedCategories';

const assertOk = (res) => {
  if (res?.data && res.data.success === false) {
    // An "ok" answer that still says no: show its message like any other refusal
    throw Object.assign(new Error(res.data.message || 'Request failed'), {
      response: { status: 400, data: res.data },
    });
  }
  return res;
};

/**
 * Add / edit a category. Problems show under the name (a name already used:
 * 409 DUPLICATE → errors.name; a turned-off one gets its own message) or in
 * FormError above the buttons. Used inside the older pages' Modal.
 *
 * One name (edit, Products quick add): onSave(name) does the request and
 * returns the axios response; a response with success: false counts as a
 * failure. Then onSaved(res, name).
 *
 * Several names (`allowMany`, comma separated): onSaveMany(names) calls
 * POST /categories/bulk. The names it did not add are listed inside the form;
 * onSavedMany({ created, skipped }) runs after every answer, and the caller
 * closes the dialog only when nothing was skipped.
 */
export default function CategoryForm({
  initialName = '',
  isEdit = false,
  allowMany = false,
  onSave,
  onSaved,
  onSaveMany,
  onSavedMany,
  onCancel,
}) {
  const { t } = useTranslation();
  const [skipped, setSkipped] = useState([]);
  const { values, field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { name: initialName },
    validate: allowMany ? categoryManySchema : categorySchema,
    fieldMap: allowMany ? CATEGORY_MANY_FIELD_MAP : undefined,
    onSubmit: async ({ name }, { reset, setServerError, setFieldError }) => {
      setSkipped([]);
      try {
        if (allowMany) {
          const result = bulkResult(assertOk(await onSaveMany(splitCategoryNames(name))));
          setSkipped(result.skipped);
          if (result.created.length) reset({ name: '' });
          await onSavedMany?.(result);
          return;
        }
        const clean = name.trim();
        const res = assertOk(await onSave(clean));
        await onSaved?.(res, clean);
      } catch (err) {
        if (!isInactiveDuplicate(err)) throw err;
        // Not the generic "already used": say it exists but is turned off
        setServerError(err);
        setFieldError('name', 'categoryForm.existsInactive');
      }
    },
  });

  const nameField = field('name');
  const names = allowMany ? splitCategoryNames(values.name) : [];

  const missing = missingOf({ name: t('categoryForm.name') });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input
        label={t('categoryForm.name')}
        placeholder={t('categoryForm.namePlaceholder')}
        hint={allowMany ? t('categoryForm.manyHint') : undefined}
        required
        autoFocus
        maxLength={allowMany ? MANY_MAX_LENGTH : NAME_MAX}
        autoComplete="off"
        {...nameField}
        onChange={(e) => {
          setSkipped([]);
          nameField.onChange(e);
        }}
      />
      {names.length > 1 && (
        <p className="ds-name text-body-sm text-muted">
          {t('categoryForm.preview', { names: names.map(formatCategoryName).join(' · ') })}
        </p>
      )}
      <SkippedCategories skipped={skipped} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {skipped.length ? t('categoryForm.close') : t('categoryForm.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0}>
          {isEdit ? t('categoryForm.save') : t('categoryForm.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}
