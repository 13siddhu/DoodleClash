import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { Button } from '@/components/UI';
import type { RoundEndedEvent } from '../types';

const REASON_LABELS: Record<RoundEndedEvent['reason'], string> = {
  ALL_GUESSED: 'Everyone guessed correctly!',
  TIME_EXPIRED: 'Time ran out!',
  DRAWER_DISCONNECTED: 'The drawer disconnected.',
  DRAWER_LEFT: 'The drawer left the room.',
  CANCELLED: 'Round cancelled.',
};

export function RoundSummary({
  summary,
  isHost,
  onNextRound,
}: {
  summary: RoundEndedEvent;
  isHost: boolean;
  onNextRound: () => void;
}) {
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (!summary.nextRoundStartsAt) {
      setCountdown(0);
      return;
    }
    const update = () => {
      setCountdown(
        Math.max(0, Math.ceil((new Date(summary.nextRoundStartsAt!).getTime() - Date.now()) / 1000)),
      );
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [summary.nextRoundStartsAt]);
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
          {summary.reason === 'ALL_GUESSED' ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Clock className="h-3.5 w-3.5" />
          )}
          Round {summary.roundNumber} Complete — {REASON_LABELS[summary.reason]}
        </span>

        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
          The secret word was
        </p>
        <p className="mt-1 font-display text-4xl font-bold capitalize text-brand-600">
          {summary.secretWord}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {summary.correctGuesserCount} correct guess
          {summary.correctGuesserCount === 1 ? '' : 'es'} • Drawer earned{' '}
          <strong className="text-slate-900">+{summary.drawerReward} pts</strong>
        </p>
      </div>

      {summary.roundScores.length > 0 && (
        <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Round Points Awarded
          </h3>
          <div className="space-y-2">
            {summary.roundScores
              .slice()
              .sort((a, b) => b.pointsAwarded - a.pointsAwarded)
              .map((row) => (
                <div
                  key={`${row.userId}-${row.role}`}
                  className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-sm shadow-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{row.displayName}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {row.role === 'DRAWER' ? 'Drawer reward' : `${row.secondsRemaining ?? 0}s left`}
                    </span>
                  </div>
                  <span className="font-display font-bold text-emerald-600">
                    +{row.pointsAwarded} pts
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {isHost ? (
          <Button onClick={onNextRound} size="lg">
            <Sparkles className="h-4 w-4" />
            {summary.isFinalRound ? 'Show Final Results' : 'Next Round'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <p className="text-sm font-medium text-slate-500">
            {summary.isFinalRound
              ? 'Calculating final leaderboard…'
              : countdown > 0
                ? `Next round starting in ${countdown}s…`
                : 'Next round starting shortly…'}
          </p>
        )}
      </div>
    </div>
  );
}

