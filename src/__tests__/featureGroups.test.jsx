import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import { GROUPS } from '../pages/landing/data/groups';
import { setLanguage } from '../i18n';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>
  );

const ORDER = ['Sell', 'Stock', 'Money and udhaar', 'Reports', 'Many branches', 'Safety'];

describe('FeatureGroups', () => {
  afterEach(async () => {
    await act(() => setLanguage('en'));
  });

  it('shows six groups in order, each with an h3 name', () => {
    renderPage();
    const features = document.getElementById('features');
    const names = [...features.querySelectorAll('section h3')].map((h) => h.textContent);
    expect(names).toEqual(ORDER);
    expect(GROUPS.map((g) => g.id)).toEqual(['sell', 'stock', 'money', 'reports', 'branches', 'safety']);
  });

  it('gives each group 3 to 5 points and a promise line', () => {
    renderPage();
    for (const g of GROUPS) {
      const section = document.getElementById(`feat-${g.id}`);
      expect(section).toHaveAttribute('aria-labelledby', `feat-${g.id}-title`);
      const items = section.querySelectorAll('ul > li');
      expect(items.length).toBeGreaterThanOrEqual(3);
      expect(items.length).toBeLessThanOrEqual(5);
      items.forEach((li) => expect(li.textContent.trim()).not.toBe(''));
    }
  });

  it('puts the offline point first in Sell, with its badge', () => {
    renderPage();
    const sell = document.getElementById('feat-sell');
    expect(within(sell).getByText('Works without internet')).toBeInTheDocument();
    expect(sell.querySelector('ul > li')).toHaveTextContent('Keeps selling without internet and sends the sales later');
  });

  it('has jump links that point to real groups', () => {
    renderPage();
    const nav = screen.getByRole('navigation', { name: 'Jump to a job' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(ORDER);
    links.forEach((a) => {
      const target = document.getElementById(a.getAttribute('href').slice(1));
      expect(target).not.toBeNull();
      expect(target.tagName).toBe('SECTION');
    });
  });

  it('keeps every screenshot sized, with alt text', () => {
    renderPage();
    const imgs = document.getElementById('features').querySelectorAll('img');
    expect(imgs.length).toBe(GROUPS.reduce((n, g) => n + (g.shots?.length ?? 0), 0));
    imgs.forEach((img) => {
      expect(img.getAttribute('alt')).toBeTruthy();
      expect(img).toHaveAttribute('width');
      expect(img).toHaveAttribute('height');
      expect(img).toHaveAttribute('loading', 'lazy');
    });
  });

  it('renders in Urdu, right to left, with no missing text', async () => {
    renderPage();
    await act(() => setLanguage('ur'));
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    const features = document.getElementById('features');
    expect(features.querySelector('#feat-sell h3')).toHaveTextContent('بکری');
    expect(features.textContent).not.toMatch(/landing\./);
    for (const g of GROUPS) {
      expect(document.getElementById(`feat-${g.id}`).querySelectorAll('ul > li').length).toBeGreaterThanOrEqual(3);
    }
    expect(features.querySelectorAll('section h3')).toHaveLength(6);
  });

  it('uses no camera scanning wording', () => {
    renderPage();
    expect(document.getElementById('features').textContent).not.toMatch(/camera/i);
  });
});

describe('ModulesIndex', () => {
  it('lists every part of the shop in English and Urdu, with no hyphens in English', async () => {
    const { MODULES } = await import('../pages/landing/data/modules');
    const en = (await import('../i18n/en.json')).default.landing.modules;
    const ur = (await import('../i18n/ur.json')).default.landing.modules;
    expect(MODULES).toHaveLength(15);
    for (const id of MODULES) {
      expect(en.items[id].name).toBeTruthy();
      expect(ur.items[id].text).toBeTruthy();
      expect(`${en.items[id].name} ${en.items[id].text}`).not.toMatch(/[-_]/);
    }
  });
});
