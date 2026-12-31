import * as RadixDialog from '@radix-ui/react-dialog';
import { cn } from './cn';
import { CloseButton, DialogOverlay } from './Dialog';

export const Drawer = RadixDialog.Root;
export const DrawerTrigger = RadixDialog.Trigger;
export const DrawerClose = RadixDialog.Close;

const SIDES = {
  // "start" is the left edge in English and the right edge in Urdu.
  start:
    'start-0 border-e data-[state=open]:animate-[ds-slide-from-left_200ms_ease-out] rtl:data-[state=open]:animate-[ds-slide-from-right_200ms_ease-out]',
  end: 'end-0 border-s data-[state=open]:animate-[ds-slide-from-right_200ms_ease-out] rtl:data-[state=open]:animate-[ds-slide-from-left_200ms_ease-out]',
};

/**
 * Side panel built on Radix Dialog (focus trapped, Esc closes).
 * side: 'start' | 'end'. Set `hideTitle` to keep the title for screen readers only.
 */
export function DrawerContent({
  title,
  hideTitle = false,
  side = 'end',
  className,
  children,
  ...props
}) {
  return (
    <RadixDialog.Portal>
      <DialogOverlay />
      <RadixDialog.Content
        aria-describedby={undefined}
        className={cn(
          'ds-motion fixed inset-y-0 z-50 flex w-[min(20rem,85vw)] flex-col border-border bg-surface-raised text-fg shadow-xl focus:outline-none',
          SIDES[side],
          className
        )}
        {...props}
      >
        <div
          className={cn(
            'flex shrink-0 items-center justify-between gap-2 px-4 py-2',
            hideTitle && 'justify-end'
          )}
        >
          <RadixDialog.Title className={cn('text-body font-semibold text-fg', hideTitle && 'sr-only')}>
            {title}
          </RadixDialog.Title>
          <CloseButton />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pb-32">{children}</div>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
