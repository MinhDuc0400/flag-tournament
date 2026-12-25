/** Paste a whole list, one "jersey name" per line (or either alone); lines not understood stay in the box. */
import { useId, useState } from 'react';
import { parseRoster } from '@/domain/setup';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';

export function PasteRoster({
  room,
  onAdd,
}: {
  /** How many more players can be stored. */
  room: number;
  onAdd: (players: { jersey: string; name: string }[]) => void;
}) {
  const [text, setText] = useState('');
  const [left, setLeft] = useState<{ bad: number; over: number }>({ bad: 0, over: 0 });
  const id = useId();

  const add = () => {
    const { players, bad } = parseRoster(text);
    const fit = players.slice(0, Math.max(room, 0));
    const over = players.slice(fit.length);
    if (fit.length > 0) onAdd(fit);
    setText([...over.map((p) => `${p.jersey} ${p.name}`.trim()), ...bad.map((line) => line.text)].join('\n'));
    setLeft({ bad: bad.length, over: over.length });
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {t.setup.paste.label}
      </label>
      <textarea
        id={id}
        rows={5}
        value={text}
        placeholder={t.setup.paste.placeholder}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-[10px] border border-ink/30 bg-white p-2 text-base"
      />
      {left.bad > 0 && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t.setup.paste.bad(left.bad)}
        </p>
      )}
      {left.over > 0 && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t.setup.paste.full(left.over)}
        </p>
      )}
      <Button variant="dark" disabled={!text.trim()} onClick={add}>
        {t.setup.paste.add}
      </Button>
    </div>
  );
}
