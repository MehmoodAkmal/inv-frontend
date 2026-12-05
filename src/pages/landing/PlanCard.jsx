import { useTranslation } from 'react-i18next';
import { Badge, cn } from '../../design-system';
import CtaLink from './CtaLink';
import LandingIcon from './LandingIcon';

/** One pricing plan. */
export default function PlanCard({ plan, billing }) {
  const { t } = useTranslation();
  const k = (name) => t(`landing.pricing.plans.${plan.id}.${name}`);
  const price = billing === 'yearly' ? plan.yearly : plan.monthly;
  const period = plan.free
    ? t('landing.pricing.forever')
    : billing === 'yearly'
      ? t('landing.pricing.perMonthYearly')
      : t('landing.pricing.perMonth');

  return (
    <div
      className={cn(
        'relative flex h-full flex-col rounded-xl border bg-surface-raised p-6 shadow-sm',
        plan.highlight ? 'border-primary shadow-card-md ring-1 ring-primary' : 'border-border'
      )}
    >
      {plan.highlight && (
        <Badge variant="primary" className="absolute -top-3 start-6 bg-primary text-primary-foreground ring-primary">
          {t('landing.pricing.popular')}
        </Badge>
      )}
      <h3 className="text-title-sm font-bold text-fg">{k('name')}</h3>
      <p className="mt-1 min-h-10 text-body-sm text-muted">{k('desc')}</p>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-2 border-t border-border pt-5">
        <span className="money text-display font-bold text-fg">{price}</span>
        <span className="text-body-sm text-muted">{period}</span>
      </p>
      <ul className="mt-5 flex flex-1 flex-col gap-2.5">
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-body-sm text-fg">
            <LandingIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2.5} />
            {k(f)}
          </li>
        ))}
      </ul>
      <CtaLink
        size="md"
        variant={plan.highlight ? 'primary' : 'secondary'}
        label={t('landing.pricing.cta')}
        className="mt-6 w-full"
      />
    </div>
  );
}
