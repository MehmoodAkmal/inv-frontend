import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, Input } from '../../../design-system';
import { useForm } from '../../../forms';
import { createCategory } from '../../../services/categoryService';
import { unwrap } from '../../stock/stockShared';
import { assertOk } from '../../customers/customerFormRules';
import { categoryNameRule } from '../../categories/categoryFormRules';

const SCHEMA = { name: categoryNameRule('setup.products.categoryRequired') };

/**
 * Name box + "Add category". Calls onAdded(category). A name already used
 * (409 DUPLICATE, errors.name) shows under the box; other problems below it.
 */
export default function CategoryQuickAdd({ onAdded }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: '' },
    validate: SCHEMA,
    onSubmit: async ({ name }, { reset }) => {
      const cat = unwrap(assertOk(await createCategory({ name: name.trim() })));
      toast.success(t('setup.products.categoryAdded', { name: cat?.name ?? name.trim() }));
      reset({ name: '' });
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      onAdded?.(cat);
    },
  });

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Input
          label={t('setup.products.categoryName')}
          hint={t('setup.products.categoryHint')}
          maxLength={100}
          autoComplete="off"
          className="flex-1"
          {...field('name')}
        />
        <Button type="submit" variant="secondary" loading={submitting} className="sm:mt-7">
          {t('setup.products.addCategory')}
        </Button>
      </div>
      <FormError ref={formErrorRef} message={formError} />
    </form>
  );
}
