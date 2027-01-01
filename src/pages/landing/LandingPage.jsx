import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import DirectionProvider from '../../i18n/DirectionProvider';
import CounterDemo from './CounterDemo';
import FeatureGroups from './FeatureGroups';
import ContactSection from './ContactSection';
import Faq from './Faq';
import FloatingWhatsApp from './FloatingWhatsApp';
import FinalCta from './FinalCta';
import Footer from './Footer';
import ForWhom from './ForWhom';
import Header from './Header';
import Hero from './Hero';
import HowItWorks from './HowItWorks';
import ModulesIndex from './ModulesIndex';
import Pricing from './Pricing';
import StatsStrip from './StatsStrip';
import Testimonials from './Testimonials';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import './site.css';

/**
 * Public website at / (and /landing), built with the design system, for
 * visitors and signed-in people alike.
 */
export default function LandingPage() {
  const { t } = useTranslation();
  const reduced = usePrefersReducedMotion();
  const rootRef = useRef(null);
  // Sections only start hidden (for the fade in) once JavaScript is running
  // and the person has not asked for less motion. Otherwise all text is there.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reduced) return undefined;
    el.classList.add('js-reveal');
    return () => el.classList.remove('js-reveal');
  }, [reduced]);
  return (
    <DirectionProvider>
      <div ref={rootRef} className="ds-site min-h-screen bg-surface font-sans text-fg antialiased">
        <a
          href="#main"
          className="sr-only z-[60] rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
        >
          {t('app.skipToContent')}
        </a>
        <Header />
        <main id="main" tabIndex={-1} className="focus:outline-none">
          <Hero />
          <StatsStrip />
          <CounterDemo />
          <FeatureGroups />
          <ModulesIndex />
          <HowItWorks />
          <ForWhom />
          <Pricing />
          {/* Renders nothing until real customer quotes are added (see Testimonials.jsx). */}
          <Testimonials />
          <Faq />
          <ContactSection />
          <FinalCta />
        </main>
        <Footer />
        <FloatingWhatsApp />
      </div>
    </DirectionProvider>
  );
}
