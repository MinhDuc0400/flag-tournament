/** Choose someone who has played before; the jersey number is asked right away. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { PeopleList } from '@/api/contract';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { digits } from './inputs';

type Person = PeopleList['items'][number];

export function PickPeople({
  people,
  taken,
  jerseys,
  onPick,
  onClose,
}: {
  people: () => Promise<PeopleList>;
  /** Person ids already in this tournament. */
  taken: string[];
  jerseys: string[];
  onPick: (player: { personId: string; name: string; jersey: string }) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Person[] | 'failed' | null>(null);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Person | null>(null);
  const [jersey, setJersey] = useState('');

  const load = useCallback(async () => {
    setItems(null);
    try {
      setItems((await people()).items);
    } catch (err) {
      console.warn('could not list people', err);
      setItems('failed');
    }
  }, [people]);
  useEffect(() => {
    void load();
  }, [load]);

  const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase('vi');
  const free = Array.isArray(items) ? items.filter((p) => !taken.includes(p.id)) : [];
  const found = free.filter((p) => fold(p.name).includes(fold(search.trim())));
  const repeated = jerseys.includes(jersey);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (chosen && jersey) onPick({ personId: chosen.id, name: chosen.name, jersey });
  };

  return (
    <Sheet open title={t.setup.team.pickTitle} onClose={onClose}>
      {chosen ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Field
            label={t.setup.team.jerseyFor(chosen.name)}
            inputMode="numeric"
            autoFocus
            value={jersey}
            onChange={(e) => setJersey(digits(e.target.value))}
          />
          {repeated && (
            <p role="alert" className="text-sm font-semibold text-[#b22a12]">
              {t.setup.issues.jerseyDuplicate}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" onClick={() => setChosen(null)}>
              {t.setup.back}
            </Button>
            <Button size="lg" type="submit" variant="primary" disabled={!jersey || repeated}>
              {t.setup.team.addPicked}
            </Button>
          </div>
        </form>
      ) : items === null ? (
        <p>{t.setup.team.pickLoading}</p>
      ) : items === 'failed' ? (
        <div className="flex flex-col gap-2">
          <p>{t.setup.team.pickFailed}</p>
          <Button size="lg" variant="primary" onClick={() => void load()}>
            {t.score.retry}
          </Button>
        </div>
      ) : free.length === 0 ? (
        <p>{t.setup.team.pickEmpty}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <Field label={t.setup.team.search} value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="flex max-h-[45dvh] flex-col gap-1.5 overflow-y-auto">
            {found.map((person) => (
              <li key={person.id}>
                <Button
                  className="w-full break-words"
                  onClick={() => {
                    setChosen(person);
                    setJersey('');
                  }}
                >
                  {person.name}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
