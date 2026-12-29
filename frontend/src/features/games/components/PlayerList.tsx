import { CheckCircle2, Crown, Pencil, WifiOff } from 'lucide-react';
import { Avatar } from '@/components/UI';
import type { PlayerSnapshot } from '../types';

export function PlayerList({
  players,
  currentUserId,
  showReadyStatus = false,
}: {
  players: PlayerSnapshot[];
  currentUserId?: string;
  showReadyStatus?: boolean;
}) {
  const sorted = [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
    return a.displayName.localeCompare(b.displayName);
  });

  const activeGuessers = players.filter((p) => !p.isDrawing && p.status !== 'LEFT');
  const guessedCount = activeGuessers.filter((p) => p.hasGuessedCorrectly).length;
  const hasActiveRound = players.some((p) => p.isDrawing);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Players ({players.length})
        </h3>
        {hasActiveRound && !showReadyStatus && (
          <span className="text-[11px] font-semibold text-emerald-700">
            {guessedCount}/{activeGuessers.length} guessed
          </span>
        )}
      </div>

      <ul className="space-y-2">
        {sorted.map((p, index) => {
          const isMe = p.userId === currentUserId;
          const isDisconnected = p.status === 'DISCONNECTED';

          return (
            <li
              key={p.userId}
              className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                p.hasGuessedCorrectly
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : p.isDrawing
                    ? 'border-brand-300 bg-brand-50/70'
                    : isMe
                      ? 'border-slate-300 bg-slate-50'
                      : 'border-slate-100 bg-white'
              } ${isDisconnected ? 'opacity-60' : ''}`}
            >
              <span className="w-5 text-center text-xs font-bold text-slate-400">
                #{index + 1}
              </span>
              <Avatar name={p.displayName} color={p.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {p.displayName}
                    {isMe && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}
                  </p>
                  {p.isHost && (
                    <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Host" />
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  {p.isDrawing && (
                    <span className="inline-flex items-center gap-1 text-brand-700">
                      <Pencil className="h-3 w-3" /> Drawing
                    </span>
                  )}
                  {p.hasGuessedCorrectly && (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Guessed!
                    </span>
                  )}
                  {showReadyStatus && !p.isDrawing && (
                    <span className={p.isReady ? 'text-emerald-600' : 'text-slate-400'}>
                      {p.isReady ? 'Ready' : 'Waiting…'}
                    </span>
                  )}
                  {isDisconnected && (
                    <span className="inline-flex items-center gap-1 text-rose-600">
                      <WifiOff className="h-3 w-3" /> Reconnecting
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <p className="font-display text-base font-bold text-slate-900">{p.totalScore}</p>
                <p className="text-[10px] font-medium uppercase text-slate-400">pts</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

