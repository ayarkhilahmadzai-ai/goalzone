import { Clock, Radio, Lock, Play } from 'lucide-react';
import type { Match } from '@/types';
import { formatKickoff } from '@/data';
import TeamCrest from './TeamCrest';
import { displayStatus, type DisplayStatus } from '@/lib/matchFreshness';

interface MatchCardProps {
  match: Match;
  currentTime: number;
  onClick: () => void;
}

function StatusBadge({ match, status }: { match: Match; status: DisplayStatus }) {
  if (status === 'unconfirmed') return <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">Status unconfirmed</span>;
  if (status === 'live') {
    return (
      <div className="flex items-center gap-1.5 rounded-full bg-pitch-500/15 px-2.5 py-1 text-xs font-bold text-pitch-400 ring-1 ring-pitch-500/30">
        <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-pitch-400 motion-reduce:animate-none" />
        LIVE {match.minute != null ? `${match.minute}'` : ''}
      </div>
    );
  }
  if (status === 'finished') {
    return (
      <div className="rounded-full bg-ink-700/60 px-2.5 py-1 text-xs font-semibold text-ink-300">
        Full Time
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-ink-700/60 px-2.5 py-1 text-xs font-semibold text-ink-300">
      <Clock className="h-3 w-3" />
      {formatKickoff(match.kickoff)}
    </div>
  );
}

export default function MatchCard({ match, currentTime, onClick }: MatchCardProps) {
  const status = displayStatus(match, currentTime);
  const showScore = status === 'live' || status === 'finished';
  const isLive = status === 'live';
  const canWatch = match.streamAuthorized && (status === 'live' || status === 'upcoming');

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${match.home.name} mot ${match.away.name}, ${match.league}, ${status === 'live' ? 'LIVE' : status === 'finished' ? 'avslutad' : status === 'upcoming' ? 'kommande' : 'obekräftad status'}`}
      className="group card relative flex min-h-48 w-full flex-col overflow-hidden p-4 text-left transition-colors duration-200 motion-reduce:transition-none active:border-pitch-500/50 active:bg-white/5 hover:border-pitch-500/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch-400 sm:min-h-52 sm:p-5"
    >
      <div className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-pitch-500/0 blur-3xl transition-all duration-500 motion-reduce:transition-none group-hover:bg-pitch-500/10" />

      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words text-xs font-medium uppercase tracking-wider text-ink-400">
          {match.league}
        </span>
        <StatusBadge match={match} status={status} />
      </div>

      <div className="relative mt-4 flex-1 space-y-4 sm:mt-5">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <TeamCrest team={match.home} />
            <span className="min-w-0 break-words text-sm font-semibold leading-snug text-ink-100 sm:text-base">{match.home.name}</span>
          </div>
          {showScore && (
            <span className={`shrink-0 font-display text-2xl font-bold tabular-nums ${isLive ? 'text-pitch-400' : 'text-ink-100'}`}>
              {match.homeScore}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <TeamCrest team={match.away} />
            <span className="min-w-0 break-words text-sm font-semibold leading-snug text-ink-100">{match.away.name}</span>
          </div>
          {showScore && (
            <span className={`shrink-0 font-display text-2xl font-bold tabular-nums ${isLive ? 'text-pitch-400' : 'text-ink-100'}`}>
              {match.awayScore}
            </span>
          )}
        </div>
      </div>

      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3 sm:mt-5">
        <span className="min-w-0 flex-1 truncate text-xs text-ink-500">{match.venue}</span>
        {canWatch ? (
          <span className="flex items-center gap-1 rounded-full bg-pitch-500/15 px-2.5 py-1 text-xs font-semibold text-pitch-400 ring-1 ring-pitch-500/20">
            <Play className="h-3 w-3 fill-pitch-400" /> Watch Live
          </span>
        ) : match.streamAuthorized ? (
          <span className="flex items-center gap-1 text-xs font-medium text-ink-400">
            <Radio className="h-3 w-3" /> Highlights
          </span>
        ) : (
          <span className="flex items-center gap-1 text-xs text-ink-500">
            <Lock className="h-3 w-3" /> No stream
          </span>
        )}
      </div>
    </button>
  );
}
