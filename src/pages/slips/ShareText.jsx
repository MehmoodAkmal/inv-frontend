import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '../../design-system';
import { copyText } from '../../utils/copyText';
import { whatsAppNumber } from '../../utils/phone';
import { whatsAppLink } from '../dayclose/closeShare';

/**
 * A message to a customer: the text as it will be sent, then Copy and WhatsApp.
 * WhatsApp opens the customer's own chat, or the chat picker without a mobile
 * number. `children`: more buttons before these two.
 */
export default function ShareText({ text, phone, children }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(null); // null | true | false (it failed)
  return (
    <div className="flex flex-col gap-3">
      <p
        className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-surface p-3 text-body-sm text-fg [overflow-wrap:anywhere]"
        data-testid="share-text"
      >
        {text}
      </p>
      {!whatsAppNumber(phone) && <p className="text-caption text-muted">{t('slips.noMobile')}</p>}
      <div className="flex flex-wrap gap-2">
        {children}
        <Button variant="secondary" onClick={async (e) => setCopied(await copyText(text, e.currentTarget.parentElement))}>
          {copied ? t('dayClose.share.copied') : t('slips.copyText')}
        </Button>
        <a href={whatsAppLink(text, phone)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary' })}>
          {t('dayClose.share.openWhatsApp')}
        </a>
      </div>
      <p role="status" className="text-caption font-medium text-danger empty:hidden">
        {copied === false && t('dayClose.share.copyFailed')}
      </p>
    </div>
  );
}
