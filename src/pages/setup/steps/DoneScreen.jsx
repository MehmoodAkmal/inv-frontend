import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, cn, focusRing } from '../../../design-system';
import NavIcon from '../../../navigation/navIcons';

const ACTIONS = [
  { key: 'sell', to: '/pos', icon: 'counter' },
  { key: 'stock', to: '/stock', icon: 'levels' },
  { key: 'home', to: '/dashboard', icon: 'home' },
];

/** "You're ready" with the three things most owners do next. */
export default function DoneScreen() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl py-6 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success" aria-hidden="true">
        <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <h1 className="mt-4 text-display font-bold text-fg rtl:leading-relaxed">{t('setup.ready.title')}</h1>
      <p className="mx-auto mt-2 max-w-xl text-body text-muted rtl:leading-loose">{t('setup.ready.body')}</p>
      <ul className="mt-8 grid gap-4 text-start sm:grid-cols-3">
        {ACTIONS.map((a) => (
          <li key={a.key}>
            <Link to={a.to} className={cn('block h-full rounded-lg', focusRing)}>
              <Card as="div" className="h-full p-4 transition-colors hover:border-primary">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
                  <NavIcon name={a.icon} />
                </span>
                <p className="mt-3 text-body font-semibold text-fg">{t(`setup.ready.${a.key}.title`)}</p>
                <p className="mt-1 text-body-sm text-muted">{t(`setup.ready.${a.key}.body`)}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
