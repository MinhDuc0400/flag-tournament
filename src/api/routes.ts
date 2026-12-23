/** One route table used by both server and client. Add a key only together with its handler. */
export const API = {
  me: 'GET /api/me',
  testSignIn: 'POST /api/test/sign-in',
} as const;
// Status codes: 200 ok, 201 created, 204 no body; errors use ApiError (server/http/respond.ts).
