import { tableOf, type Bundle } from '@/domain/bundle';
import type { StandingRow } from '@/domain/standings';
import { t } from '@/i18n/vi';
import { teamColor, teamName } from './labels';

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));

type Column = {
  key: keyof typeof t.standings;
  show: string;
  width: string;
  value: (r: StandingRow) => string;
};

/** `show`: which screens have the column. */
const WIDE = 'hidden sm:table-cell';
const COLUMNS: Column[] = [
  { key: 'record', show: 'sm:hidden', width: 'w-16', value: (r) => `${r.won}-${r.drawn}-${r.lost}` },
  { key: 'played', show: WIDE, width: 'w-12', value: (r) => String(r.played) },
  { key: 'won', show: WIDE, width: 'w-14', value: (r) => String(r.won) },
  { key: 'drawn', show: WIDE, width: 'w-11', value: (r) => String(r.drawn) },
  { key: 'lost', show: WIDE, width: 'w-11', value: (r) => String(r.lost) },
  { key: 'pf', show: WIDE, width: 'w-11', value: (r) => String(r.pf) },
  { key: 'pa', show: WIDE, width: 'w-11', value: (r) => String(r.pa) },
  { key: 'diff', show: '', width: 'w-11', value: (r) => signed(r.diff) },
  { key: 'pts', show: '', width: 'w-12', value: (r) => String(r.pts) },
];

export function StandingsTable({ bundle }: { bundle: Bundle }) {
  return (
    <div className="flex flex-col gap-1">
      <table aria-label={t.standings.title} className="w-full table-fixed text-center">
        <thead>
          <tr className="text-sm">
            <th scope="col" className="w-11 text-left">
              {t.standings.rank}
            </th>
            <th scope="col" className="text-left">
              {t.standings.team}
            </th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className={`${c.width} ${c.show}`}>
                {t.standings[c.key]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tableOf(bundle).rows.map((row) => (
            <tr key={row.teamId} className="border-t border-ink/15">
              <td className="py-2 text-left font-display text-xl font-bold">{row.rank}</td>
              <th scope="row" className="py-2 pr-1 text-left font-semibold">
                <span
                  className="block break-words border-l-4 pl-1.5"
                  style={{ borderColor: teamColor(bundle, row.teamId) }}
                >
                  {teamName(bundle, row.teamId)}
                </span>
              </th>
              {COLUMNS.map((c) => (
                <td
                  key={c.key}
                  className={`${c.show} ${c.key === 'pts' ? 'font-display text-xl font-bold' : ''}`}
                >
                  {c.value(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-ink/70 sm:hidden">{t.standings.legend}</p>
    </div>
  );
}
