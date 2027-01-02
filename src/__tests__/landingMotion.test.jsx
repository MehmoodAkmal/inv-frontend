import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import CounterDemo, { FINAL_STAGE } from '../pages/landing/CounterDemo';
import StatsStrip from '../pages/landing/StatsStrip';
import Reveal from '../pages/landing/Reveal';

let observers = [];
class FakeIO {
  constructor(cb) {
    this.cb = cb;
    this.targets = new Set();
    observers.push(this);
  }
  observe(el) {
    this.targets.add(el);
  }
  unobserve(el) {
    this.targets.delete(el);
  }
  disconnect() {
    this.targets.clear();
  }
  show(el) {
    this.cb([{ target: el, isIntersecting: true }]);
  }
}
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const showAll = () =>
  act(() => {
    observers.forEach((o) => [...o.targets].forEach((el) => o.show(el)));
  });

const setReducedMotion = (reduce) => {
  window.matchMedia = (q) => ({
    matches: reduce && q.includes('reduce'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
};

const wrap = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('landing motion', () => {
  beforeEach(() => {
    observers = [];
    vi.stubGlobal('IntersectionObserver', FakeIO);
    setReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.matchMedia;
  });

  it('reveals content when it comes into view, once', () => {
    render(<Reveal data-testid="r">Hello</Reveal>);
    const el = screen.getByTestId('r');
    expect(el).toHaveClass('reveal');
    expect(el).not.toHaveClass('is-in');
    showAll();
    expect(el).toHaveClass('is-in');
    // no longer watched after the first time
    expect(observers.every((o) => o.targets.size === 0)).toBe(true);
  });

  it('staggers neighbours by 60 ms steps, capped at six', () => {
    render(
      <>
        <Reveal data-testid="a" index={2} />
        <Reveal data-testid="b" index={9} />
      </>
    );
    expect(screen.getByTestId('a').style.getPropertyValue('--reveal-i')).toBe('2');
    expect(screen.getByTestId('b').style.getPropertyValue('--reveal-i')).toBe('5');
  });

  it('shows content at once when there is no IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<Reveal data-testid="r" />);
    expect(screen.getByTestId('r')).toHaveClass('is-in');
  });

  it('only hides content under the js-reveal guard, added after the page mounts', () => {
    const { container } = wrap(<LandingPage />);
    expect(container.querySelector('.ds-site')).toHaveClass('js-reveal');
    // content is in the page whatever the class says
    expect(container.querySelector('#features h3')).toHaveTextContent('Sell');
  });

  it('keeps the guard with reduced motion: the CSS then only fades, it does not move', () => {
    setReducedMotion(true);
    const { container } = wrap(<LandingPage />);
    expect(container.querySelector('.ds-site')).toHaveClass('js-reveal');
  });

  it('reveals each section heading, the feature columns, the shop types, the plans and the questions', () => {
    const { container } = wrap(<LandingPage />);
    expect(container.querySelectorAll('.reveal').length).toBeGreaterThan(30);
    expect(container.querySelector('#features .reveal-start')).not.toBeNull();
    expect(container.querySelector('#features .reveal-end')).not.toBeNull();
    expect(container.querySelector('#features .reveal-zoom')).not.toBeNull();
    expect(container.querySelector('#faq .reveal')).not.toBeNull();
    expect(container.querySelector('#pricing li.reveal')).not.toBeNull();
    expect(container.querySelector('#for-whom li.reveal')).not.toBeNull();
  });

  it('has the final stat numbers in the page from the start', () => {
    wrap(<StatsStrip />);
    for (const n of ['2', '3', '6']) {
      expect(screen.getByText(n, { selector: '.sr-only' })).toBeInTheDocument();
    }
    expect(screen.getByText('58 / 80 mm')).toBeInTheDocument();
  });

  it('counts up the plain numbers and ends on the real value', () => {
    vi.useFakeTimers();
    const rafs = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => rafs.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    wrap(<StatsStrip />);
    const visual = () => [...document.querySelectorAll('[aria-hidden="true"]')].map((e) => e.textContent).filter((x) => /^\d$/.test(x));
    showAll();
    expect(visual()).toEqual(['0', '0', '0']);
    // run the animation to its end (more than 900 ms)
    act(() => {
      rafs.splice(0).forEach((cb) => cb(0));
    });
    act(() => {
      rafs.splice(0).forEach((cb) => cb(1000));
    });
    expect(visual()).toEqual(['2', '3', '6']);
  });

  it('with reduced motion shows the final numbers at once and no count up', () => {
    setReducedMotion(true);
    const raf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    wrap(<StatsStrip />);
    showAll();
    const visual = [...document.querySelectorAll('[aria-hidden="true"]')].map((e) => e.textContent);
    expect(visual).toEqual(['2', '3', '6']);
    expect(raf).not.toHaveBeenCalled();
  });

  it('plays the counter demo once and stops on the last picture', () => {
    vi.useFakeTimers();
    wrap(<CounterDemo />);
    const demo = screen.getByTestId('counter-demo');
    expect(demo).toHaveAttribute('aria-hidden', 'true');
    expect(demo).toHaveAttribute('data-stage', '0');
    expect(screen.getByTestId('demo-pill')).toHaveTextContent('Online');
    // not started until it is in view
    act(() => vi.advanceTimersByTime(10000));
    expect(demo).toHaveAttribute('data-stage', '0');
    showAll();
    act(() => vi.advanceTimersByTime(1100));
    expect(demo).toHaveAttribute('data-stage', '3');
    expect(screen.getByTestId('demo-total')).toHaveTextContent('Rs1,200');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByTestId('demo-pill')).toHaveTextContent('Offline, saved on this device');
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByTestId('demo-pill')).toHaveTextContent('1 waiting to send');
    act(() => vi.advanceTimersByTime(1400));
    expect(demo).toHaveAttribute('data-stage', String(FINAL_STAGE));
    expect(screen.getByTestId('demo-pill')).toHaveTextContent('Sent');
    // it stays there
    act(() => vi.advanceTimersByTime(20000));
    expect(demo).toHaveAttribute('data-stage', String(FINAL_STAGE));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows the last picture at once with reduced motion', () => {
    setReducedMotion(true);
    wrap(<CounterDemo />);
    expect(screen.getByTestId('counter-demo')).toHaveAttribute('data-stage', String(FINAL_STAGE));
    expect(screen.getByTestId('demo-pill')).toHaveTextContent('Sent');
    expect(screen.getByTestId('demo-total')).toHaveTextContent('Rs1,200');
  });

  it('gives screen readers one sentence instead of the demo', () => {
    wrap(<CounterDemo />);
    expect(screen.getByText(/Demo: with no internet/)).toHaveClass('sr-only');
    expect(screen.getByTestId('counter-demo').closest('[aria-live]')).toBeNull();
  });
});
