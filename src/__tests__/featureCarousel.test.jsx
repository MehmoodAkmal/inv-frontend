import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import FeatureCarousel from '../pages/landing/FeatureCarousel';
import { SLIDES } from '../pages/landing/data/slides';
import { setLanguage } from '../i18n';

const status = () => screen.getByTestId('carousel-status');
const region = () => document.querySelector('[aria-roledescription="carousel"]');
const visibleSlides = () =>
  [...document.querySelectorAll('[aria-roledescription="slide"]')].filter((s) => !s.hidden);

function mockReducedMotion(reduce) {
  window.matchMedia = (query) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  });
}

describe('FeatureCarousel', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    mockReducedMotion(false);
  });

  afterEach(async () => {
    window.matchMedia = originalMatchMedia;
    vi.useRealTimers();
    await act(() => setLanguage('en'));
  });

  it('is labelled as a carousel with one visible slide', () => {
    render(<FeatureCarousel />);
    expect(region()).toHaveAttribute('aria-label', 'Smart Counter POS features');
    const slides = document.querySelectorAll('[aria-roledescription="slide"]');
    expect(SLIDES.map((s) => s.id)).toEqual(['counter', 'offline', 'stock', 'dues', 'dayClose']);
    expect(slides).toHaveLength(5);
    expect(slides[0]).toHaveAttribute('aria-label', `1 of ${SLIDES.length}`);
    expect(visibleSlides()).toHaveLength(1);
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(status()).toHaveTextContent('1 of 5: A quick counter for busy hours');
  });

  it('moves with next and previous and wraps around at both ends', () => {
    render(<FeatureCarousel />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous feature' }));
    expect(status()).toHaveTextContent('5 of 5: Count the cash at closing time');
    fireEvent.click(screen.getByRole('button', { name: 'Next feature' }));
    expect(status()).toHaveTextContent('1 of 5');
    fireEvent.click(screen.getByRole('button', { name: 'Next feature' }));
    expect(status()).toHaveTextContent('2 of 5: Keeps selling when the internet stops');
    expect(visibleSlides()[0]).toHaveAttribute('id', 'feature-slide-offline');
  });

  it('jumps to a slide from its dot', () => {
    render(<FeatureCarousel />);
    const dot = screen.getByRole('button', { name: 'Show Money to receive' });
    fireEvent.click(dot);
    expect(status()).toHaveTextContent('4 of 5: Keep track of udhaar');
    expect(dot).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Show Counter' })).not.toHaveAttribute('aria-current');
  });

  it('jumps to a slide from the feature tabs', () => {
    render(<FeatureCarousel />);
    const tab = screen.getByRole('button', { name: 'Stock levels', pressed: false });
    fireEvent.click(tab);
    expect(tab).toHaveAttribute('aria-pressed', 'true');
    expect(status()).toHaveTextContent("Every branch's stock in one table");
  });

  it('follows the arrow keys, Home and End', () => {
    render(<FeatureCarousel />);
    fireEvent.keyDown(region(), { key: 'ArrowRight' });
    expect(status()).toHaveTextContent('2 of 5');
    fireEvent.keyDown(region(), { key: 'ArrowLeft' });
    fireEvent.keyDown(region(), { key: 'ArrowLeft' });
    expect(status()).toHaveTextContent('5 of 5');
    fireEvent.keyDown(region(), { key: 'Home' });
    expect(status()).toHaveTextContent('1 of 5');
    fireEvent.keyDown(region(), { key: 'End' });
    expect(status()).toHaveTextContent('5 of 5');
  });

  it('reverses the arrow keys in Urdu (right to left)', async () => {
    render(<FeatureCarousel />);
    await act(() => setLanguage('ur'));
    fireEvent.keyDown(region(), { key: 'ArrowLeft' });
    expect(status()).toHaveTextContent('5 میں سے 2');
  });

  it('changes slide on a swipe, and ignores small movements', () => {
    render(<FeatureCarousel />);
    const area = document.getElementById('feature-slide-counter').parentElement;
    fireEvent.touchStart(area, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 290 }] });
    expect(status()).toHaveTextContent('1 of 5');
    fireEvent.touchStart(area, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 120 }] });
    expect(status()).toHaveTextContent('2 of 5');
    fireEvent.touchStart(area, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(area, { changedTouches: [{ clientX: 300 }] });
    expect(status()).toHaveTextContent('1 of 5');
  });

  it('does not play by itself', () => {
    vi.useFakeTimers();
    render(<FeatureCarousel />);
    act(() => vi.advanceTimersByTime(60000));
    expect(status()).toHaveTextContent('1 of 5');
  });

  it('never autoplays for people who prefer reduced motion', () => {
    mockReducedMotion(true);
    vi.useFakeTimers();
    render(<FeatureCarousel autoplayMs={1000} />);
    act(() => vi.advanceTimersByTime(5000));
    expect(status()).toHaveTextContent('1 of 5');
  });

  it('pauses optional autoplay while hovered', () => {
    vi.useFakeTimers();
    render(<FeatureCarousel autoplayMs={1000} />);
    expect(status()).toHaveAttribute('aria-live', 'off');
    act(() => vi.advanceTimersByTime(1000));
    expect(status()).toHaveTextContent('2 of 5');
    fireEvent.mouseEnter(region());
    act(() => vi.advanceTimersByTime(5000));
    expect(status()).toHaveTextContent('2 of 5');
    expect(status()).toHaveAttribute('aria-live', 'polite');
  });

  it('gives every slide image a description and a size', () => {
    render(<FeatureCarousel />);
    document.querySelectorAll('[aria-roledescription="slide"] img').forEach((img) => {
      expect(img.getAttribute('alt').length).toBeGreaterThan(20);
      expect(img).toHaveAttribute('loading', 'lazy');
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0);
    });
  });
});
