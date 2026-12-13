import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, Input, MoneyInput, Select } from '../../../design-system';
import { compose, maxLen, minLen, money, priceNotBelowCost, required, useForm, validateWith } from '../../../forms';
import { createItem } from '../../../services/itemService';
import { unwrap } from '../../stock/stockShared';
import { assertOk } from '../../customers/customerFormRules';
import { UNITS } from '../../stock/products/productFormUtils';
import { selectField } from '../parts/selectField';

const nameMessage = 'setup.products.nameRequired';
// Same limits as the server (POST /items). Selling below cost is refused.
const validateProduct = validateWith(
  {
    name: compose(required(nameMessage), minLen(2, nameMessage), maxLen(150)),
    categoryId: required('setup.products.chooseCategory'),
    unit: required(),
    cost: [required('setup.products.costRequired'), money()],
    price: [required('setup.products.priceRequired'), money()],
  },
  priceNotBelowCost('cost', 'price')
);
// Server keys → form fields.
const FIELD_MAP = { costPrice: 'cost', sellingPrice: 'price' };

/**
 * Quick "add a product": name, category, unit, cost, price. The SKU is made by
 * the server. Problems show under the field (the price rule, a name or code
 * already used…) or above the button.
 */
export default function QuickProductForm({ categories }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // A category that is no longer in the list falls back to the first one.
  const pickCategory = (id) => (categories.some((c) => c._id === id) ? id : (categories[0]?._id ?? ''));

  const { values, field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: '', categoryId: categories[0]?._id ?? '', unit: 'piece', cost: '', price: '' },
    validate: (v) => validateProduct({ ...v, categoryId: pickCategory(v.categoryId) }),
    fieldMap: FIELD_MAP,
    onSubmit: async (v, { reset }) => {
      const categoryId = pickCategory(v.categoryId);
      const item = unwrap(
        assertOk(
          await createItem({
            name: v.name.trim(),
            categoryId,
            unit: v.unit,
            costPrice: Number(v.cost),
            sellingPrice: Number(v.price),
          })
        )
      );
      toast.success(t('setup.products.added', { name: item?.name ?? v.name.trim(), sku: item?.sku ?? '' }));
      // Keep the category and unit for the next product
      reset({ name: '', categoryId, unit: v.unit, cost: '', price: '' });
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['items'] });
    },
  });
  const category = field('categoryId');

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Input label={t('setup.products.name')} required maxLength={150} className="sm:col-span-2" {...field('name')} />
      <Select
        label={t('setup.products.category')}
        required
        options={categories.map((c) => ({ value: c._id, label: c.name }))}
        {...selectField(category)}
        value={pickCategory(values.categoryId)}
      />
      <Select
        label={t('setup.products.unit')}
        options={UNITS.map((u) => ({ value: u, label: t(`setup.units.${u}`) }))}
        {...selectField(field('unit'))}
      />
      <MoneyInput label={t('setup.products.cost')} hint={t('setup.products.costHint')} required {...field('cost')} />
      <MoneyInput label={t('setup.products.price')} hint={t('setup.products.priceHint')} required {...field('price')} />
      <FormError ref={formErrorRef} message={formError} className="sm:col-span-2" />
      <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-caption text-muted">{t('setup.products.skuAuto')}</p>
        <Button type="submit" loading={submitting}>
          {t('setup.products.add')}
        </Button>
      </div>
    </form>
  );
}
