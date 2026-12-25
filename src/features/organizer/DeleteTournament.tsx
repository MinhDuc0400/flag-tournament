/** Deleting can be undone, but it turns the links off: the confirmation says how much that interrupts. */
import { useState } from 'react';
import type { OrganizerBundle } from '@/api/contract';
import { t } from '@/i18n/vi';
import { isFinished } from '@/domain/bundle';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';

function question(bundle: OrganizerBundle): string {
  if (isFinished(bundle)) return t.state.deleteAsk;
  const scoring = bundle.matches.some((m) => m.status === 'live' || m.status === 'review');
  return scoring ? `${t.state.deleteUnfinishedAsk} ${t.state.deleteScoring}` : t.state.deleteUnfinishedAsk;
}

export function DeleteTournament({
  bundle,
  busy,
  onDelete,
}: {
  bundle: OrganizerBundle;
  busy: boolean;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button className="border-2 border-danger" disabled={busy} onClick={() => setAsking(true)}>
        {t.state.delete}
      </Button>
      {asking && (
        <ConfirmSheet
          title={t.state.delete}
          question={question(bundle)}
          danger={t.state.delete}
          onConfirm={() => {
            setAsking(false);
            onDelete();
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
