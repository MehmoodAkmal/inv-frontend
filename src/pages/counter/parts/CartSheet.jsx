import * as RadixDialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { Button, cn } from '../../../design-system';
import { CloseButton, DialogOverlay } from '../../../design-system/Dialog';
import { useCurrency } from '../../../utils/currency';
import CounterIcon from './CounterIcon';

/** Phone: sticky bar at the bottom with the item count, the total (null = a price is missing) and "Cart & pay". */
export function CartBar({ count, total, onOpen }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  return (
    <div className="shrink-0 border-t border-border bg-surface-raised p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <Button size="lg" className="h-14 w-full justify-between text-body" onClick={onOpen} data-testid="cart-bar">
        <span className="flex items-center gap-2">
          <CounterIcon name="cart" />
          {count > 0 ? t('counter.cart.items', { count }) : t('counter.cart.title')}
        </span>
        <span className="money">{total === null ? '—' : fmtCurr(total)}</span>
      </Button>
    </div>
  );
}

/** Phone: the cart slides up from the bottom and covers most of the screen. */
export function CartSheet({ open, onOpenChange, children }) {
  const { t } = useTranslation();
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <DialogOverlay />
        <RadixDialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            'ds-motion fixed inset-x-0 bottom-0 z-50 flex h-[92dvh] flex-col overflow-hidden rounded-t-xl border-t border-border bg-surface-raised text-fg shadow-xl focus:outline-none',
            'data-[state=open]:animate-[ds-fade-in_150ms_ease-out]'
          )}
        >
          <div className="flex shrink-0 items-center justify-between ps-3">
            <RadixDialog.Title className="sr-only">{t('counter.cart.title')}</RadixDialog.Title>
            <span aria-hidden="true" className="mx-auto h-1.5 w-12 rounded-full bg-fg/20" />
            <CloseButton className="h-12 w-12" />
          </div>
          <div className="min-h-0 flex-1">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
