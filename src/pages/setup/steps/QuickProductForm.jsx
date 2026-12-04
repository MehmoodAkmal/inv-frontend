import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Input, MoneyInput, Select } from '../../../design-system';
import { createItem } from '../../../services/itemService';
import { errorMessage, unwrap } from '../../stock/stockShared';

const UNITS = ['piece', 'kg', 'bag', 'litre', 'box'];

/** Quick "add a product": name, category, unit, cost, price. The SKU is made by the server. */
export default function QuickProductForm({ categories }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: '', categoryId: categories[0]?._id ?? '', unit: 'piece', cost: '', price: '' });
  const [tried, setTried] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const categoryId = categories.some((c) => c._id === form.categoryId) ? form.categoryId : (categories[0]?._id ?? '');

  const errors = {
    name: form.name.trim().length < 2 ? t('setup.products.nameRequired') : null,
    categoryId: !categoryId ? t('setup.products.chooseCategory') : null,
    cost: form.cost === '' ? t('setup.products.costRequired') : null,
    price: form.price === '' ? t('setup.products.priceRequired') : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const add = useMutation({
    mutationFn: () =>
      createItem({
        name: form.name.trim(),
        categoryId,
        unit: form.unit,
        costPrice: Number(form.cost),
        sellingPrice: Number(form.price),
      }).then(unwrap),
    onSuccess: (item) => {
      toast.success(t('setup.products.added', { name: item?.name ?? form.name.trim(), sku: item?.sku ?? '' }));
      setForm((f) => ({ ...f, name: '', cost: '', price: '' }));
      setTried(false);
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => toast.error(errorMessage(err, t('setup.saveFailed'))),
  });

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (!hasErrors) add.mutate();
  };
  const err = (k) => (tried && errors[k] ? errors[k] : undefined);

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Input
        label={t('setup.products.name')}
        required
        value={form.name}
        onChange={(e) => set('name')(e.target.value)}
        maxLength={150}
        error={err('name')}
        className="sm:col-span-2"
      />
      <Select
        label={t('setup.products.category')}
        required
        value={categoryId}
        onValueChange={set('categoryId')}
        options={categories.map((c) => ({ value: c._id, label: c.name }))}
        error={err('categoryId')}
      />
      <Select
        label={t('setup.products.unit')}
        value={form.unit}
        onValueChange={set('unit')}
        options={UNITS.map((u) => ({ value: u, label: t(`setup.units.${u}`) }))}
      />
      <MoneyInput label={t('setup.products.cost')} hint={t('setup.products.costHint')} required value={form.cost} onChange={set('cost')} error={err('cost')} />
      <MoneyInput label={t('setup.products.price')} hint={t('setup.products.priceHint')} required value={form.price} onChange={set('price')} error={err('price')} />
      <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-caption text-muted">{t('setup.products.skuAuto')}</p>
        <Button type="submit" loading={add.isPending}>
          {t('setup.products.add')}
        </Button>
      </div>
    </form>
  );
}
