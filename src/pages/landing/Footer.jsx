import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Logo, cn, focusRing } from '../../design-system';
import ContactCta from './ContactCta';
import { CONTAINER } from './Section';
import { NAV_LINKS } from './data/content';
import { useContactAvailable } from './useContactAvailable';
import { useInstallAction } from '../../pwa/useInstallAction';

const linkClass = cn('inline-flex min-h-touch items-center rounded-md text-body-sm text-muted hover:text-fg', focusRing);

/** Brand, section links and account links. */
export default function Footer() {
  const { t } = useTranslation();
  const contact = useContactAvailable();
  const installApp = useInstallAction();
  return (
    <footer className="border-t border-border bg-surface-raised">
      <div className={cn(CONTAINER, 'grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4')}>
        <div className="lg:col-span-2">
          <Logo showTagline />
          <p className="mt-4 max-w-sm text-body-sm text-muted">{t('landing.footer.madeFor')}</p>
        </div>
        <nav aria-labelledby="footer-product">
          <h2 id="footer-product" className="text-body-sm font-semibold text-fg">{t('landing.footer.product')}</h2>
          <ul className="mt-2">
            {NAV_LINKS.map((l) => (
              <li key={l.id}>
                <a href={`#${l.id}`} className={linkClass}>
                  {t(l.label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-labelledby="footer-account">
          <h2 id="footer-account" className="text-body-sm font-semibold text-fg">{t('landing.footer.account')}</h2>
          <ul className="mt-2">
            <li>
              <Link to="/login" className={linkClass}>{t('landing.nav.signIn')}</Link>
            </li>
            {installApp.visible && (
              <li>
                <button type="button" onClick={installApp.install} className={linkClass}>
                  {t('installApp.button')}
                </button>
              </li>
            )}
            {contact && (
              <li className="mt-2">
                <ContactCta size="md" variant="secondary" />
              </li>
            )}
          </ul>
        </nav>
      </div>
      <div className="border-t border-border">
        <p className={cn(CONTAINER, 'py-6 text-caption text-muted')}>
          {t('landing.footer.rights', { year: new Date().getFullYear() })}
        </p>
      </div>
      {installApp.dialog}
    </footer>
  );
}
