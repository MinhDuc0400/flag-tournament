/** A match in play: header, one question, footer. */
import { useEffect, useRef, useState } from 'react';
import { pause, remaining, setRemaining, start } from '@/domain/clock';
import { answer, asRunTd, begin, xpPlay, type Action, type Ask, type Step } from '@/domain/flow';
import {
  activePlays,
  currentPeriod,
  currentQb,
  nextPeriodSide,
  other,
  pendingXp,
  possession,
  scoreOf,
} from '@/domain/play';
import { playerTag } from '@/domain/player';
import { isPointsOnly } from '@/domain/statLevels';
import type { ID, LiveState, Play, Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { shortName } from '@/lib/shortName';
import { primeBeep } from '@/lib/beep';
import { keepAwake } from '@/lib/wakeLock';
import type { LocalPlay, Orphan } from '@/score/db';
import {
  editPlay,
  insertPlay,
  readMatch,
  record,
  removePlay,
  setClock,
  setStatus,
  undo,
} from '@/score/matchStore';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { Sheet } from '@/ui/Sheet';
import { useTapGuard } from '@/ui/useTapGuard';
import { HomeStep } from './HomeStep';
import { playText, type Teams } from './labels';
import { AdjustSheet, MoreSheet, TimeSheet, type MoreChoice } from './MoreSheet';
import { PlayLog } from './PlayLog';
import { ScoreHeader } from './ScoreHeader';
import { QuestionHeader, questionText, WhoStep } from './WhoStep';
import { UnsentList } from './Takeover';
import { XpStep } from './XpStep';

/** Changes whenever the recorded plays do, from this tab or another. */
const signature = (rows: LocalPlay[]): string => rows.map((r) => `${r.id}:${r.rev}`).join();

/** An open question or sheet. `basis` is the plays it was asked about; it dies when they change. */
type Overlay = { basis: string } & (
  | { kind: 'who'; asks: Ask[] }
  | { kind: 'qb'; side: Side }
  | { kind: 'more' | 'adjust' | 'time' | 'log' | 'orphans' | 'half' | 'end' }
);

const lastBallRow = (rows: LocalPlay[]): LocalPlay | undefined =>
  [...rows].reverse().find((r) => !r.deleted && !['timeout', 'qb', 'adjust'].includes(r.data.type));

export interface LiveMatchProps {
  token: string;
  teams: Teams;
  live: LiveState;
  rows: LocalPlay[];
  /** Plays set aside at a hand-over, still to be entered again. */
  orphans: Orphan[];
}

export function LiveMatch({ token, teams, live, rows, orphans }: LiveMatchProps) {
  const plays = activePlays(rows);
  const basis = signature(rows);
  const [opened, setOverlay] = useState<Overlay | null>(null);
  const overlay = opened?.basis === basis ? opened : null;
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  useEffect(() => keepAwake(), []);

  const flags = live.stats;
  const points = isPointsOnly(flags);
  const period = currentPeriod(plays);
  const ball = points ? null : possession(plays, live.first);
  // PreMatch makes the scorer choose who starts unless possession is not tracked.
  const offense = ball ?? 'home';
  const qb = { home: currentQb(plays, live, 'home'), away: currentQb(plays, live, 'away') };
  const xpSide = pendingXp(plays);
  const xpRow = xpSide ? lastBallRow(rows) : undefined;
  const lastPlay = plays[plays.length - 1];

  const who = overlay?.kind === 'who' ? overlay : null;
  const ask = who?.asks[who.asks.length - 1];
  const screen = `${basis}|${overlay?.kind === 'qb' ? 'qb' : ''}|${who?.asks.length ?? 0}`;
  const area = useRef<HTMLDivElement>(null);
  const guard = useTapGuard(screen, area);

  /**
   * One write at a time: a second tap while the first is being saved is dropped.
   * `from` is the question or sheet that asked for the write; it closes once the write is done.
   */
  const save = async (run: () => Promise<void>, askedAbout?: string, from = opened): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (askedAbout !== undefined) {
        // Another tab may have written since this screen was drawn.
        const now = await readMatch(token);
        if (!now || signature(now.plays) !== askedAbout) return;
      }
      await run();
      setFailed(false);
    } catch (err) {
      console.error('could not save', err);
      setFailed(true);
    } finally {
      busy.current = false;
      // Not something opened since.
      setOverlay((current) => (current === from ? null : current));
    }
  };
  const add = (play: Play, askedAbout = basis) =>
    void save(() => record(token, play, Date.now()), askedAbout);

  const follow = (step: Step, asks: Ask[]) => {
    if ('done' in step) add(step.done);
    else setOverlay({ kind: 'who', basis, asks: [...asks, step.ask] });
  };
  const open = (action: Exclude<Action, 'more'> | 'safety' | 'dtd', side: Side) =>
    follow(begin(action, { flags, offense: side, period, qb }), []);
  const show = (kind: 'more' | 'adjust' | 'time' | 'log' | 'orphans' | 'half' | 'end') =>
    setOverlay({ kind, basis });
  const close = () => setOverlay(null);
  const back = () => setOverlay(who && who.asks.length > 1 ? { ...who, asks: who.asks.slice(0, -1) } : null);

  const choose = (choice: MoreChoice) => {
    switch (choice.kind) {
      case 'safety':
      case 'dtd':
        // The side on offense is the one giving up the points.
        return open(choice.kind, other(choice.scoring));
      case 'qb':
        return setOverlay({ kind: 'qb', side: choice.side, basis });
      case 'timeout':
        return add({ type: 'timeout', side: choice.side, period });
      default:
        return show(choice.kind);
    }
  };

  const toggleClock = () => {
    const now = Date.now();
    const state = live.clockState;
    const next = state.runningSince === null ? start(state, now, live.clock) : pause(state, now, live.clock);
    // The clock is often stopped with a question open, which stays.
    void save(() => setClock(token, next), undefined, null);
  };

  let body;
  if (ask?.kind === 'fromInt') {
    body = (
      <>
        <QuestionHeader question={t.score.ask.fromInt} onBack={back} />
        <div className="grid min-h-0 flex-1 gap-1.5">
          <Button size="huge" variant="dark" onClick={guard(() => follow(answer(ask, true), who!.asks))}>
            {t.score.fromIntYes}
          </Button>
          <Button size="huge" onClick={guard(() => follow(answer(ask, false), who!.asks))}>
            {t.score.fromIntNo}
          </Button>
        </div>
      </>
    );
  } else if (ask) {
    const side = ask.field === 'r' ? ask.draft.side : other(ask.draft.side);
    body = (
      <WhoStep
        key={screen}
        question={questionText(ask)}
        side={side}
        team={teams[side]}
        none={ask.none}
        onPick={(value) => follow(answer(ask, value), who!.asks)}
        onBack={back}
      />
    );
  } else if (overlay?.kind === 'qb') {
    const { side } = overlay;
    body = (
      <WhoStep
        key={screen}
        question={t.score.ask.qb}
        side={side}
        team={teams[side]}
        none="required"
        onPick={(id: ID) => add({ type: 'qb', side, period, r: id })}
        onBack={close}
      />
    );
  } else if (xpSide && xpRow) {
    const data = xpRow.data;
    const passer = data.type === 'td' && data.passer !== 'none' ? data.passer : undefined;
    const thrower = teams[xpSide].players.find((p) => p.id === passer);
    body = (
      <XpStep
        key={xpRow.id}
        side={xpSide}
        team={teams[xpSide]}
        passer={
          passer === undefined
            ? null
            : { tag: thrower ? playerTag({ ...thrower, name: shortName(thrower.name, 14) }) : null }
        }
        onRunTd={guard(() => void save(() => editPlay(token, xpRow.id, asRunTd(data)), basis))}
        onXp={(value, r) => guard(() => add(xpPlay(xpSide, period, value, r)))()}
      />
    );
  } else {
    body = (
      <HomeStep
        flags={flags}
        teams={teams}
        offense={offense}
        onAction={(action) => guard(() => (action === 'more' ? show('more') : open(action, offense)))()}
        onTd={(side) => guard(() => open('td', side))()}
      />
    );
  }

  return (
    <>
      <ScoreHeader
        teams={teams}
        score={scoreOf(plays)}
        ball={ball}
        onOpenLog={() => show('log')}
        clock={live.clock}
        state={live.clockState}
        breakUntil={live.breakUntil}
        period={period}
        onToggle={toggleClock}
      />
      {failed && <ErrorBanner className="mx-1.5">{t.score.writeError}</ErrorBanner>}
      {/* Not keyed by `screen`: the question inside keeps its choices, such as a 2-point extra point. */}
      <div ref={area} className="contents">
        <main onClickCapture={primeBeep} className="flex min-h-0 flex-1 flex-col gap-1.5 px-1.5 pb-1.5">
          {body}
        </main>
        <footer className="shrink-0 border-t border-ink/20 px-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1">
          <p className="line-clamp-2 min-h-[20px] text-sm font-semibold leading-tight">
            {lastPlay ? playText(lastPlay, teams, live.clock.periods) : t.score.noPlay}
          </p>
          <div className="mt-1 grid auto-cols-fr grid-flow-col gap-1.5">
            <Button disabled={!lastPlay} onClick={guard(() => void save(() => undo(token)))}>
              {t.score.undo}
            </Button>
            {!points && !xpSide && !who && overlay?.kind !== 'qb' && (
              <Button onClick={guard(() => add({ type: 'possession', side: other(offense), period }))}>
                {t.score.changeBall}
              </Button>
            )}
            {/* Elsewhere "Khác" is one of the main buttons; a timeout can be called before an extra point. */}
            {xpSide && !who && overlay?.kind !== 'qb' && (
              <Button onClick={guard(() => show('more'))}>{t.score.more}</Button>
            )}
            {/* In the footer so that it costs the grid above no height. */}
            {orphans.length > 0 && (
              <Button variant="pick" onClick={() => show('orphans')}>
                {t.score.oldPlays(orphans.length)}
              </Button>
            )}
          </div>
        </footer>
      </div>

      {overlay?.kind === 'more' && (
        <MoreSheet teams={teams} plays={plays} clock={live.clock} qb={qb} onChoose={choose} onClose={close} />
      )}
      {overlay?.kind === 'adjust' && (
        <AdjustSheet
          teams={teams}
          onSave={(side, delta, reason) => add({ type: 'adjust', side, period, delta, reason })}
          onClose={close}
        />
      )}
      {overlay?.kind === 'time' && (
        <TimeSheet
          ms={remaining(live.clockState, Date.now(), live.clock)}
          onSave={(ms) =>
            void save(() => setClock(token, setRemaining(live.clockState, ms, Date.now(), live.clock)))
          }
          onClose={close}
        />
      )}
      {overlay?.kind === 'half' && (
        <ConfirmSheet
          title={t.score.nextPeriod}
          question={xpSide ? t.score.nextPeriodXpAsk : t.score.nextPeriodAsk}
          onClose={close}
          onConfirm={() => add({ type: 'period', side: nextPeriodSide(period + 1, live.first), period })}
        />
      )}
      {overlay?.kind === 'end' && (
        <ConfirmSheet
          title={t.score.endMatch}
          question={t.score.endMatchAsk}
          onClose={close}
          onConfirm={() =>
            void save(async () => {
              await setClock(token, pause(live.clockState, Date.now(), live.clock));
              await setStatus(token, 'review');
            }, basis)
          }
        />
      )}
      {opened?.kind === 'orphans' && (
        <Sheet open title={t.score.oldPlays(orphans.length)} onClose={close}>
          <UnsentList plays={orphans} teams={teams} periods={live.clock.periods} />
        </Sheet>
      )}
      {/* The list stays open while it changes the plays, so it does not die with them. */}
      {opened?.kind === 'log' && (
        <Sheet open title={t.score.playList} onClose={close}>
          <PlayLog
            plays={rows}
            flags={flags}
            teams={teams}
            periods={live.clock.periods}
            live={live}
            onEdit={(id, play) => editPlay(token, id, play)}
            onRemove={(id) => removePlay(token, id)}
            onInsert={(afterId, play) => insertPlay(token, afterId, play)}
          />
        </Sheet>
      )}
    </>
  );
}
