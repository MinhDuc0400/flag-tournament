import { t } from '@/i18n/vi';
import type { OrganizerBundle } from '@/api/contract';
import { QrCard } from './QrCard';

/** The link for people who only watch. */
export function ShareView({ bundle }: { bundle: OrganizerBundle }) {
  return (
    <QrCard
      link={`${location.origin}/v/${bundle.viewSlug}`}
      title={t.day.viewLink}
      name={bundle.setup.name.trim() || t.home.unnamed}
      detail={t.day.viewHint}
    />
  );
}
