import { useTapGuard } from './useTapGuard';

export interface GridPlayer {
  id: string;
  name: string;
  jersey: string;
}

export interface PlayerGridProps {
  players: GridPlayer[];
  side: 'home' | 'away';
  /** The team's colour. */
  color: string;
  /** Changes when the question does; taps right after a change are ignored. */
  question: string;
  onPick: (playerId: string) => void;
  columns?: 2 | 3;
}

/** One big cell per player, filling the height it is given. */
export function PlayerGrid({ players, side, color, question, onPick, columns }: PlayerGridProps) {
  const guard = useTapGuard(`${side}:${question}`);
  const count = columns ?? (players.length > 8 ? 3 : 2);
  const sorted = [...players].sort((a, b) => Number(a.jersey) - Number(b.jersey));
  return (
    <div
      data-testid="players"
      data-side={side}
      className={`grid min-h-0 flex-1 auto-rows-[minmax(46px,1fr)] gap-1.5 overflow-y-auto ${
        count === 3 ? 'grid-cols-3' : 'grid-cols-2'
      }`}
    >
      {sorted.map((player) => (
        <button
          key={player.id}
          type="button"
          aria-label={`#${player.jersey} ${player.name}`}
          onClick={guard(() => onPick(player.id))}
          style={{ backgroundColor: color }}
          className="flex min-h-0 min-w-0 select-none flex-col items-center justify-center overflow-hidden rounded-[10px] px-1 text-white active:opacity-80"
        >
          <span className="font-display text-[30px] font-bold leading-none">{player.jersey}</span>
          <span className="w-full truncate text-center text-sm font-semibold leading-tight">
            {player.name}
          </span>
        </button>
      ))}
    </div>
  );
}
