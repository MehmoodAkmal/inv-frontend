import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, Input } from '../../../design-system';
import { useForm } from '../../../forms';
import { createCategories } from '../../../services/categoryService';
import { assertOk } from '../../customers/customerFormRules';
import {
  CATEGORY_MANY_FIELD_MAP,
  MANY_MAX_LENGTH,
  bulkResult,
  categoryNamesRule,
  isInactiveDuplicate,
  splitCategoryNames,
} from '../../categories/categoryFormRules';
import SkippedCategories from '../../categories/SkippedCategories';

const SCHEMA = { name: categoryNamesRule('setup.products.categoryRequired') };

/**
 * Name box + "Add category". Several names can be typed, separated by commas;
 * calls onAdded(category) for each one added. Names not added (already there,
 * typed twice) are listed under the box; other problems show below it.
 */
export default function CategoryQuickAdd({ onAdded }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [skipped, setSkipped] = useState([]);
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: '' },
    validate: SCHEMA,
    fieldMap: CATEGORY_MANY_FIELD_MAP,
    onSubmit: async ({ name }, { reset, setServerError, setFieldError }) => {
      setSkipped([]);
      let result;
      try {
        result = bulkResult(assertOk(await createCategories(splitCategoryNames(name))));
      } catch (err) {
        if (!isInactiveDuplicate(err)) throw err;
        setServerError(err);
        setFieldError('name', 'categoryForm.existsInactive');
        return;
      }
      const { created } = result;
      setSkipped(result.skipped);
      if (!created.length) return;
      toast.success(
        created.length === 1
          ? t('setup.products.categoryAdded', { name: created[0]?.name })
          : t('categoryForm.result.created', { count: created.length })
      );
      reset({ name: '' });
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      created.forEach((cat) => onAdded?.(cat));
    },
  });

  const nameField = field('name');

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Input
          label={t('setup.products.categoryName')}
          hint={t('setup.products.categoryHint')}
          maxLength={MANY_MAX_LENGTH}
          autoComplete="off"
          className="flex-1"
          {...nameField}
          onChange={(e) => {
            setSkipped([]);
            nameField.onChange(e);
          }}
        />
        <Button type="submit" variant="secondary" loading={submitting} className="sm:mt-7">
          {t('setup.products.addCategory')}
        </Button>
      </div>
      <SkippedCategories skipped={skipped} />
      <FormError ref={formErrorRef} message={formError} />
    </form>
  );
}
