import type { Bundle } from '@/domain/bundle';
import type { ID } from '@/domain/types';
import { t } from '@/i18n/vi';
import { matchName } from '@/features/shared/labels';

export function refConflictText(bundle: Bundle, conflict: { refId: ID; matchIds: ID[] }): string {
  const name = bundle.setup.referees.find((r) => r.id === conflict.refId)?.name ?? '';
  const matches = bundle.matches.filter((m) => conflict.matchIds.includes(m.id)).map(matchName);
  return t.day.refConflict(name, matches.join(', '));
}
