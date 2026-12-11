import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import { setLanguage } from '../i18n';

let mockUser = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
  }),
}));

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
  });

  afterEach(async () => {
    await act(() => setLanguage('en'));
  });

  it('has one h1 with the headline and landmarks', () => {
    renderPage();
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent('Run every branch from one place');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('renders the key sections', () => {
    renderPage();
    for (const name of [
      'See the app at work',
      "Everything a shop needs, nothing it doesn't",
      'From first sign in to first sale in six steps',
      'Made for shops like yours',
      'Simple plans',
      'Questions owners ask',
      'Bring all your branches into one place',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(document.querySelector('[aria-roledescription="carousel"]')).toBeInTheDocument();
  });

  it('shows no testimonials, ratings or invented customer numbers', () => {
    const { container } = renderPage();
    expect(container.querySelector('#testimonials')).toBeNull();
    expect(container.querySelector('blockquote')).toBeNull();
    const text = container.textContent;
    expect(text).not.toMatch(/testimonial|customer stories|trusted by|what shop owners say|★/i);
    expect(text).not.toMatch(/calculator|profit boost|hours saved/i);
  });

  it('sends every call to action to sign in, with no sign up anywhere', () => {
    const { container } = renderPage();
    const signIn = screen.getAllByRole('link', { name: /^Sign in$/i });
    // header, hero, how it works, three plans, closing band and footer
    expect(signIn.length).toBeGreaterThanOrEqual(8);
    signIn.forEach((l) => expect(l).toHaveAttribute('href', '/login'));

    expect(screen.queryByRole('link', { name: /Start free|Sign up|Create an account/i })).toBeNull();
    expect(container.querySelector('a[href="/signup"]')).toBeNull();
    expect(container.textContent).not.toMatch(/sign up|free to start|start free/i);
    expect(screen.queryByRole('link', { name: /Go to dashboard/i })).toBeNull();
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

  it('shows plans with a "not final" note and a monthly / yearly switch', () => {
    renderPage();
    expect(screen.getByText(/Prices are not final/i)).toBeInTheDocument();
    expect(screen.getByText('$29')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yearly' }));
    expect(screen.getByRole('button', { name: 'Yearly' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('$24')).toBeInTheDocument();
    expect(screen.queryByText('$29')).toBeNull();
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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ہر برانچ ایک جگہ سے چلائیں');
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
