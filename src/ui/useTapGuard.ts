import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';

export const TAP_GUARD_MS = 300;

/**
 * Drops taps made just after `screen` changed: the second tap of a double tap would otherwise press
 * whatever has appeared under the finger. Meanwhile `area` has `data-settling`, which dims its buttons.
 */
export function useTapGuard(screen: string, area?: RefObject<HTMLElement>): (run: () => void) => () => void {
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = performance.now();
    const element = area?.current;
    if (!element) return undefined;
    // An attribute, not state: the styling is all that changes.
    element.setAttribute('data-settling', '');
    const settle = () => element.removeAttribute('data-settling');
    const timer = setTimeout(settle, TAP_GUARD_MS);
    return () => {
      clearTimeout(timer);
      settle();
    };
  }, [screen, area]);
  return useCallback(
    (run) => () => {
      if (performance.now() - since.current >= TAP_GUARD_MS) run();
    },
    [],
  );
}
