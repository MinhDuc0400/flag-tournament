/** One route table used by both server and client. Add a key only together with its handler. */
export const API = {
  me: 'GET /api/me',
  testSignIn: 'POST /api/test/sign-in',
  listTournaments: 'GET /api/tournaments',
  createTournament: 'POST /api/tournaments',
  getTournament: 'GET /api/tournaments/:id',
  saveSetup: 'PUT /api/tournaments/:id/setup',
  makeSchedule: 'POST /api/tournaments/:id/schedule',
  setTournamentState: 'POST /api/tournaments/:id/state',
  getMatch: 'GET /api/matches/:id',
  patchMatch: 'PATCH /api/matches/:id',
  newToken: 'POST /api/matches/:id/token',
  listPeople: 'GET /api/people',
  scorePeek: 'GET /api/score/:token',
  scoreClaim: 'POST /api/score/:token/claim',
  scorePush: 'POST /api/score/:token/push',
  setManual: 'POST /api/matches/:id/manual',
  clearManual: 'DELETE /api/matches/:id/manual',
  editPlays: 'PUT /api/matches/:id/plays',
  setPicks: 'POST /api/tournaments/:id/picks',
  publicBundle: 'GET /api/public/:slug',
} as const;
// Status codes: 200 ok, 201 created, 204 no body; errors use ApiError (server/http/respond.ts).
