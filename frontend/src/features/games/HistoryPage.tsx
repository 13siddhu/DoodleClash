import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Trophy, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Avatar, Badge } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';

interface HistoryItem {
  roomId: string;
  code: string;
  name: string;
  mode: string;
  tournamentName: string | null;
  playerCount: number;
  totalRounds: number;
  winnerName: string | null;
  winnerScore: number;
  myScore: number | null;
  myRank: number | null;
  endedAt: string | null;
}

interface HistoryDetail extends HistoryItem {
  players: Array<{
    userId: string;
    displayName: string;
    avatarColor: string;
    totalScore: number;
    correctGuesses: number;
    rank: number;
  }>;
  rounds: Array<{
    roundNumber: number;
    drawerName: string;
    status: string;
    secretWord: string | null;
    correctGuesserCount: number;
  }>;
}

export function HistoryPage() {
  const { activeCompanyId } = useAuth();
  const [scope, setScope] = useState<'company' | 'me'>('company');
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<HistoryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ history: HistoryItem[] }>(`/history?scope=${scope}&limit=25`);
      setItems(res.history);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load game history.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (roomId: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ game: HistoryDetail }>(`/history/${roomId}`);
      setSelected(res.game);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load match details.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              Game History
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Review past matches, final scores, and completed round recaps.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setScope('company')}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                scope === 'company' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Company Games
            </button>
            <button
              type="button"
              onClick={() => setScope('me')}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                scope === 'me' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              My Games
            </button>
          </div>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            Loading history…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <History className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-base font-bold text-slate-900">No completed games yet</h2>
            <p className="mt-1 text-sm text-slate-500">
              Completed matches in your workspace will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Game</th>
                    <th className="px-5 py-3">Mode</th>
                    <th className="px-5 py-3">Winner</th>
                    <th className="px-5 py-3 text-right">Players</th>
                    <th className="px-5 py-3 text-right">My Score</th>
                    <th className="px-5 py-3 text-right">Played</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr
                      key={item.roomId}
                      onClick={() => openDetail(item.roomId)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          #{item.code}
                          {item.tournamentName ? ` • ${item.tournamentName}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone="slate">{item.mode}</Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        {item.winnerName ? (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <Trophy className="h-3.5 w-3.5 text-amber-500" />
                            {item.winnerName} ({item.winnerScore})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right text-slate-600">{item.playerCount}</td>
                      <td className="px-5 py-3.5 text-right font-semibold text-brand-700">
                        {item.myScore !== null ? `${item.myScore} (#${item.myRank})` : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs text-slate-500">
                        {item.endedAt ? new Date(item.endedAt).toLocaleDateString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {(detailLoading || selected) && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    {selected?.name ?? 'Loading match…'}
                  </h2>
                  {selected && (
                    <p className="font-mono text-xs text-slate-500">
                      #{selected.code} • {selected.mode}
                      {selected.tournamentName ? ` • ${selected.tournamentName}` : ''}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  aria-label="Close match details"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {detailLoading || !selected ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
                </div>
              ) : (
                <div className="mt-5 space-y-6">
                  <div>
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                      Final Scores
                    </h3>
                    <div className="space-y-2">
                      {selected.players.map((p) => (
                        <div
                          key={p.userId}
                          className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5"
                        >
                          <span className="w-6 text-xs font-bold text-slate-500">#{p.rank}</span>
                          <Avatar name={p.displayName} color={p.avatarColor} size="sm" />
                          <span className="flex-1 text-sm font-semibold text-slate-900">
                            {p.displayName}
                          </span>
                          <span className="text-xs text-slate-500">
                            {p.correctGuesses} guesses
                          </span>
                          <span className="font-display text-base font-bold text-slate-900">
                            {p.totalScore}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {selected.rounds.length > 0 && (
                    <div>
                      <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Round Summaries
                      </h3>
                      <div className="space-y-2">
                        {selected.rounds.map((r) => (
                          <div
                            key={r.roundNumber}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3.5 py-2.5 text-sm"
                          >
                            <span>
                              <strong>R{r.roundNumber}</strong> — {r.drawerName} drew{' '}
                              <span className="font-semibold capitalize text-brand-700">
                                {r.secretWord ?? '(hidden)'}
                              </span>
                            </span>
                            <span className="text-xs text-slate-500">
                              {r.correctGuesserCount} correct guess
                              {r.correctGuesserCount === 1 ? '' : 'es'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

