/** One change to the server at a time, with what went wrong in words. */
import { useState } from 'react';
import { ApiError, NetworkError } from '@/api/client';
import { t } from '@/i18n/vi';

function messageOf(err: unknown): string {
  if (err instanceof NetworkError) return t.day.offline;
  if (err instanceof ApiError && err.code === 'tie') return t.manual.tie;
  if (err instanceof ApiError && err.code === 'read-only') return t.state.readOnly;
  if (err instanceof ApiError && err.status === 401) return t.day.signedOut;
  return t.day.failed;
}

/** `onReadOnly`: the tournament was put away elsewhere, so what is on screen is out of date. */
export function useAction(onReadOnly?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** True when the server took the change. */
  const run = async (change: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await change();
      return true;
    } catch (err) {
      console.warn('the change was not made', err);
      setError(messageOf(err));
      if (err instanceof ApiError && err.code === 'read-only') onReadOnly?.();
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}
