import { useId } from 'react';
import { boardsOf, type Bundle } from '@/domain/bundle';
import type { Board, BoardRow } from '@/domain/stats';
import { t } from '@/i18n/vi';
import { matchName, playerLabel, teamColor, teamName } from './labels';

const comma = (text: string): string => text.replace('.', ',');

function Row({ bundle, board, row }: { bundle: Bundle; board: Board['key']; row: BoardRow }) {
  return (
    <li className="flex items-start gap-2 border-t border-ink/15 py-1.5">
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
    </li>
  );
}

function BoardSection({ bundle, board }: { bundle: Bundle; board: Board }) {
  const titleId = useId();
  const missing = board.missing.flatMap((id) => {
    const match = bundle.matches.find((m) => m.id === id);
    return match ? [matchName(match)] : [];
  });
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="font-display text-2xl font-bold">
        {t.boards.names[board.key]}
      </h2>
      {missing.length > 0 && (
        <p className="text-sm font-semibold text-[#8a5a00]">{t.boards.missing(missing.join(', '))}</p>
      )}
      {board.rows.length === 0 ? (
        <p className="text-sm">{t.boards.empty}</p>
      ) : (
        <ol>
          {board.rows.map((row) => (
            <Row key={row.playerId} bundle={bundle} board={board.key} row={row} />
          ))}
        </ol>
      )}
    </section>
  );
}

export function Leaderboards({ bundle }: { bundle: Bundle }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink/70">{t.boards.averageNote}</p>
      {boardsOf(bundle).map((board) => (
        <BoardSection key={board.key} bundle={bundle} board={board} />
      ))}
    </div>
  );
}
