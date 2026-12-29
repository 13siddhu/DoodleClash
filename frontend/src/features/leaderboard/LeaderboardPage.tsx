import { useCallback, useEffect, useState } from 'react';
import { Crown, Loader2, Trophy } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Avatar, Badge } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';

export type LeaderboardPeriod = 'all' | 'month' | 'week';

export interface CompanyLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
  totalPoints: number;
  gamesPlayed: number;
  gamesWon: number;
  correctGuesses: number;
  averagePointsPerGame: number;
}

interface LeaderboardResponse {
  period: LeaderboardPeriod;
  periodStart: string | null;
  totalPlayers: number;
  entries: CompanyLeaderboardEntry[];
}

const PERIOD_TABS: Array<{ id: LeaderboardPeriod; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: 'month', label: 'This Month' },
  { id: 'week', label: 'This Week' },
];

export function LeaderboardPage() {
  const { activeCompanyId, activeMembership, user } = useAuth();
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<LeaderboardResponse>(`/leaderboard?period=${period}&limit=50`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, period]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const topThree = data?.entries.slice(0, 3) ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {activeMembership?.companyName ?? 'Company Standings'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
              Company Leaderboard
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Rankings are calculated authoritatively from completed games in your workspace.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-200/70 p-1" role="tablist" aria-label="Leaderboard timeframe">
            {PERIOD_TABS.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={period === tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  period === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            Calculating rankings…
          </div>
        ) : !data || data.entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Trophy className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-base font-bold text-slate-900">No completed games yet</h2>
            <p className="mt-1 text-sm text-slate-500">
              Finish a game in the Play Arena to populate your company's{' '}
              {period === 'all' ? 'all-time' : period === 'month' ? 'monthly' : 'weekly'} standings.
            </p>
          </div>
        ) : (
          <>
            {topThree.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-3">
                {topThree.map((entry, idx) => (
                  <div
                    key={entry.userId}
                    className={`rounded-2xl border p-5 text-center shadow-xs ${
                      idx === 0
                        ? 'border-amber-300 bg-amber-50/70'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="mb-3 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-700 shadow-xs">
                      {idx === 0 && <Crown className="h-3.5 w-3.5 text-amber-500" />}
                      Rank #{entry.rank}
                    </div>
                    <div className="flex justify-center">
                      <Avatar name={entry.displayName} color={entry.avatarColor} size="lg" />
                    </div>
                    <p className="mt-3 truncate font-bold text-slate-900">{entry.displayName}</p>
                    <p className="mt-1 font-display text-3xl font-bold text-brand-700">
                      {entry.totalPoints}
                    </p>
                    <p className="text-xs font-medium text-slate-500">
                      {entry.gamesWon} win{entry.gamesWon === 1 ? '' : 's'} • {entry.gamesPlayed} game
                      {entry.gamesPlayed === 1 ? '' : 's'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3">Player</th>
                      <th className="px-5 py-3 text-right">Games</th>
                      <th className="px-5 py-3 text-right">Wins</th>
                      <th className="px-5 py-3 text-right">Correct Guesses</th>
                      <th className="px-5 py-3 text-right">Avg / Game</th>
                      <th className="px-5 py-3 text-right">Total Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.entries.map((entry) => {
                      const isMe = entry.userId === user?.id;
                      return (
                        <tr
                          key={entry.userId}
                          className={isMe ? 'bg-brand-50/50 font-medium' : 'hover:bg-slate-50/70'}
                        >
                          <td className="px-5 py-3.5 font-display font-bold text-slate-700">
                            #{entry.rank}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <Avatar name={entry.displayName} color={entry.avatarColor} size="sm" />
                              <span className="font-semibold text-slate-900">
                                {entry.displayName}
                              </span>
                              {isMe && <Badge tone="brand">You</Badge>}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right text-slate-600">{entry.gamesPlayed}</td>
                          <td className="px-5 py-3.5 text-right text-slate-600">{entry.gamesWon}</td>
                          <td className="px-5 py-3.5 text-right text-slate-600">{entry.correctGuesses}</td>
                          <td className="px-5 py-3.5 text-right text-slate-600">
                            {entry.averagePointsPerGame}
                          </td>
                          <td className="px-5 py-3.5 text-right font-display text-base font-bold text-slate-900">
                            {entry.totalPoints}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

