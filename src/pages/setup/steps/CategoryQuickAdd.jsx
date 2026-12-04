import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Input } from '../../../design-system';
import { createCategory } from '../../../services/categoryService';
import { errorMessage, unwrap } from '../../stock/stockShared';

/** Name box + "Add category". Calls onAdded(category). */
export default function CategoryQuickAdd({ onAdded }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [tried, setTried] = useState(false);
  const error = name.trim().length < 2 ? t('setup.products.categoryRequired') : null;

  const add = useMutation({
    mutationFn: () => createCategory({ name: name.trim() }).then(unwrap),
    onSuccess: (cat) => {
      toast.success(t('setup.products.categoryAdded', { name: cat?.name ?? name.trim() }));
      setName('');
      setTried(false);
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      onAdded?.(cat);
    },
    onError: (err) => toast.error(errorMessage(err, t('setup.saveFailed'))),
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!error) add.mutate();
      }}
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
    >
      <Input
        label={t('setup.products.categoryName')}
        hint={t('setup.products.categoryHint')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={60}
        error={tried && error ? error : undefined}
        className="flex-1"
      />
      <Button type="submit" variant="secondary" loading={add.isPending} className="sm:mt-7">
        {t('setup.products.addCategory')}
      </Button>
    </form>
  );
}
