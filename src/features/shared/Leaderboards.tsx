import { useId, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { boardsOf, type Bundle } from '@/domain/bundle';
import type { Board, BoardKey, BoardRow } from '@/domain/stats';
import type { ID } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { matchName, playerLabel, teamColor, teamName } from './labels';

export const comma = (text: string): string => text.replace('.', ',');

type OnPlayer = ((playerId: ID) => void) | undefined;

function Row({
  bundle,
  board,
  row,
  onPlayer,
}: {
  bundle: Bundle;
  board: Board['key'];
  row: BoardRow;
  onPlayer: OnPlayer;
}) {
  const content = (
    <>
      <span className="w-7 shrink-0 font-display text-xl font-bold">{row.rank}</span>
      <span className="min-w-0 flex-1">
        <span className="block break-words font-semibold">{playerLabel(bundle, row.playerId)}</span>
        <span className="block break-words text-sm" style={{ color: teamColor(bundle, row.teamId) }}>
          {teamName(bundle, row.teamId)}
        </span>
        {board === 'td' && (
          <span className="block text-sm text-ink/70">
            {t.boards.tdKinds(row.line.catchTd, row.line.runTd, row.line.defTd)}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-display text-2xl font-bold leading-6">{comma(String(row.value))}</span>
        <span className="block text-sm text-ink/70">{t.boards.perMatch(comma(row.perMatch.toFixed(1)))}</span>
      </span>
    </>
  );
  const layout = 'flex w-full items-start gap-2 py-1.5';
  return (
    <li className="border-t border-ink/15">
      {onPlayer ? (
        <button type="button" onClick={() => onPlayer(row.playerId)} className={`${layout} text-left`}>
          {content}
        </button>
      ) : (
        <div className={layout}>{content}</div>
      )}
    </li>
  );
}

/** The boards asked about most come first. */
const ORDER: BoardKey[] = ['catch', 'pull', 'td', 'passTd', 'points', 'int', 'sack', 'mvp'];

/** A short board: everyone ranked third or better, but no more rows than this. */
const SHORT_RANK = 3;
const SHORT_ROWS = 5;

const matchList = (bundle: Bundle, ids: ID[]): string =>
  ids
    .flatMap((id) => {
      const match = bundle.matches.find((m) => m.id === id);
      return match ? [matchName(match)] : [];
    })
    .join(', ');

function BoardSection({
  bundle,
  board,
  missing,
  expanded,
  onToggle,
  onPlayer,
}: {
  bundle: Bundle;
  board: Board;
  /** Matches this board lacks and not every board does. */
  missing: ID[];
  expanded: boolean;
  onToggle: () => void;
  onPlayer: OnPlayer;
}) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const short = board.rows.filter((row) => row.rank <= SHORT_RANK).slice(0, SHORT_ROWS);
  const rows = expanded ? board.rows : short;
  const rank = rows[rows.length - 1]?.rank;
  // So that nobody left out takes their rank for a lower one.
  const tied = board.rows.slice(rows.length).filter((row) => row.rank === rank).length;
  const lacks = matchList(bundle, missing);

  const toggle = () => {
    // The rows below go away: stay at this board.
    if (expanded) title.current?.scrollIntoView?.({ block: 'nearest' });
    onToggle();
  };

  return (
    <section aria-labelledby={titleId}>
      <h2 ref={title} id={titleId} className="font-display text-2xl font-bold">
        {t.boards.names[board.key]}
      </h2>
      {lacks && <p className="text-sm font-semibold text-[#8a5a00]">{t.boards.missing(lacks)}</p>}
      {board.rows.length === 0 ? (
        <p className="text-sm">{t.boards.empty}</p>
      ) : (
        <ol>
          {rows.map((row) => (
            <Row key={row.playerId} bundle={bundle} board={board.key} row={row} onPlayer={onPlayer} />
          ))}
        </ol>
      )}
      {tied > 0 && rank !== undefined && <p className="text-sm">{t.boards.moreTied(tied, rank)}</p>}
      {board.rows.length > short.length && (
        <Button className="mt-1 w-full" aria-expanded={expanded} onClick={toggle}>
          {expanded ? t.boards.showLess : t.boards.showAll(board.rows.length)}
          {/* Tells the buttons of the boards apart when read out. */}
          <span className="sr-only">{t.boards.names[board.key]}</span>
        </Button>
      )}
    </section>
  );
}

/** The expanded boards are in the URL (`full=catch,td`), so they survive a visit to a player's page. */
export function Leaderboards({ bundle, onPlayer }: { bundle: Bundle; onPlayer?: (playerId: ID) => void }) {
  const [search, setSearch] = useSearchParams();
  const full = new Set(search.get('full')?.split(','));
  const boards = boardsOf(bundle).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const everywhere = (boards[0]?.missing ?? []).filter((id) => boards.every((b) => b.missing.includes(id)));
  const lacks = matchList(bundle, everywhere);

  const toggle = (key: BoardKey) =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        const keys = new Set(next.get('full')?.split(','));
        if (!keys.delete(key)) keys.add(key);
        if (keys.size > 0) next.set('full', [...keys].join(','));
        else next.delete('full');
        return next;
      },
      // Otherwise the viewer's scroll restoration jumps to the top.
      { replace: true, preventScrollReset: true },
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm">
        <p className="text-ink/70">{t.boards.averageNote}</p>
        {lacks && <p className="font-semibold text-[#8a5a00]">{t.boards.missingAll(lacks)}</p>}
      </div>
      {boards.map((board) => (
        <BoardSection
          key={board.key}
          bundle={bundle}
          board={board}
          missing={board.missing.filter((id) => !everywhere.includes(id))}
          expanded={full.has(board.key)}
          onToggle={() => toggle(board.key)}
          onPlayer={onPlayer}
        />
      ))}
    </div>
  );
}
