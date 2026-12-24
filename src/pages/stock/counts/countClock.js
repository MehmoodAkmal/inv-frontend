import { useEffect, useState } from 'react';

/** A smaller difference between the two clocks is not a sleeping device. */
const SLEEP_MIN_MS = 1000;

/**
 * A stopwatch for "how long ago was this counted", in milliseconds.
 *
 * It runs on performance.now(), so correcting the device's date or time while
 * the sheet is on screen changes nothing. On many phones that clock stops while
 * the device sleeps, and a phone often sleeps in the middle of a count. So the
 * time slept is added back: how much further the wall clock went than
 * performance.now() while the page was hidden (the screen was off, or another
 * app was open). It never goes backwards.
 */
export function createCountClock() {
  const gap = () => Date.now() - performance.now();
  let slept = 0;
  let hiddenGap = document.visibilityState === 'hidden' ? gap() : null;

  const addSleep = () => {
    if (hiddenGap === null) return;
    const extra = gap() - hiddenGap;
    if (extra >= SLEEP_MIN_MS) {
      slept += extra;
      hiddenGap += extra;
    }
  };
  const onVisibility = () => {
    addSleep();
    hiddenGap = document.visibilityState === 'hidden' ? gap() : null;
  };

  return {
    now() {
      addSleep();
      return performance.now() + slept;
    },
    attach() {
      document.addEventListener('visibilitychange', onVisibility);
      return () => document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

/** One stopwatch for as long as the sheet is open. */
export function useCountClock() {
  const [clock] = useState(createCountClock);
  useEffect(() => clock.attach(), [clock]);
  return clock;
}
