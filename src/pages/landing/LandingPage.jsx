import { useTranslation } from 'react-i18next';
import DirectionProvider from '../../i18n/DirectionProvider';
import FeatureCarousel from './FeatureCarousel';
import FeatureGrid from './FeatureGrid';
import Faq from './Faq';
import FinalCta from './FinalCta';
import Footer from './Footer';
import ForWhom from './ForWhom';
import Header from './Header';
import Hero from './Hero';
import HowItWorks from './HowItWorks';
import Pricing from './Pricing';
import Testimonials from './Testimonials';
import './site.css';

/**
 * Public website at / (and /landing). Always the new design system, for
 * visitors and signed-in people alike (the "old design" switch is app-only).
 */
export default function LandingPage() {
  const { t } = useTranslation();
  return (
    <DirectionProvider>
      <div className="ds-site min-h-screen bg-surface font-sans text-fg antialiased">
        <a
          href="#main"
          className="sr-only z-[60] rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
        >
          {t('app.skipToContent')}
        </a>
        <Header />
        <main id="main" tabIndex={-1} className="focus:outline-none">
          <Hero />
          <FeatureCarousel />
          <FeatureGrid />
          <HowItWorks />
          <ForWhom />
          <Pricing />
          {/* Renders nothing until real customer quotes are added (see Testimonials.jsx). */}
          <Testimonials />
          <Faq />
          <FinalCta />
        </main>
        <Footer />
      </div>
    </DirectionProvider>
  );
}
