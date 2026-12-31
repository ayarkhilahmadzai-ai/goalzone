import type { MatchStatus } from '@/types';

type TimedMatch = { status: MatchStatus; kickoff: string };
export type DisplayStatus = MatchStatus | 'unconfirmed';

// A stale "live" flag cannot establish that an old game is still in progress.
// Six hours is a conservative presentation guard, not a result prediction.
const MAX_LIVE_AGE_MS = 6 * 60 * 60 * 1000;
const LIVE_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function displayStatus(match: TimedMatch, now: number): DisplayStatus {
  const kickoff = Date.parse(match.kickoff);
  if (!Number.isFinite(kickoff)) return 'unconfirmed';
  if (match.status === 'live') {
    const age = now - kickoff;
    return age >= -LIVE_CLOCK_SKEW_MS && age < MAX_LIVE_AGE_MS
      ? 'live' : 'unconfirmed';
  }
  if (match.status === 'upcoming' && kickoff <= now) return 'unconfirmed';
  return match.status;
}
