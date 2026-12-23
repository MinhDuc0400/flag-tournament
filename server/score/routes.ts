/** Scorer API. No session: knowing the match's link is what allows these. */
import { ClaimBodySchema } from '@/api/contract';
import { registerRoutes } from '../http/app';
import { errorResponse } from '../http/respond';
import { claim, peek } from './claim';
import { push } from './push';

registerRoutes({
  scorePeek: ({ req, params, deps }) =>
    peek(deps.db, params.token ?? '', new URL(req.url).searchParams.get('w')),

  scoreClaim: async ({ req, params, deps }) => {
    const parsed = ClaimBodySchema.safeParse(await req.json().catch(() => undefined));
    if (!parsed.success) return errorResponse('bad-request');
    return claim(deps.db, params.token ?? '', parsed.data.writerId, parsed.data.force);
  },

  scorePush: async ({ req, params, deps }) =>
    push(deps.db, params.token ?? '', await req.json().catch(() => undefined), deps.now()),
});
