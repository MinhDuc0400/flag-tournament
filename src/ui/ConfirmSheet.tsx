import { useRef } from 'react';
import { t } from '@/i18n/vi';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { useTapGuard } from './useTapGuard';

export interface ConfirmSheetProps {
  title: string;
  question: string;
  onConfirm: () => void;
  onClose: () => void;
}

function Buttons({ question, onConfirm, onClose }: Omit<ConfirmSheetProps, 'title'>) {
  const confirm = useRef<HTMLButtonElement>(null);
  const guard = useTapGuard(question, confirm);
  return (
    <>
      <p className="mb-3 text-lg">{question}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" onClick={onClose}>
          {t.score.cancel}
        </Button>
        <Button ref={confirm} size="lg" variant="dark" onClick={guard(onConfirm)}>
          {t.score.confirm}
        </Button>
      </div>
    </>
  );
}

export function ConfirmSheet({ title, ...rest }: ConfirmSheetProps) {
  return (
    <Sheet open title={title} onClose={rest.onClose}>
      <Buttons {...rest} />
    </Sheet>
  );
}
