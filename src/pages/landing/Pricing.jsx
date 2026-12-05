import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import BillingToggle from './BillingToggle';
import LandingIcon from './LandingIcon';
import PlanCard from './PlanCard';
import Section from './Section';
import { PLANS } from './data/plans';

/** Plans with a monthly / yearly switch. Prices are not final yet. */
export default function Pricing() {
  const { t } = useTranslation();
  const [billing, setBilling] = useState('monthly');
  return (
    <Section id="pricing" eyebrow={t('landing.pricing.eyebrow')} title={t('landing.pricing.title')} sub={t('landing.pricing.sub')}>
      <div className="flex flex-col items-center gap-4">
        <p className="flex max-w-xl items-start gap-2 rounded-md bg-warning/10 px-4 py-3 text-start text-body-sm font-medium text-warning">
          <LandingIcon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
          {t('landing.pricing.notFinal')}
        </p>
        <BillingToggle value={billing} onChange={setBilling} />
      </div>
      <ul className="mt-10 grid gap-6 md:grid-cols-3">
        {PLANS.map((plan) => (
          <li key={plan.id}>
            <PlanCard plan={plan} billing={billing} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
