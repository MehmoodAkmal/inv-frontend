import { useEffect, useRef, useState } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../design-system';
import { TAB_CHECK_EVENT, storedUser, tabProblem, tokenPerson } from '../../utils/session';

const fullName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ');

/** The name of the person signed in now, when it surely belongs to the saved token. */
function otherName() {
  const user = storedUser();
  const id = tokenPerson(localStorage.getItem('token'));
  return id && String(user?.id) !== id ? '' : fullName(user);
}

/** { kind: 'other' | 'signedOut', name } or null; the same object while nothing changed. */
function readState(prev) {
  const kind = tabProblem();
  if (!kind) return null;
  const name = kind === 'other' ? otherName() : '';
  return prev?.kind === kind && prev.name === name ? prev : { kind, name };
}

/**
 * Covers the whole tab when the sign-in it was opened with is gone: another
 * person signed in on this browser, or this person signed out in another tab.
 * It never reloads by itself, because half-filled work would be lost: when the
 * same person signs in again in another tab, the cover goes away and the page
 * underneath is as they left it.
 */
export default function TabSessionGuard({ onReload = () => window.location.reload() }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const contentRef = useRef(null);
  const open = Boolean(state);

  useEffect(() => {
    const check = () => setState(readState);
    // storage: another tab changed the sign-in. focus / visibilitychange: a phone
    // tab that slept may have missed it. TAB_CHECK_EVENT: a request was stopped.
    const events = ['storage', 'focus', 'pageshow', TAB_CHECK_EVENT];
    events.forEach((name) => window.addEventListener(name, check));
    document.addEventListener('visibilitychange', check);
    return () => {
      events.forEach((name) => window.removeEventListener(name, check));
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // Keyboard shortcuts (and the barcode scanner) must not work the page underneath.
  useEffect(() => {
    if (!open) return undefined;
    const stop = (e) => e.stopPropagation();
    window.addEventListener('keydown', stop, true);
    return () => window.removeEventListener('keydown', stop, true);
  }, [open]);

  if (!state) return null;
  const { kind, name } = state;
  const me = fullName(user);
  const prevent = (e) => e.preventDefault();

  return (
    <RadixDialog.Root open>
      <RadixDialog.Portal>
        <RadixDialog.Content
          ref={contentRef}
          dir={i18n.dir()}
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            // Not the button: a scanner's Enter would press it
            e.preventDefault();
            contentRef.current?.focus();
          }}
          onEscapeKeyDown={prevent}
          onInteractOutside={prevent}
          className="fixed inset-0 z-[10000] flex overflow-y-auto bg-surface px-4 py-8 font-sans text-fg focus:outline-none"
        >
          <div className="m-auto w-full max-w-md text-center">
            <RadixDialog.Title className="text-title font-bold text-fg">
              {t(`tabSession.${kind}.title`)}
            </RadixDialog.Title>
            <RadixDialog.Description className="mt-3 break-words text-body text-fg">
              {name ? t('tabSession.other.named', { name }) : t(`tabSession.${kind}.body`)}
            </RadixDialog.Description>
            <p className="mt-3 break-words text-body-sm text-muted">
              {me ? t('tabSession.carryOnNamed', { name: me }) : t('tabSession.carryOn')}
            </p>
            <p className="mt-3 text-body-sm text-muted">{t('tabSession.loss')}</p>
            <Button size="lg" className="mt-6 min-h-touch w-full" onClick={onReload}>
              {t('tabSession.reload')}
            </Button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
