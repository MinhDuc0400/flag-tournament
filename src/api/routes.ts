/** One route table used by both server and client. Add a key only together with its handler. */
export const API = {
  me: 'GET /api/me',
  testSignIn: 'POST /api/test/sign-in',
  listTournaments: 'GET /api/tournaments',
  createTournament: 'POST /api/tournaments',
  getTournament: 'GET /api/tournaments/:id',
  saveSetup: 'PUT /api/tournaments/:id/setup',
  makeSchedule: 'POST /api/tournaments/:id/schedule',
  patchMatch: 'PATCH /api/matches/:id',
  newToken: 'POST /api/matches/:id/token',
  listPeople: 'GET /api/people',
} as const;
// Status codes: 200 ok, 201 created, 204 no body; errors use ApiError (server/http/respond.ts).
