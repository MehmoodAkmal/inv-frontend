import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

export default function Modal({ isOpen, onClose, title, children, maxWidth = 'max-w-md' }) {
  const { t } = useTranslation();
  const panelRef = useRef(null);

  // Move keyboard focus into the dialog when it opens (a field with autoFocus keeps it)
  useEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // A dropdown that closed itself on this Escape marks it handled; keep the form open then.
    const handler = (e) => e.key === 'Escape' && !e.defaultPrevented && onClose();
    document.addEventListener('keydown', handler);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handler);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`outline-none bg-white dark:bg-neutral-900 rounded-2xl w-full ${maxWidth} shadow-card-lg border border-slate-200/60 dark:border-neutral-800 p-6 max-h-[90vh] overflow-y-auto overflow-x-hidden`}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id="modal-title" className="text-base font-bold text-slate-900 dark:text-white">
            {title}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors"
            aria-label={t('common.closeModal')}
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
