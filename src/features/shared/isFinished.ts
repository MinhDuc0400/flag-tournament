import { finalRanking } from '@/domain/bracket';
import { bracketOf, tableOf, type Bundle } from '@/domain/bundle';

/** There is a final ranking: the server's rule for what may be archived. */
export const isFinished = (bundle: Bundle): boolean =>
  finalRanking(
    bracketOf(bundle),
    tableOf(bundle),
    bundle.setup.teams.map((team) => team.id),
  ) !== null;
