import { useEffect, useState } from 'react';

/** The current time, updated every `everyMs` (for "updated 3 min ago"). */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Whole minutes between two times (never negative). */
export const minutesBetween = (from, to) => Math.max(0, Math.floor((to - from) / 60_000));
