import { useRef } from 'react';
import { Dialog, DialogContent } from '../../../design-system';

/**
 * The small box over the Counter for one cart line (its price, its weight).
 * inputRef: the box that gets the focus. searchRef: where the focus goes after,
 * or null for the button that opened it.
 */
export default function LineDialog({ open, onClose, title, description, inputRef, searchRef, children }) {
  const opener = useRef(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {open && (
        <DialogContent
          title={title}
          description={description}
          // Near the top on phones, so the keypad does not cover it
          className="max-w-sm max-sm:top-4 max-sm:max-h-[calc(100dvh-2rem)] max-sm:translate-y-0 max-sm:data-[state=open]:animate-none"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            opener.current = document.activeElement;
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            // The next box is open already (the price, after the weight) and has the focus
            if (document.activeElement?.tagName === 'INPUT') return;
            if (searchRef) searchRef.current?.focus();
            else if (opener.current?.tagName === 'BUTTON' && opener.current.isConnected) opener.current.focus();
          }}
        >
          {children}
        </DialogContent>
      )}
    </Dialog>
  );
}
