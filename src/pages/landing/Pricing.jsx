import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import BillingToggle from './BillingToggle';
import Reveal from './Reveal';
import LandingIcon from './LandingIcon';
import PlanCard from './PlanCard';
import Section from './Section';
import { EVERY_PLAN, PLANS, PRICING_MODE, pricingMode } from './data/plans';

/**
 * Plans by shop size and what every plan includes. In 'prices' mode it adds the
 * monthly / yearly switch and the "not final" note (see data/plans.js).
 */
export default function Pricing({ mode = PRICING_MODE, plans = PLANS }) {
  const { t } = useTranslation();
  const [billing, setBilling] = useState('monthly');
  const showPrices = pricingMode(mode, plans) === 'prices';
  return (
    <Section id="pricing" eyebrow={t('landing.pricing.eyebrow')} title={t('landing.pricing.title')} sub={t('landing.pricing.sub')}>
      {showPrices && (
        <div className="mb-10 flex flex-col items-center gap-4">
          <p className="flex max-w-xl items-start gap-2 rounded-md bg-warning/10 px-4 py-3 text-start text-body-sm font-medium text-warning">
            <LandingIcon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
            {t('landing.pricing.notFinal')}
          </p>
          <BillingToggle value={billing} onChange={setBilling} />
        </div>
      )}
      <ul className="grid gap-6 md:grid-cols-3">
        {plans.map((plan, i) => (
          <Reveal as="li" index={i} key={plan.id}>
            <PlanCard plan={plan} billing={showPrices ? billing : null} />
          </Reveal>
        ))}
      </ul>
      <div className="mt-8 rounded-xl border border-border bg-surface-raised p-6 shadow-sm">
        <h3 className="text-body font-semibold text-fg">{t('landing.pricing.everyTitle')}</h3>
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {EVERY_PLAN.map((id) => (
            <li key={id} className="flex items-start gap-2.5 text-body-sm text-fg">
              <LandingIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2.5} />
              {t(`landing.pricing.every.${id}`)}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-body-sm text-muted">{t('landing.pricing.featuresNote')}</p>
      </div>
    </Section>
  );
}
