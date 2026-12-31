import * as RadixDialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from './cn';
import '../i18n';

export const Dialog = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;

export function DialogOverlay({ className }) {
  return (
    <RadixDialog.Overlay
      className={cn(
        'ds-motion fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-[ds-fade-in_150ms_ease-out]',
        className
      )}
    />
  );
}

export function CloseButton({ className }) {
  const { t } = useTranslation();
  return (
    <RadixDialog.Close
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-fg/5 hover:text-fg',
        focusRing,
        className
      )}
      aria-label={t('common.close')}
    >
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </RadixDialog.Close>
  );
}

/**
 * The part of a modal that scrolls; the title above it never moves. The padding
 * sits inside, so a sticky DialogFooter reaches the edge, and scroll-pb keeps a
 * focused field above that footer.
 */
export function DialogBody({ children }) {
  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain scroll-pb-32" data-dialog-scroll>
      <div className="px-5 py-4">{children}</div>
    </div>
  );
}

/**
 * Centered modal. `title` is required for screen readers.
 * <Dialog open onOpenChange><DialogContent title="…">…<DialogFooter/></DialogContent></Dialog>
 */
export function DialogContent({ title, description, className, children, ...props }) {
  return (
    <RadixDialog.Portal>
      <DialogOverlay />
      <RadixDialog.Content
        className={cn(
          'ds-motion fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col',
          'overflow-hidden supports-[height:100dvh]:max-h-[90dvh]',
          'rounded-xl border border-border bg-surface-raised text-fg shadow-xl',
          'data-[state=open]:animate-[ds-pop-in_150ms_ease-out] focus:outline-none',
          className
        )}
        {...(description ? {} : { 'aria-describedby': undefined })}
        {...props}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0 pt-2">
            <RadixDialog.Title className="text-title-sm font-semibold text-fg">{title}</RadixDialog.Title>
            {description && (
              <RadixDialog.Description className="mt-1 text-body-sm text-muted">
                {description}
              </RadixDialog.Description>
            )}
          </div>
          <CloseButton className="-me-2" />
        </div>
        <DialogBody>{children}</DialogBody>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

/**
 * The button row, always in view at the bottom. Keep it inside the <form> (or
 * wrapper) it belongs to, as the last thing: it can't rise above its parent.
 * mb is important because space-y-* on the parent would reset it.
 */
export function DialogFooter({ className, ...props }) {
  return (
    <div
      className={cn(
        'sticky bottom-0 z-10 -mx-5 !-mb-4 mt-4 flex flex-wrap justify-end gap-2 border-t border-border bg-surface-raised px-5 py-3',
        className
      )}
      {...props}
    />
  );
}
