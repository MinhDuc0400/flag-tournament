import type { OrganizerBundle } from '@/api/contract';
import type { Setup, SetupIssue } from '@/domain/setup';

/** What every step is given. */
export interface StepProps {
  setup: Setup;
  bundle: OrganizerBundle;
  issues: SetupIssue[];
  update: (change: (setup: Setup) => Setup) => void;
  /** A match has started: format, fields, teams and players with plays are locked. */
  started: boolean;
}

export const teamLabel = (setup: Setup, index: number, teamN: (n: number) => string): string =>
  setup.teams[index]?.name.trim() || teamN(index + 1);
