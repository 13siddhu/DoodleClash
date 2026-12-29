import { Clock, Sparkles } from 'lucide-react';

export function WordSelectorModal({
  options,
  remainingSeconds,
  onSelect,
}: {
  options: string[];
  remainingSeconds: number;
  onSelect: (word: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Sparkles className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-2xl font-bold text-slate-900">
          Choose a secret word to draw
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Only you can see these words. Pick one before the timer runs out!
        </p>

        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
          <Clock className="h-3.5 w-3.5" />
          {remainingSeconds}s remaining
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {options.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => onSelect(word)}
              className="cursor-pointer rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 font-display text-lg font-bold capitalize text-slate-900 transition hover:-translate-y-0.5 hover:border-brand-500 hover:bg-brand-50 hover:text-brand-700"
            >
              {word}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

