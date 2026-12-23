/** Keeps the screen on while a match is being scored, where the browser allows it. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let asking = false;
  let stopped = false;

  const release = (held: WakeLockSentinel): void => {
    held.release().catch((err: unknown) => console.warn('wake lock not released', err));
  };

  const request = async (): Promise<void> => {
    if (stopped || asking || (lock && !lock.released) || !('wakeLock' in navigator)) return;
    if (document.visibilityState !== 'visible') return;
    asking = true;
    try {
      const held = await navigator.wakeLock.request('screen');
      if (stopped) release(held);
      else lock = held;
    } catch (err) {
      // Low battery, for one. Scoring does not depend on it.
      console.warn('screen may turn off', err);
    } finally {
      asking = false;
    }
  };

  // The browser drops the lock whenever the page is hidden.
  const shown = (): void => void request();
  document.addEventListener('visibilitychange', shown);
  void request();

  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', shown);
    if (lock) release(lock);
  };
}
