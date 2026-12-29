import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  Gamepad2,
  Loader2,
  Play,
  Trophy,
  UserMinus,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Avatar, Badge, Button } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { formatTournamentStatus, tournamentStatusTone } from './TournamentsPage';

interface TournamentDetail {
  id: string;
  name: string;
  description: string | null;
  status: string;
  currentStage: string;
  maxParticipants: number;
  participantCount: number;
  isRegistered: boolean;
  winnerName: string | null;
  startsAt: string | null;
  endsAt: string | null;
  participants: Array<{
    id: string;
    userId: string;
    displayName: string;
    avatarColor: string;
    groupNumber: number | null;
    status: string;
    qualificationScore: number;
    finalScore: number;
    totalScore: number;
    rank: number | null;
  }>;
  rooms: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    currentRoundNumber: number;
    totalRounds: number;
  }>;
}

export function TournamentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { activeMembership, user } = useAuth();
  const isAdmin = activeMembership?.role === 'COMPANY_ADMIN';

  const [tournament, setTournament] = useState<TournamentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ tournament: TournamentDetail }>(`/tournaments/${id}`);
      setTournament(res.tournament);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load tournament.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (path: string, method: string, successText: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ tournament: TournamentDetail }>(path, { method });
      setTournament(res.tournament);
      setNotice(successText);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMatchRoom = async () => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ room: { code: string } }>(`/tournaments/${id}/rooms`, {
        method: 'POST',
        body: JSON.stringify({ maxPlayers: 8, roundDurationSeconds: 60 }),
      });
      navigate(`/play/${res.room.code}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create match room.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <Link
          to="/tournaments"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          All Tournaments
        </Link>

        {error && <Alert variant="error">{error}</Alert>}
        {notice && <Alert variant="success">{notice}</Alert>}

        {loading || !tournament ? (
          loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
              Loading tournament…
            </div>
          ) : null
        ) : (
          <>
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tournamentStatusTone(tournament.status)}>
                      {formatTournamentStatus(tournament.status)}
                    </Badge>
                    <Badge tone="slate">Stage: {tournament.currentStage}</Badge>
                    <span className="text-xs font-semibold text-slate-500">
                      {tournament.participantCount}/{tournament.maxParticipants} registered
                    </span>
                  </div>
                  <h1 className="mt-3 font-display text-3xl font-bold text-slate-900">
                    {tournament.name}
                  </h1>
                  {tournament.description && (
                    <p className="mt-2 text-sm text-slate-600">{tournament.description}</p>
                  )}
                  {tournament.winnerName && (
                    <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-800">
                      <Crown className="h-4 w-4 text-amber-600" />
                      Champion: {tournament.winnerName}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {tournament.status === 'REGISTRATION_OPEN' && !tournament.isRegistered && (
                    <Button
                      loading={busy}
                      onClick={() =>
                        runAction(
                          `/tournaments/${tournament.id}/register`,
                          'POST',
                          'You are registered for this tournament!',
                        )
                      }
                    >
                      <UserPlus className="h-4 w-4" />
                      Register
                    </Button>
                  )}
                  {tournament.isRegistered &&
                    tournament.status !== 'COMPLETED' &&
                    tournament.status !== 'CANCELLED' && (
                      <Button
                        variant="outline"
                        loading={busy}
                        onClick={() =>
                          runAction(
                            `/tournaments/${tournament.id}/register`,
                            'DELETE',
                            'Withdrawn from tournament.',
                          )
                        }
                      >
                        <UserMinus className="h-4 w-4" />
                        Withdraw
                      </Button>
                    )}

                  {isAdmin &&
                    (tournament.status === 'REGISTRATION_OPEN' || tournament.status === 'DRAFT') && (
                      <Button
                        variant="secondary"
                        loading={busy}
                        onClick={() =>
                          runAction(
                            `/tournaments/${tournament.id}/start`,
                            'POST',
                            'Tournament started and players grouped!',
                          )
                        }
                      >
                        <Play className="h-4 w-4" />
                        Start Tournament
                      </Button>
                    )}

                  {isAdmin && tournament.status === 'IN_PROGRESS' && (
                    <>
                      <Button loading={busy} onClick={handleCreateMatchRoom}>
                        <Gamepad2 className="h-4 w-4" />
                        Create Match Room
                      </Button>
                      <Button
                        variant="secondary"
                        loading={busy}
                        onClick={() =>
                          runAction(
                            `/tournaments/${tournament.id}/complete`,
                            'POST',
                            'Tournament completed and winner announced!',
                          )
                        }
                      >
                        <Trophy className="h-4 w-4" />
                        Complete Tournament
                      </Button>
                    </>
                  )}

                  {isAdmin &&
                    tournament.status !== 'COMPLETED' &&
                    tournament.status !== 'CANCELLED' && (
                      <Button
                        variant="ghost"
                        loading={busy}
                        onClick={() =>
                          runAction(
                            `/tournaments/${tournament.id}/cancel`,
                            'POST',
                            'Tournament cancelled.',
                          )
                        }
                      >
                        <XCircle className="h-4 w-4 text-rose-600" />
                        Cancel
                      </Button>
                    )}
                </div>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
              {/* Tournament Standings */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-base font-bold text-slate-900">
                    Tournament Leaderboard ({tournament.participants.length})
                  </h2>
                </div>
                {tournament.participants.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500">
                    No players registered yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Rank</th>
                          <th className="px-5 py-3">Player</th>
                          <th className="px-5 py-3">Group</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {tournament.participants.map((p) => (
                          <tr
                            key={p.id}
                            className={p.userId === user?.id ? 'bg-brand-50/40' : ''}
                          >
                            <td className="px-5 py-3 font-display font-bold text-slate-700">
                              {p.status === 'WINNER' ? (
                                <Crown className="h-4 w-4 text-amber-500" />
                              ) : (
                                `#${p.rank ?? '-'}`
                              )}
                            </td>
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2.5">
                                <Avatar name={p.displayName} color={p.avatarColor} size="sm" />
                                <span className="font-semibold text-slate-900">{p.displayName}</span>
                              </div>
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-500">
                              {p.groupNumber ? `Group ${p.groupNumber}` : '—'}
                            </td>
                            <td className="px-5 py-3">
                              <Badge
                                tone={
                                  p.status === 'WINNER'
                                    ? 'amber'
                                    : p.status === 'ACTIVE'
                                      ? 'green'
                                      : 'slate'
                                }
                              >
                                {p.status}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 text-right font-display text-base font-bold text-slate-900">
                              {p.totalScore}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Linked Match Rooms */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-base font-bold text-slate-900">Match Rooms</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Completed tournament room scores sync automatically to standings.
                </p>
                {tournament.rooms.length === 0 ? (
                  <p className="mt-6 text-center text-xs text-slate-400">
                    No match rooms created yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {tournament.rooms.map((room) => (
                      <Link
                        key={room.id}
                        to={`/play/${room.code}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3 text-sm transition hover:border-brand-300 hover:bg-brand-50/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{room.name}</p>
                          <p className="font-mono text-xs text-slate-500">
                            #{room.code} • {room.status}
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

