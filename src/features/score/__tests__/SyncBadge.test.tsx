import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { t } from '@/i18n/vi';
import { SyncBadge } from '../SyncBadge';

const s = t.score;

describe('SyncBadge', () => {
  it.each([
    [0, false, s.allSent],
    [2, false, s.unsent(2)],
    [0, true, s.unsentChange],
  ])('with %i plays unsent and matchUnsent %s says "%s"', (unsent, matchUnsent, text) => {
    render(<SyncBadge unsent={unsent} matchUnsent={matchUnsent} status="live" problem={null} />);
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('asks to keep the page open once confirmed and not yet sent', () => {
    render(<SyncBadge unsent={0} matchUnsent status="final" problem={null} />);
    expect(screen.getByRole('status')).toHaveTextContent(s.keepOpen);
  });

  it('puts the count and the refusal in one box', () => {
    render(<SyncBadge unsent={1} matchUnsent={false} status="live" problem="invalid" />);
    expect(screen.getByRole('alert')).toHaveTextContent(`${s.unsent(1)}. ${s.problem}`);
  });

  it.each([0, 2])('says the tournament is deleted with %i plays unsent', (unsent) => {
    render(<SyncBadge unsent={unsent} matchUnsent={false} status="live" problem="gone" />);
    expect(screen.getByRole('alert')).toHaveTextContent(s.gone);
  });

  it('raises no alarm over a refused heartbeat when nothing is waiting', () => {
    render(<SyncBadge unsent={0} matchUnsent={false} status="live" problem="invalid" />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(s.allSent);
  });
});
