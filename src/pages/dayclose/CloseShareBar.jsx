import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Button, buttonVariants } from '../../design-system';
import { getAccountProfile } from '../../services/accountService';
import { copyText } from '../../utils/copyText';
import { printDayClose } from '../../utils/printDayClose';
import { closeSummaryRows, closeSummaryText, whatsAppLink } from './closeShare';
import { useMoney } from './useMoney';

/**
 * Print, Copy for WhatsApp and Open WhatsApp for a saved close. The text is
 * in the language on screen. The business name comes from the account
 * profile (same cache as the rest of the app); the slip works without it.
 */
export default function CloseShareBar({ close, dayLabel, branchName, handedToName = '' }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const lang = i18n.language === 'ur' ? 'ur' : 'en';
  const profile = useQuery({
    queryKey: ['account', 'profile'],
    queryFn: () => getAccountProfile().then((r) => r?.data?.data),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const business = profile.data?.organization?.name ?? '';
  const rows = closeSummaryRows(close, { t, money, dayLabel, branchName, business, lang, handedToName });
  const text = closeSummaryText(rows, { lang });

  const [copyState, setCopyState] = useState('idle'); // idle | copied | failed
  const timer = useRef(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(text);
    setCopyState(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    if (ok) timer.current = window.setTimeout(() => setCopyState('idle'), 2000);
  };

  return (
    <div className="mt-4 border-t border-border pt-4" data-testid="close-share">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => printDayClose({ rows, lang, title: t('dayClose.share.heading'), footer: t('print.developedBy') })}>
          {t('dayClose.share.print')}
        </Button>
        <Button variant="secondary" size="sm" onClick={copy}>
          {copyState === 'copied' ? t('dayClose.share.copied') : t('dayClose.share.copy')}
        </Button>
        <a
          href={whatsAppLink(text)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: 'secondary', size: 'sm' })}
        >
          {t('dayClose.share.openWhatsApp')}
        </a>
      </div>
      <p role="status" aria-live="polite" className="mt-2 text-caption font-medium empty:hidden">
        {copyState === 'copied' && <span className="text-success">{t('dayClose.share.copiedNote')}</span>}
        {copyState === 'failed' && <span className="text-danger">{t('dayClose.share.copyFailed')}</span>}
      </p>
    </div>
  );
}
