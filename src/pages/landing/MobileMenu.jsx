import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Drawer, DrawerContent, DrawerTrigger, cn, focusRing } from '../../design-system';
import NavIcon from '../../navigation/navIcons';
import ContactCta from './ContactCta';
import CtaLink from './CtaLink';
import { NAV_LINKS } from './data/content';
import { scrollToSection } from './scrollToSection';
import { useInstallAction } from '../../pwa/useInstallAction';

/** Phone and tablet menu: section links, sign in and contact, in a side drawer. */
export default function MobileMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const installApp = useInstallAction();

  const go = (e, id) => {
    e.preventDefault();
    setOpen(false);
    // Wait for the drawer to close (it locks page scrolling while open).
    window.setTimeout(() => scrollToSection(id), 50);
  };

  return (
    <>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('landing.nav.openMenu')}>
            <NavIcon name="menu" />
          </Button>
        </DrawerTrigger>
        <DrawerContent title={t('landing.nav.menu')} side="end" className="ds-site">
          <nav aria-label={t('landing.nav.label')} className="px-2">
            <ul className="flex flex-col gap-1">
              {NAV_LINKS.map((l) => (
                <li key={l.id}>
                  <a
                    href={`#${l.id}`}
                    onClick={(e) => go(e, l.id)}
                    className={cn(
                      'flex min-h-touch items-center rounded-md px-3 text-body font-medium text-fg hover:bg-fg/5',
                      focusRing
                    )}
                  >
                    {t(l.label)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-4 flex flex-col gap-2 border-t border-border p-4">
            <CtaLink size="md" className="w-full" onClick={() => setOpen(false)} />
            <ContactCta size="md" variant="secondary" className="w-full" onClick={() => setOpen(false)} />
            {installApp.visible && (
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setOpen(false);
                  installApp.install();
                }}
              >
                {t('installApp.button')}
              </Button>
            )}
          </div>
        </DrawerContent>
      </Drawer>
      {installApp.dialog}
    </>
  );
}
