import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import Pricing from '../pages/landing/Pricing';
import { PLANS, PRICING_MODE } from '../pages/landing/data/plans';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { setLanguage } from '../i18n';

let mockUser = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
  }),
}));

// A made-up number, only for these tests.
const TEST_NUMBER = '0300 0000000';
const waLinks = (root = document.body) => [...root.querySelectorAll('a[href*="wa.me"]')];
const prices = (plans) => render(
  <MemoryRouter>
    <Pricing mode="prices" plans={plans} />
  </MemoryRouter>
);

const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>
  );

describe('LandingPage', () => {
  beforeEach(() => {
    mockUser = null;
    vi.clearAllMocks();
    document.documentElement.classList.remove('dark');
    localStorage.clear();
    // Never depend on a number from the developer's own environment
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', '');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await act(() => setLanguage('en'));
  });

  it('has one h1 with the headline and landmarks', () => {
    renderPage();
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent("Your shop's stock, sales and udhaar in one place");
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('renders the key sections', () => {
    renderPage();
    for (const name of [
      'The internet stops, the selling does not',
      'Everything a shop needs, grouped by job',
      'From first sign in to first sale in three steps',
      'Made for shops like yours',
      'Simple plans',
      'Questions owners ask',
      "Keep your shop's records in one place",
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(document.querySelector('[aria-roledescription="carousel"]')).toBeNull();
  });

  it('shows no testimonials, ratings or invented customer numbers', () => {
    const { container } = renderPage();
    expect(container.querySelector('#testimonials')).toBeNull();
    expect(container.querySelector('blockquote')).toBeNull();
    const text = container.textContent;
    expect(text).not.toMatch(/testimonial|customer stories|trusted by|what shop owners say|★/i);
    expect(text).not.toMatch(/calculator|profit boost|hours saved/i);
  });

  it('without a number: only sign in, no WhatsApp, no dead links, no sign up', () => {
    const { container } = renderPage();
    const signIn = screen.getAllByRole('link', { name: /^Sign in$/i });
    // header, hero, closing band and footer
    expect(signIn).toHaveLength(4);
    signIn.forEach((l) => expect(l).toHaveAttribute('href', '/login'));
    expect(waLinks()).toHaveLength(0);
    expect(container.querySelector('a[href="#"]')).toBeNull();
    container.querySelectorAll('a[href^="#"]').forEach((a) => {
      expect(document.getElementById(a.getAttribute('href').slice(1)), a.getAttribute('href')).not.toBeNull();
    });
    expect(screen.queryByRole('link', { name: /demo|WhatsApp/i })).toBeNull();
    expect(screen.getByText('Accounts are set up by the Smart Counter POS team.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the features' }).className).toContain('bg-primary');
    expect(screen.queryByRole('link', { name: /Start free|Sign up|Create an account/i })).toBeNull();
    expect(container.querySelector('a[href="/signup"]')).toBeNull();
    expect(container.textContent).not.toMatch(/sign up|free to start|start free/i);
    expect(screen.queryByRole('link', { name: /Go to dashboard/i })).toBeNull();
  });

  it('shows phone and email in the Contact section, with or without a WhatsApp number', () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', '');
    const { container } = renderPage();
    expect(container.querySelector('#contact a[href="tel:+923327003019"]')).not.toBeNull();
    expect(container.querySelector('#contact a[href^="mailto:"]')).not.toBeNull();
    expect(container.querySelector('#contact a[href^="https://wa.me"]')).toBeNull();
  });

  it('with a number: WhatsApp buttons that open safely with a ready message', () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', TEST_NUMBER);
    const { container } = renderPage();
    // hero and how it works
    expect(screen.getAllByRole('link', { name: 'Ask for a demo' })).toHaveLength(2);
    // three plans, closing band and footer
    expect(screen.getAllByRole('link', { name: 'Contact us on WhatsApp' })).toHaveLength(5);
    const links = waLinks();
    // the seven above, the Contact section and the floating button
    expect(links).toHaveLength(9);
    links.forEach((l) => {
      expect(l.getAttribute('href')).toBe(
        `https://wa.me/923000000000?text=${encodeURIComponent('Assalam o alaikum, I would like a demo of Smart Counter POS.')}`
      );
      expect(l).toHaveAttribute('target', '_blank');
      expect(l).toHaveAttribute('rel', 'noopener noreferrer');
    });
    expect(container.querySelector('a[href="#"]')).toBeNull();
    // hero and closing band
    expect(screen.getAllByText(/Already have an account/)).toHaveLength(2);
    expect(screen.queryByText('Accounts are set up by the Smart Counter POS team.')).toBeNull();
  });

  it('adds WhatsApp to the mobile menu when there is a number', () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', TEST_NUMBER);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('dialog');
    expect(within(menu).getByRole('link', { name: 'Contact us on WhatsApp' })).toBeInTheDocument();
    expect(within(menu).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('writes the ready message in Urdu when the page is in Urdu', async () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', TEST_NUMBER);
    renderPage();
    await act(() => setLanguage('ur'));
    const href = waLinks()[0].getAttribute('href');
    expect(decodeURIComponent(href.split('?text=')[1])).toBe('السلام علیکم، مجھے سمارٹ کاؤنٹر کا ڈیمو چاہیے۔');
  });

  it('shows no WhatsApp buttons to signed-in people', () => {
    vi.stubEnv('VITE_SUPPORT_WHATSAPP', TEST_NUMBER);
    mockUser = { id: 'u1', role: 'admin' };
    renderPage();
    expect(waLinks()).toHaveLength(0);
  });

  it('shows Go to dashboard for a signed-in owner', () => {
    mockUser = { id: 'u1', role: 'admin' };
    renderPage();
    const links = screen.getAllByRole('link', { name: /Go to dashboard/i });
    expect(links.length).toBeGreaterThan(0);
    links.forEach((l) => expect(l).toHaveAttribute('href', '/dashboard'));
    // only the footer's account link still says Sign in
    expect(screen.getAllByRole('link', { name: /^Sign in$/i })).toHaveLength(1);
  });

  it('links a cashier to /pos and a platform admin to /superadmin', () => {
    mockUser = { id: 'u2', role: 'cashier' };
    const { unmount } = renderPage();
    expect(screen.getAllByRole('link', { name: /Go to dashboard/i })[0]).toHaveAttribute('href', '/pos');
    unmount();

    mockUser = { id: 'u3', role: 'superAdmin' };
    renderPage();
    expect(screen.getAllByRole('link', { name: /Go to dashboard/i })[0]).toHaveAttribute('href', '/superadmin');
  });

  it('asks visitors to contact us for price, with no amounts, switch or banner', () => {
    expect(PRICING_MODE).toBe('contact');
    const { container } = renderPage();
    expect(screen.getAllByText('Contact us for price')).toHaveLength(3);
    for (const name of ['One shop', 'A few branches', 'Many branches', 'Every plan']) {
      // "Many branches" is also a feature group name, so look inside Pricing.
      expect(within(container.querySelector('#pricing')).getByRole('heading', { level: 3, name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Yearly' })).toBeNull();
    expect(container.textContent).not.toMatch(/not final|\$|Rs \d|per month/i);
  });

  it('shows rupee prices with a monthly / yearly switch in prices mode', () => {
    prices(PLANS.map((p, i) => ({ ...p, price: { monthly: 2500 * (i + 1), yearly: 2000 * (i + 1) } })));
    expect(screen.getByText('Rs 2,500')).toBeInTheDocument();
    expect(screen.getByText(/Prices are not final/i)).toBeInTheDocument();
    expect(screen.queryByText('Contact us for price')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    expect(screen.getByRole('button', { name: 'Yearly' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Rs 2,000')).toBeInTheDocument();
    expect(screen.queryByText('Rs 2,500')).toBeNull();
  });

  it('falls back to contact when any amount is missing', () => {
    prices(PLANS.map((p, i) => ({ ...p, price: { monthly: 2500, yearly: i === 2 ? null : 2000 } })));
    expect(screen.getAllByText('Contact us for price')).toHaveLength(3);
    expect(screen.queryByText('Rs 2,500')).toBeNull();
  });

  it('no longer claims things the app does not do', () => {
    const removed =
      /100 products|100 پروڈکٹس|community support|priority support|account manager|free starter|enterprise|most popular|all your shops|کمیونٹی سپورٹ|ترجیحی سپورٹ|اکاؤنٹ مینیجر|تمام دکانوں/i;
    expect(JSON.stringify(en.landing)).not.toMatch(removed);
    expect(JSON.stringify(ur.landing)).not.toMatch(removed);
  });

  it('does not claim things that are switched off or not built', () => {
    const enBanned =
      /camera|day lock|closed days|protected|WhatsApp receipt|automatic backup|auto backup|FBR|\btax\b|card payment|online payment|label print|real.?time|live sync|\bfree\b|unlimited|play store|included in every plan|below cost|trusted by|customers use|rated/i;
    const urBanned = /کیمرا|کیمرے|مفت|لامحدود|ٹیکس|پلے اسٹور|خودکار بیک|بیک اپ|ریئل ٹائم|واٹس ایپ رسید|دن کا تالا|محفوظ ہیں بند/;
    // The pricing line "Unlimited products" was there before; it is listed in the review notes.
    const { products: _unlimited, ...everyOther } = en.landing.pricing.every;
    const en$ = JSON.stringify({ ...en.landing, pricing: { ...en.landing.pricing, every: everyOther } });
    const { products: _unlimitedUr, ...everyOtherUr } = ur.landing.pricing.every;
    const ur$ = JSON.stringify({ ...ur.landing, pricing: { ...ur.landing.pricing, every: everyOtherUr } });
    expect(en$).not.toMatch(enBanned);
    expect(ur$).not.toMatch(urBanned);
  });

  it('shows the page: six feature groups, three steps, four shop chips and six questions', () => {
    renderPage();
    expect(document.querySelectorAll('#features h3')).toHaveLength(6);
    expect(document.querySelectorAll('#how-it-works ol li')).toHaveLength(3);
    expect(document.querySelectorAll('#for-whom li')).toHaveLength(4);
    expect(document.querySelectorAll('#faq h3')).toHaveLength(6);
  });

  it('opens and closes FAQ answers', () => {
    renderPage();
    const q = screen.getByRole('button', { name: /How does customer credit \(udhaar\) work/i });
    const answer = document.getElementById(q.getAttribute('aria-controls'));
    expect(q).toHaveAttribute('aria-expanded', 'false');
    expect(answer).not.toBeVisible();
    fireEvent.click(q);
    expect(q).toHaveAttribute('aria-expanded', 'true');
    expect(answer).toBeVisible();
    expect(answer).toHaveTextContent(/Payments clear the oldest amount first/);
    fireEvent.click(q);
    expect(answer).not.toBeVisible();
  });

  it('switches to dark mode from the header', () => {
    renderPage();
    const header = screen.getByRole('banner');
    fireEvent.click(within(header).getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('switches to Urdu and right-to-left', async () => {
    renderPage();
    await act(() => setLanguage('ur'));
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('آپ کی دکان کا اسٹاک، بکری اور ادھار، سب ایک جگہ');
  });

  it('sizes every screenshot and lazy-loads all but the hero', () => {
    renderPage();
    const imgs = screen.getAllByRole('img').filter((i) => i.tagName === 'IMG');
    expect(imgs.length).toBeGreaterThan(1);
    imgs.forEach((img) => {
      expect(img).toHaveAttribute('width');
      expect(img).toHaveAttribute('height');
      expect(img.getAttribute('alt')).toBeTruthy();
      expect(img.getAttribute('src')).toMatch(/^\/landing\/.+-light\.webp$/);
    });
    expect(imgs[0]).toHaveAttribute('loading', 'eager');
    imgs.slice(1).forEach((img) => expect(img).toHaveAttribute('loading', 'lazy'));
  });

  it('uses dark screenshots in dark mode', () => {
    document.documentElement.classList.add('dark');
    renderPage();
    const hero = screen.getAllByRole('img').find((i) => i.tagName === 'IMG');
    expect(hero.getAttribute('src')).toBe('/landing/owner-home-dark.webp');
  });

  it('contains no hyphens or underscores in visible English copy', () => {
    const { container } = renderPage();
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
    const violations = [];
    let node = walker.nextNode();
    while (node) {
      const text = node.nodeValue.trim();
      if (text && (text.includes('-') || text.includes('_'))) violations.push(text);
      node = walker.nextNode();
    }
    expect(violations).toEqual([]);
  });
});
