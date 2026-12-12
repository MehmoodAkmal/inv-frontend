import { useTranslation } from 'react-i18next';
import { Button, FormError, Input } from '../../design-system';
import { maxLen, minLen, required, useForm } from '../../forms';

// Same limits as the server (backend/src/validation/category.js).
const SCHEMA = { name: [required(), minLen(2), maxLen(100)] };

/**
 * Add / edit a category: one name field. Problems show under the name (a name
 * already used: 409 DUPLICATE → errors.name) or in FormError above the buttons.
 *
 * onSave(name) does the request and returns the axios response; a response with
 * success: false counts as a failure. Used inside the older pages' Modal.
 */
export default function CategoryForm({ initialName = '', isEdit = false, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: initialName },
    validate: SCHEMA,
    onSubmit: async ({ name }) => {
      const res = await onSave(name.trim());
      if (res?.data && res.data.success === false) {
        // An "ok" answer that still says no: show its message like any other refusal
        throw Object.assign(new Error(res.data.message || 'Request failed'), {
          response: { status: 400, data: res.data },
        });
      }
      await onSaved?.(res, name.trim());
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input
        label={t('categoryForm.name')}
        placeholder={t('categoryForm.namePlaceholder')}
        required
        autoFocus
        maxLength={100}
        autoComplete="off"
        {...field('name')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('categoryForm.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
          {isEdit ? t('categoryForm.save') : t('categoryForm.create')}
        </Button>
      </div>
    </form>
  );
}
