/** Signing in and out: Google through Better Auth, or the test user where the server allows it. */
import { createAuthClient } from 'better-auth/client';
import { apiCall, ApiError } from '@/api/client';

export interface AuthActions {
  /** Whether this server has test sign-in turned on (never in production). */
  testAllowed(): Promise<boolean>;
  google(): Promise<void>;
  test(): Promise<void>;
  signOut(): Promise<void>;
}

const TEST_USER = { id: 'test-organizer', name: 'Tester', email: 'tester@example.test' };

let client: ReturnType<typeof createAuthClient> | null = null;
const authClient = () => (client ??= createAuthClient());

function check(result: { error: { status: number } | null }): void {
  if (result.error) throw new Error(`auth request failed: ${result.error.status}`);
}

export const authActions: AuthActions = {
  async testAllowed() {
    try {
      // With no body the route answers 400 when it is on and 404 when it is off; nothing is created.
      await apiCall('testSignIn');
    } catch (err) {
      if (err instanceof ApiError) return err.code === 'bad-request';
      console.warn('could not ask about test sign-in', err);
    }
    return false;
  },
  async google() {
    // Better Auth sends the browser to Google and back to this page.
    check(await authClient().signIn.social({ provider: 'google', callbackURL: window.location.href }));
  },
  async test() {
    await apiCall('testSignIn', { body: TEST_USER });
  },
  async signOut() {
    check(await authClient().signOut());
  },
};
