import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, CardBody, CardHeader } from '../../../design-system';
import { noPrice } from '../../../utils/openPrice';
import { useCurrency } from '../../../utils/currency';
import { getCategories } from '../../../services/categoryService';
import { getItems } from '../../../services/itemService';
import { unwrap } from '../../stock/stockShared';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import CategoryQuickAdd from './CategoryQuickAdd';
import QuickProductForm from './QuickProductForm';
import ImportDrawer from './ImportDrawer';
import LoadError from '../parts/LoadError';

const SHOWN = 8;

/** Step 3: categories and products, typed in one by one or imported from a spreadsheet. */
export default function ProductsStep({ onContinue, onBack }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [importOpen, setImportOpen] = useState(false);
  const categories = useQuery({ queryKey: ['setup', 'categories'], queryFn: () => getCategories().then(unwrap) });
  const items = useQuery({ queryKey: ['setup', 'items'], queryFn: () => getItems().then(unwrap) });
  const cats = categories.data ?? [];
  const list = items.data ?? [];
  const loading = categories.isLoading || items.isLoading;
  const loadFailed = categories.isError || items.isError;
  const retryLoad = () => {
    for (const q of [categories, items]) if (q.isError) q.refetch();
  };

  return (
    <div>
      <StepHeading title={t('setup.steps.products.title')} description={t('setup.steps.products.description')} />

      {loading ? (
        <ListSkeleton rows={3} className="h-24" />
      ) : loadFailed ? (
        <LoadError onRetry={retryLoad} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            {cats.length === 0 ? (
              <Card>
                <CardHeader title={t('setup.products.firstCategoryTitle')} description={t('setup.products.firstCategoryBody')} />
                <CardBody>
                  <CategoryQuickAdd />
                </CardBody>
              </Card>
            ) : (
              <Card>
                <CardHeader
                  title={t('setup.products.addTitle')}
                  action={
                    <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
                      {t('setup.import.open')}
                    </Button>
                  }
                />
                <CardBody>
                  <QuickProductForm categories={cats} />
                </CardBody>
              </Card>
            )}

            {cats.length === 0 && (
              <Card>
                <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-body-sm text-muted">{t('setup.import.teaser')}</p>
                  <Button variant="secondary" onClick={() => setImportOpen(true)}>
                    {t('setup.import.open')}
                  </Button>
                </CardBody>
              </Card>
            )}
          </div>

          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader title={t('setup.products.yours', { count: list.length })} />
              <CardBody>
                {list.length === 0 ? (
                  <p className="text-body-sm text-muted">{t('setup.products.none')}</p>
                ) : (
                  <>
                    <ul className="divide-y divide-border">
                      {list.slice(0, SHOWN).map((it) => (
                        <li key={it._id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-body-sm font-medium text-fg">{it.name}</p>
                            <p className="truncate text-caption text-muted">
                              {[it.categoryId?.name, it.sku].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <span className="money shrink-0 text-body-sm text-fg">{noPrice(it) ? t('catalog.noPrice') : fmtCurr(it.sellingPrice, 0)}</span>
                        </li>
                      ))}
                    </ul>
                    {list.length > SHOWN && (
                      <p className="mt-2 text-caption text-muted">{t('setup.products.more', { count: list.length - SHOWN })}</p>
                    )}
                  </>
                )}
              </CardBody>
            </Card>

            {cats.length > 0 && (
              <Card>
                <CardHeader title={t('setup.products.categories')} />
                <CardBody className="flex flex-col gap-4">
                  <ul className="flex flex-wrap gap-2">
                    {cats.map((c) => (
                      <li key={c._id}>
                        <Badge variant="neutral" className="text-body-sm">{c.name}</Badge>
                      </li>
                    ))}
                  </ul>
                  <CategoryQuickAdd />
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      )}

      <ImportDrawer open={importOpen} onOpenChange={setImportOpen} categories={cats} items={list} />

      <StepFooter
        onBack={onBack}
        onContinue={onContinue}
        continueDisabled={list.length === 0}
        hint={list.length === 0 ? t('setup.products.needOne') : undefined}
      />
    </div>
  );
}
