import { useCallback, useLayoutEffect, useRef } from 'react';

export const TAP_GUARD_MS = 300;

/**
 * Drops taps made just after `screen` changed: the second tap of a double tap would otherwise press
 * whatever has appeared under the finger.
 */
export function useTapGuard(screen: string): (run: () => void) => () => void {
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [screen]);
  return useCallback(
    (run) => () => {
      if (performance.now() - since.current >= TAP_GUARD_MS) run();
    },
    [],
  );
}
