import { Link } from 'react-router-dom';
import { ArrowLeft, Crown, Trophy } from 'lucide-react';
import { Avatar } from '@/components/UI';
import type { GameEndedEvent } from '../types';

export function FinalLeaderboard({ result }: { result: GameEndedEvent }) {
  const winnerLabel =
    result.winners.length > 1
      ? `Tie: ${result.winners.map((w) => w.displayName).join(' & ')}`
      : result.winners[0]?.displayName ?? 'Champion';

  return (
    <div className="mx-auto max-w-2xl space-y-6 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
        <Trophy className="h-8 w-8" />
      </div>

      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Game Over</p>
        <h2 className="mt-1 font-display text-3xl font-bold text-slate-900 sm:text-4xl">
          {winnerLabel} wins!
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          {result.totalRoundsPlayed} round{result.totalRoundsPlayed === 1 ? '' : 's'} played • Room{' '}
          <span className="font-mono font-semibold text-slate-700">{result.code}</span>
        </p>
      </div>

      <div className="space-y-2.5 text-left">
        {result.leaderboard.map((entry) => {
          const isWinner = result.winners.some((w) => w.userId === entry.userId);
          return (
            <div
              key={entry.userId}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 ${
                isWinner
                  ? 'border-amber-300 bg-amber-50/70'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-slate-700 shadow-xs">
                {isWinner ? <Crown className="h-4 w-4 text-amber-500" /> : entry.rank}
              </span>
              <Avatar name={entry.displayName} color={entry.avatarColor} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-900">{entry.displayName}</p>
                <p className="text-xs text-slate-500">
                  {entry.correctGuesses} correct guess{entry.correctGuesses === 1 ? '' : 'es'}
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-xl font-bold text-slate-900">{entry.totalScore}</p>
                <p className="text-[10px] font-semibold uppercase text-slate-400">pts</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <Link
          to="/play"
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Game Lobby
        </Link>
      </div>
    </div>
  );
}

