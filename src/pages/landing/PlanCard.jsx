import { useTranslation } from 'react-i18next';
import ContactCta from './ContactCta';
import LandingIcon from './LandingIcon';

/**
 * One plan, by shop size. `billing` is null while prices are not shown: the
 * card then says "Contact us for price".
 */
export default function PlanCard({ plan, billing }) {
  const { t } = useTranslation();
  const k = (name) => t(`landing.pricing.plans.${plan.id}.${name}`);
  const amount = billing ? plan.price[billing] : null;

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-surface-raised p-6 shadow-sm">
      <h3 className="text-title-sm font-bold text-fg">{k('name')}</h3>
      <p className="mt-1 min-h-10 text-body-sm text-muted">{k('desc')}</p>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-2 border-t border-border pt-5">
        {billing ? (
          <>
            <span dir="ltr" className="money text-display font-bold text-fg">
              Rs {amount.toLocaleString('en-US')}
            </span>
            <span className="text-body-sm text-muted">
              {t(billing === 'yearly' ? 'landing.pricing.perMonthYearly' : 'landing.pricing.perMonth')}
            </span>
          </>
        ) : (
          <span className="text-title-sm font-bold text-fg">{t('landing.pricing.contact')}</span>
        )}
      </p>
      <ul className="mt-5 flex flex-1 flex-col gap-2.5">
        {['branches', 'chosen'].map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-body-sm text-fg">
            <LandingIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2.5} />
            {f === 'chosen' ? t('landing.pricing.chosen') : k(f)}
          </li>
        ))}
      </ul>
      <ContactCta size="md" variant="secondary" className="mt-6 w-full" />
    </div>
  );
}
