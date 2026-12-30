import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card } from '../../../design-system';
import { unitCountText } from '../../../utils/packs';
import RepackDialog from './RepackDialog';
import { leftOverStock } from './repackRules';

/**
 * Stock on a product that is switched off: a customer brought a bag back after
 * its product was moved to loose. The product is in no list any more, so the
 * owner finds it here. stock: GET /stock.
 */
export default function LeftOverStock({ stock }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(null);
  const rows = leftOverStock(stock);
  if (!rows.length && !open) return null;
  return (
    <>
      {rows.length > 0 && (
        <Card className="mb-4 p-4" data-testid="left-over-stock">
          <p className="text-body-sm font-semibold text-fg">{t('repack.leftOver')}</p>
          <ul className="mt-2 divide-y divide-border">
            {rows.map(({ item, quantity }) => (
              <li key={item._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-sm">
                <span className="text-fg">
                  {item.name}: <bdi className="font-semibold">{unitCountText(quantity, item.unit, t)}</bdi>
                </span>
                <Button variant="secondary" onClick={() => setOpen(item)}>
                  {t('rowActions.product.repack')}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <RepackDialog item={open} onClose={() => setOpen(null)} />
    </>
  );
}
