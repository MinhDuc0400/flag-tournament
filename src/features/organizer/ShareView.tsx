import { t } from '@/i18n/vi';
import type { OrganizerBundle } from '@/api/contract';
import { QrCard } from './QrCard';
import { ScorerLinks } from './ScorerLinks';

/** The link for people who only watch, and while the tournament is on, the scorers' links. */
export function ShareView({ bundle }: { bundle: OrganizerBundle }) {
  if (bundle.state === 'deleted') return <p className="font-semibold">{t.state.linksOff}</p>;
  const name = bundle.setup.name.trim() || t.home.unnamed;
  return (
    <>
      <QrCard
        link={`${location.origin}/v/${bundle.viewSlug}`}
        title={t.day.viewLink}
        name={name}
        detail={t.day.viewHint}
        // The hint speaks to the organizer, not to whoever gets the message.
        shareText={name}
      />
      {bundle.state === 'active' && <ScorerLinks bundle={bundle} />}
    </>
  );
}
