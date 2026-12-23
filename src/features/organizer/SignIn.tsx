import { useEffect, useState } from 'react';
import { t } from '@/i18n/vi';
import { isInAppBrowser } from '@/lib/inAppBrowser';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { InAppNotice } from '@/ui/InAppNotice';
import type { AuthActions } from './auth';

export function SignIn({ auth, onSignedIn }: { auth: AuthActions; onSignedIn: () => void }) {
  const [testAllowed, setTestAllowed] = useState(false);
  const [failed, setFailed] = useState(false);
  const inApp = isInAppBrowser(navigator.userAgent);

  useEffect(() => {
    let live = true;
    void auth.testAllowed().then((allowed) => live && setTestAllowed(allowed));
    return () => {
      live = false;
    };
  }, [auth]);

  const attempt = async (run: () => Promise<void>) => {
    setFailed(false);
    try {
      await run();
    } catch (err) {
      console.warn('sign-in failed', err);
      setFailed(true);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p>{t.signIn.hint}</p>
      {failed && <ErrorBanner>{t.signIn.failed}</ErrorBanner>}
      {/* Google refuses to sign people in inside these browsers. */}
      {inApp ? (
        <InAppNotice />
      ) : (
        <Button size="lg" variant="primary" onClick={() => void attempt(auth.google)}>
          {t.signIn.google}
        </Button>
      )}
      {testAllowed && (
        <Button size="lg" onClick={() => void attempt(async () => auth.test().then(onSignedIn))}>
          {t.signIn.test}
        </Button>
      )}
    </div>
  );
}
