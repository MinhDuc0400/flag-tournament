/** Everything that is not an ordinary play, and the small forms behind it. */
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { isOvertime } from '@/domain/clock';
import { currentPeriod, timeoutsLeft } from '@/domain/play';
import { playerTag } from '@/domain/player';
import type { ClockConfig, Play, Side, Who } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { useTapGuard } from '@/ui/useTapGuard';
import { SIDES, type Teams } from './labels';

export type MoreChoice =
  | { kind: 'safety' | 'dtd'; scoring: Side }
  | { kind: 'qb' | 'timeout'; side: Side }
  | { kind: 'adjust' | 'time' | 'log' | 'half' | 'end' };

export interface MoreSheetProps {
  teams: Teams;
  plays: Play[];
  clock: ClockConfig;
  qb: Record<Side, Who>;
  onChoose: (choice: MoreChoice) => void;
  onClose: () => void;
}

function Item({
  team,
  label,
  note,
  disabled,
  onClick,
}: {
  team?: { color: string };
  label: string;
  note?: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      disabled={disabled}
      onClick={onClick}
      style={team && { boxShadow: `inset 6px 0 0 ${team.color}` }}
      className="min-w-0 flex-col !gap-0 py-1 leading-tight"
    >
      <span className="line-clamp-2">{label}</span>
      {note !== undefined && <span className="text-sm font-medium">{note}</span>}
    </Button>
  );
}

function Items({ teams, plays, clock, qb, onChoose }: Omit<MoreSheetProps, 'onClose'>) {
  const grid = useRef<HTMLDivElement>(null);
  const guard = useTapGuard('more', grid);
  const period = currentPeriod(plays);
  const choose = (choice: MoreChoice) => guard(() => onChoose(choice));
  const qbTag = (side: Side) => {
    const player = teams[side].players.find((p) => p.id === qb[side]);
    return player ? playerTag(player) : t.score.unknownPlayer;
  };
  return (
    <div ref={grid} className="grid grid-cols-2 gap-1.5">
      {SIDES.map((side) => (
        <Item
          key={`safety-${side}`}
          team={teams[side]}
          label={t.score.safetyFor(teams[side].name)}
          onClick={choose({ kind: 'safety', scoring: side })}
        />
      ))}
      {SIDES.map((side) => (
        <Item
          key={`dtd-${side}`}
          team={teams[side]}
          label={t.score.dtdFor(teams[side].name)}
          onClick={choose({ kind: 'dtd', scoring: side })}
        />
      ))}
      {SIDES.map((side) => (
        <Item
          key={`qb-${side}`}
          team={teams[side]}
          label={`${t.score.changeQb} ${teams[side].name}`}
          note={qbTag(side)}
          onClick={choose({ kind: 'qb', side })}
        />
      ))}
      {SIDES.map((side) => {
        const left = timeoutsLeft(plays, clock, side);
        return (
          <Item
            key={`timeout-${side}`}
            team={teams[side]}
            label={t.score.timeoutFor(teams[side].name)}
            note={t.score.left(left)}
            disabled={left === 0}
            onClick={choose({ kind: 'timeout', side })}
          />
        );
      })}
      <Item label={t.score.adjust} onClick={choose({ kind: 'adjust' })} />
      {!isOvertime(clock, period) && <Item label={t.score.setTime} onClick={choose({ kind: 'time' })} />}
      <Item label={t.score.playList} onClick={choose({ kind: 'log' })} />
      {period < clock.periods && <Item label={t.score.nextPeriod} onClick={choose({ kind: 'half' })} />}
      <Button variant="dark" className="col-span-2" onClick={choose({ kind: 'end' })}>
        {t.score.endMatch}
      </Button>
    </div>
  );
}

export function MoreSheet({ onClose, ...rest }: MoreSheetProps) {
  return (
    <Sheet open title={t.score.more} onClose={onClose}>
      <Items {...rest} />
    </Sheet>
  );
}

export function AdjustSheet({
  teams,
  onSave,
  onClose,
}: {
  teams: Teams;
  onSave: (side: Side, delta: number, reason: string) => void;
  onClose: () => void;
}) {
  const [side, setSide] = useState<Side>('home');
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState('');
  const valid = delta !== 0 && reason.trim() !== '';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) onSave(side, delta, reason.trim());
  };
  const step = (by: number) => setDelta((d) => Math.min(50, Math.max(-50, d + by)));
  return (
    <Sheet open title={t.score.adjust} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Segmented
          label={t.score.adjustTeam}
          value={side}
          options={SIDES.map((s) => ({ value: s, label: teams[s].name }))}
          onChange={setSide}
        />
        <div role="group" aria-label={t.score.delta} className="flex items-center gap-2">
          <Button size="lg" aria-label={t.score.minusOne} className="flex-1" onClick={() => step(-1)}>
            {'\u2212'}1
          </Button>
          <output className="w-20 text-center font-display text-4xl font-bold">
            {delta > 0 ? `+${delta}` : delta}
          </output>
          <Button size="lg" aria-label={t.score.plusOne} className="flex-1" onClick={() => step(1)}>
            +1
          </Button>
        </div>
        <Field
          label={t.score.reason}
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
        />
        <Button type="submit" size="lg" variant="primary" disabled={!valid}>
          {t.score.save}
        </Button>
      </form>
    </Sheet>
  );
}

export function TimeSheet({
  ms,
  onSave,
  onClose,
}: {
  ms: number;
  onSave: (ms: number) => void;
  onClose: () => void;
}) {
  // Filled in once: the clock may still be running while this is open.
  const [start] = useState(() => Math.ceil(ms / 1000));
  const [minutes, setMinutes] = useState(String(Math.floor(start / 60)));
  const [seconds, setSeconds] = useState(String(start % 60));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave((Number(minutes) * 60 + Number(seconds)) * 1000);
  };
  return (
    <Sheet open title={t.score.setTime} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <Field
            label={t.score.minutes}
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))}
          />
          <Field
            label={t.score.seconds}
            inputMode="numeric"
            value={seconds}
            onChange={(e) => setSeconds(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        <Button type="submit" size="lg" variant="primary">
          {t.score.save}
        </Button>
      </form>
    </Sheet>
  );
}
