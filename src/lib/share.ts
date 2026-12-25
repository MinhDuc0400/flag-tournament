/** The phone's share sheet and clipboard. What goes in may be a scorer link: it is never logged. */

export interface ShareData {
  title: string;
  text: string;
  url: string;
}

export type ShareResult = 'shared' | 'cancelled' | 'failed';

/** An error's message could hold the link; its name cannot. */
const errorName = (err: unknown): string => (err as { name?: string } | null)?.name ?? 'unknown';

export const canShare = (): boolean => typeof navigator.share === 'function';

export async function shareLink(data: ShareData): Promise<ShareResult> {
  try {
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    // The sheet was closed without choosing anything.
    if (errorName(err) === 'AbortError') return 'cancelled';
    console.warn('could not share the link', errorName(err));
    return 'failed';
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    // Missing outside secure contexts and in some in-app browsers; that throws too.
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.warn('could not copy the link', errorName(err));
    return false;
  }
}
