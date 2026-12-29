import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Card, EmptyState, FormError, NativeSelect } from '../../design-system';
import { messageText, parseServerError } from '../../forms';
import { useDateFormat } from '../../utils/dates';
import { useMoney } from '../dayclose/useMoney';
import ListSkeleton from '../stock/parts/ListSkeleton';
import { rateHistoryQuery } from './rateQueries';

/** One save: when, who, and which rates changed. */
function SavedRates({ sheet }) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();
  const money = useMoney();
  const changed = sheet.lines.filter((l) => l.rate !== l.previousRate);
  const kept = sheet.lines.length - changed.length;
  const name = [sheet.by?.firstName, sheet.by?.lastName].filter(Boolean).join(' ');
  return (
    <Card as="li" className="p-4">
      <p className="text-body-sm font-semibold text-fg">
        <bdi>{formatDateTime(sheet.createdAt)}</bdi>
      </p>
      {name && <p className="ds-name text-caption text-muted">{t('rates.savedBy', { name })}</p>}
      <ul className="mt-2 space-y-1 text-body-sm text-fg">
        {changed.map((l) => (
          <li key={l.itemId} className="ds-name">
            <bdi>{l.name}</bdi>
            {': '}
            {l.previousRate != null && (
              <>
                <bdi className="money text-muted">{money(l.previousRate)}</bdi>{' '}
                <span aria-hidden="true" className="inline-block rtl:rotate-180">
                  →
                </span>
                <span className="sr-only">{t('rates.to')}</span>{' '}
              </>
            )}
            <bdi className="money font-semibold">{money(l.rate)}</bdi>
          </li>
        ))}
        {kept > 0 && <li className="text-muted">{t('rates.kept', { count: kept })}</li>}
      </ul>
    </Card>
  );
}

/** Every save of the rates, newest first. products: today's daily products, for the filter. */
export default function RateHistory({ products = [] }) {
  const { t } = useTranslation();
  const [itemId, setItemId] = useState('');
  const q = useInfiniteQuery(rateHistoryQuery(itemId));
  const sheets = q.data?.pages.flatMap((p) => p.rows) ?? [];

  return (
    <div className="flex flex-col gap-4">
      {products.length > 0 && (
        <NativeSelect
          label={t('rates.product')}
          className="sm:w-72"
          value={itemId}
          onChange={setItemId}
          options={[{ value: '', label: t('rates.allProducts') }, ...products.map((p) => ({ value: p.id, label: p.name }))]}
        />
      )}
      {q.isPending ? (
        <ListSkeleton rows={4} className="h-24" />
      ) : sheets.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {sheets.map((sheet) => (
            <SavedRates key={sheet.id} sheet={sheet} />
          ))}
        </ol>
      ) : (
        !q.isError && <EmptyState title={t('rates.historyEmpty')} />
      )}
      {q.isError ? (
        <FormError
          message={messageText(t, parseServerError(q.error).formError)}
          onRetry={() => (q.isFetchNextPageError ? q.fetchNextPage() : q.refetch())}
        />
      ) : (
        q.hasNextPage && (
          <Button variant="secondary" className="self-center" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
            {t('rates.showMore')}
          </Button>
        )
      )}
    </div>
  );
}
