import { t } from '@/i18n/vi';
import { isInAppBrowser } from '@/lib/inAppBrowser';

/** Shown on the scorer and sign-in pages. */
export function InAppNotice(): JSX.Element | null {
  if (!isInAppBrowser(navigator.userAgent)) return null;
  return (
    <p role="note" className="rounded-[10px] bg-pick p-3 text-sm font-semibold text-ink">
      {t.score.inApp}
    </p>
  );
}
