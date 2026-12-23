import { t } from '../i18n/vi';
import { other } from './play';
import type { ID, Play, Side, Who } from './types';

export function describePlay(p: Play, name: (id: ID) => string, team: (s: Side) => string): string {
  const who = (id: Who) => (id === null ? t.play.unknown : name(id));
  const tackle = (d: Who | 'out') => (d === 'out' ? t.play.outOfBounds : t.play.pull(who(d)));

  switch (p.type) {
    case 'pull':
      return t.play.pull(who(p.d));
    case 'td':
      return p.passer === 'none' ? t.play.tdRun(who(p.r)) : t.play.tdPass(who(p.r), who(p.passer));
    case 'xp':
      return p.points === 0 ? t.play.xpMissed : t.play.xpGood(p.points, who(p.r));
    case 'int':
      return t.play.int(who(p.d));
    case 'sack':
      return t.play.sack(who(p.d));
    case 'catch':
      return t.play.catch(who(p.r), tackle(p.d));
    case 'incomplete':
      return p.d === 'none' ? t.play.incomplete : t.play.brokenUp(who(p.d));
    case 'run':
      return t.play.run(who(p.r), tackle(p.d));
    case 'safety':
      return t.play.safety(who(p.d), team(other(p.side)));
    case 'dtd':
      return p.fromInt ? t.play.dtdFromInt(who(p.d)) : t.play.dtd(who(p.d));
    case 'adjust':
      return t.play.adjust(team(p.side), p.delta, p.reason);
    case 'possession':
      return t.play.possession(team(p.side));
    case 'timeout':
      return t.play.timeout(team(p.side));
    case 'qb':
      return t.play.qb(team(p.side), name(p.r));
    case 'period':
      // A period play is recorded in the period that is ending.
      return t.play.period(p.period + 1);
  }
}
