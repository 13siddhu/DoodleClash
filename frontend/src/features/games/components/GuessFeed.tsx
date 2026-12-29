import { useState, type FormEvent } from 'react';
import { CheckCircle2, Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/UI';

export interface FeedEntry {
  id: string;
  kind: 'correct' | 'incorrect' | 'system';
  text: string;
  points?: number;
}

export function GuessFeed({
  entries,
  canGuess,
  hasGuessedCorrectly,
  isDrawer,
  disabledReason,
  onSubmitGuess,
}: {
  entries: FeedEntry[];
  canGuess: boolean;
  hasGuessedCorrectly: boolean;
  isDrawer: boolean;
  disabledReason?: string;
  onSubmitGuess: (guess: string) => void;
}) {
  const [guess, setGuess] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = guess.trim();
    if (!trimmed || !canGuess) return;
    onSubmitGuess(trimmed);
    setGuess('');
  };

  return (
    <div className="flex h-full min-h-[280px] flex-col rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="border-b border-slate-100 px-4 py-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Guess Feed
        </h3>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: 340 }}>
        {entries.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Guesses and round events will appear here in real time.
          </p>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-xl px-3 py-2 text-xs font-medium ${
                entry.kind === 'correct'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                  : entry.kind === 'incorrect'
                    ? 'border border-amber-200 bg-amber-50 text-amber-900'
                    : 'bg-slate-50 text-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  {entry.kind === 'correct' && (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  )}
                  {entry.text}
                </span>
                {entry.points !== undefined && (
                  <span className="shrink-0 font-bold text-emerald-700">+{entry.points}</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-slate-100 p-3">
        {isDrawer ? (
          <div className="flex items-center justify-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-xs font-semibold text-brand-700">
            <Sparkles className="h-4 w-4" />
            You are drawing — watch the guesses roll in!
          </div>
        ) : hasGuessedCorrectly ? (
          <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            You nailed it! Waiting for other players…
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              maxLength={80}
              disabled={!canGuess}
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              placeholder={canGuess ? 'Type your guess…' : (disabledReason ?? 'Waiting for round…')}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-400"
            />
            <Button type="submit" size="md" disabled={!canGuess || !guess.trim()} aria-label="Submit guess">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

