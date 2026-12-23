/** Everything still missing, then the schedule. */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { scheduleOutdated } from '@/domain/schedule';
import type { SetupIssue } from '@/domain/setup';
import { levelOf } from '@/domain/statLevels';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { teamLabel, type StepProps } from './types';

export function StepReview({
  setup,
  bundle,
  issues,
  started,
  blocked,
  makeSchedule,
}: StepProps & {
  /** The setup cannot be saved right now, so no schedule can be made from it. */
  blocked: boolean;
  makeSchedule: () => Promise<'failed' | null>;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const made = bundle.matches.length > 0;
  const outdated = scheduleOutdated(setup, bundle.matches);

  const make = async () => {
    setAsking(false);
    setBusy(true);
    setFailed(false);
    if ((await makeSchedule()) === null) navigate(`/t/${bundle.id}`);
    else {
      setFailed(true);
      setBusy(false);
    }
  };

  const describe = (issue: SetupIssue): string => {
    const i = setup.teams.findIndex((team) => team.id === issue.teamId);
    const player = setup.teams[i]?.players.find((p) => p.id === issue.playerId);
    const where = [
      i < 0 ? t.setup.steps[issue.step] : teamLabel(setup, i, t.setup.teamN),
      ...(player ? [`#${player.jersey} ${player.name}`] : []),
    ].join(' · ');
    return `${where}: ${t.setup.issues[issue.code]}`;
  };

  const open = (issue: SetupIssue) =>
    navigate({
      pathname: `/t/${bundle.id}/setup/${issue.step}`,
      search: issue.teamId ? `?team=${issue.teamId}` : '',
    });

  const openLink = (
    <Link
      to={`/t/${bundle.id}`}
      className="flex min-h-[46px] items-center justify-center rounded-[10px] bg-soft font-semibold"
    >
      {t.setup.review.open}
    </Link>
  );

  return (
    <>
      <ul className="flex flex-col gap-1 rounded-[10px] bg-soft p-3 text-sm">
        <li className="break-words text-base font-bold">{setup.name.trim() || t.home.unnamed}</li>
        <li>
          {setup.date.split('-').reverse().join('/')} · {setup.startTime} · {t.setup.schedule.fields}:{' '}
          {setup.fields}
        </li>
        <li>
          {t.setup.format.names[setup.format]}
          {setup.format !== 'rr' && setup.thirdPlace ? ` · ${t.setup.format.thirdPlace}` : ''}
        </li>
        <li>
          {t.score.clockSummary(setup.clock.periods, setup.clock.periodMin, t.score.modes[setup.clock.mode])}
        </li>
        <li>
          {t.setup.refs.stats}:{' '}
          {levelOf(setup.stats) === 'custom' ? t.setup.refs.custom : t.score.levels[levelOf(setup.stats)]} ·{' '}
          {t.setup.review.refs(setup.referees.length)}
        </li>
        {setup.teams.map((team, i) => (
          <li key={team.id} className="break-words">
            {t.setup.review.teams(teamLabel(setup, i, t.setup.teamN), team.players.length)}
          </li>
        ))}
      </ul>

      {issues.length > 0 ? (
        <section className="flex flex-col gap-1.5">
          <h3 className="font-display text-xl font-bold">{t.setup.review.issues}</h3>
          <ul className="flex flex-col gap-1.5">
            {issues.map((issue) => (
              <li key={`${issue.code}:${issue.teamId ?? ''}:${issue.playerId ?? ''}`}>
                <button
                  type="button"
                  onClick={() => open(issue)}
                  className="min-h-[46px] w-full break-words rounded-[10px] border-2 border-[#b22a12] px-3 py-2 text-left text-sm font-semibold"
                >
                  {describe(issue)} <span aria-hidden="true">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        !started && <p className="font-semibold">{t.setup.review.ready}</p>
      )}

      {started ? (
        <p className="font-semibold">{t.setup.review.started}</p>
      ) : (
        <>
          {outdated && (
            <p role="status" className="rounded-[10px] bg-pick p-3 font-semibold">
              {t.setup.review.outdated}
            </p>
          )}
          {failed && <ErrorBanner>{t.setup.review.failed}</ErrorBanner>}
          <Button
            size="lg"
            variant="primary"
            disabled={issues.length > 0 || blocked || busy}
            onClick={() => (made ? setAsking(true) : void make())}
          >
            {made ? t.setup.review.remake : t.setup.review.make}
          </Button>
        </>
      )}
      {made && openLink}
      {asking && (
        <ConfirmSheet
          title={t.setup.review.remake}
          question={t.setup.review.remakeAsk}
          onConfirm={() => void make()}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
