import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Gamepad2,
  History,
  Loader2,
  MailPlus,
  Trophy,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Avatar, Badge } from '@/components/UI';
import { apiRequest, ApiClientError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';

interface AdminDashboardData {
  stats: {
    totalEmployees: number;
    activeEmployees: number;
    pendingEmployees: number;
    pendingInvitations: number;
    totalGamesPlayed: number;
    gamesCompleted: number;
    upcomingScheduledGamesCount: number;
    activeTournaments: number;
  };
  upcomingScheduledGames: Array<{
    id: string;
    title: string;
    startsAt: string;
    timezone: string;
    registeredCount: number;
    maxPlayers: number;
    roomCode: string | null;
    status: string;
  }>;
  recentGames: Array<{
    roomId: string;
    name: string;
    mode: string;
    playerCount: number;
    winnerName: string | null;
    winnerScore: number;
    endedAt: string | null;
  }>;
  leaderboardPreview: Array<{
    rank: number;
    userId: string;
    displayName: string;
    avatarColor: string;
    totalPoints: number;
    gamesWon: number;
  }>;
}

interface EmployeeDashboardData {
  personalStats: {
    rank: number | null;
    totalPoints: number;
    gamesPlayed: number;
    gamesWon: number;
    correctGuesses: number;
    averagePointsPerGame: number;
  };
  upcomingScheduledGames: Array<{
    id: string;
    title: string;
    startsAt: string;
    timezone: string;
    registeredCount: number;
    maxPlayers: number;
    isRegistered: boolean;
    roomCode: string | null;
    status: string;
  }>;
  recentGames: Array<{
    roomId: string;
    name: string;
    mode: string;
    myScore: number | null;
    myRank: number | null;
    endedAt: string | null;
  }>;
  activeTournaments: Array<{
    id: string;
    name: string;
    status: string;
    participantCount: number;
    maxParticipants: number;
    isRegistered: boolean;
  }>;
}

function formatDateTime(iso: string, timezone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function DashboardPage() {
  const { user, activeCompanyId, activeMembership } = useAuth();
  const isAdmin = activeMembership?.role === 'COMPANY_ADMIN';

  const [adminData, setAdminData] = useState<AdminDashboardData | null>(null);
  const [empData, setEmpData] = useState<EmployeeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);

    const endpoint = isAdmin ? '/dashboard/admin' : '/dashboard/me';
    apiRequest<AdminDashboardData | EmployeeDashboardData>(endpoint)
      .then((res) => {
        if (!active) return;
        if (isAdmin) {
          setAdminData(res as AdminDashboardData);
        } else {
          setEmpData(res as EmployeeDashboardData);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : 'Unable to load dashboard.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeCompanyId, isAdmin]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {activeMembership?.companyName ?? 'Your Workspace'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
              Welcome, {user?.displayName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {isAdmin
                ? 'Real-time overview of your employees, games, schedules, and tournaments.'
                : 'Jump into live games, track your rank, and join upcoming team events.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isAdmin ? 'brand' : 'green'}>
              {isAdmin ? 'Company Admin' : 'Employee'}
            </Badge>
            <Link
              to="/play"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-700"
            >
              <Gamepad2 className="h-4 w-4" />
              Play Arena
            </Link>
          </div>
        </div>

        {!activeCompanyId && (
          <Alert variant="warning" title="No active company workspace">
            Accept a company invitation or register a company workspace to continue.
          </Alert>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        {loading ? (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            Loading live workspace data…
          </div>
        ) : isAdmin && adminData ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Employees
                  </span>
                  <Users className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {adminData.stats.activeEmployees}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {adminData.stats.totalEmployees} total • {adminData.stats.pendingInvitations} pending invite
                  {adminData.stats.pendingInvitations === 1 ? '' : 's'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Games Completed
                  </span>
                  <Gamepad2 className="h-4 w-4 text-brand-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {adminData.stats.gamesCompleted}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {adminData.stats.totalGamesPlayed} rooms created
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Upcoming Scheduled
                  </span>
                  <Calendar className="h-4 w-4 text-amber-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {adminData.stats.upcomingScheduledGamesCount}
                </p>
                <p className="mt-1 text-xs text-slate-500">Scheduled company sessions</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Active Tournaments
                  </span>
                  <Award className="h-4 w-4 text-purple-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {adminData.stats.activeTournaments}
                </p>
                <p className="mt-1 text-xs text-slate-500">Open or in progress</p>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              {/* Leaderboard Preview */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Company Leaderboard</h2>
                  <Link
                    to="/leaderboard"
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    Full standings →
                  </Link>
                </div>
                {adminData.leaderboardPreview.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-slate-500">
                    Complete a game to populate your company rankings.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {adminData.leaderboardPreview.map((row) => (
                      <li
                        key={row.userId}
                        className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5"
                      >
                        <span className="w-6 text-xs font-bold text-slate-500">#{row.rank}</span>
                        <Avatar name={row.displayName} color={row.avatarColor} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
                          {row.displayName}
                        </span>
                        <span className="font-display text-sm font-bold text-brand-700">
                          {row.totalPoints} pts
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Upcoming Scheduled Games */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Upcoming Scheduled Games</h2>
                  <Link
                    to="/schedules"
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    Manage →
                  </Link>
                </div>
                {adminData.upcomingScheduledGames.length === 0 ? (
                  <div className="mt-6 space-y-2 text-center">
                    <p className="text-sm text-slate-500">No upcoming games scheduled yet.</p>
                    <Link
                      to="/schedules"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
                    >
                      Schedule your first game <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {adminData.upcomingScheduledGames.map((sg) => (
                      <li
                        key={sg.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{sg.title}</p>
                          <p className="text-xs text-slate-500">
                            {formatDateTime(sg.startsAt, sg.timezone)}
                          </p>
                        </div>
                        <Badge tone={sg.status === 'OPEN' ? 'green' : 'brand'}>
                          {sg.registeredCount}/{sg.maxPlayers}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Recent Game Activity</h2>
                  <Link
                    to="/history"
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    History →
                  </Link>
                </div>
                {adminData.recentGames.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-slate-500">No completed games yet.</p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {adminData.recentGames.map((g) => (
                      <li
                        key={g.roomId}
                        className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{g.name}</p>
                          <p className="text-xs text-slate-500">
                            {g.playerCount} players • Winner: {g.winnerName ?? '—'}
                          </p>
                        </div>
                        <Badge tone="slate">{g.mode}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-base font-bold text-slate-900">Quick Admin Actions</h2>
                <div className="mt-4 grid gap-2.5">
                  <Link
                    to="/invitations"
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <MailPlus className="h-4 w-4 text-brand-600" /> Invite employees
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </Link>
                  <Link
                    to="/schedules"
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <Calendar className="h-4 w-4 text-amber-600" /> Schedule a team game
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </Link>
                  <Link
                    to="/tournaments"
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <Award className="h-4 w-4 text-purple-600" /> Launch a tournament
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </div>
              </div>
            </div>
          </>
        ) : empData ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    My Points
                  </span>
                  <Trophy className="h-4 w-4 text-amber-500" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {empData.personalStats.totalPoints}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Avg {empData.personalStats.averagePointsPerGame} / game
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Company Rank
                  </span>
                  <Award className="h-4 w-4 text-brand-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {empData.personalStats.rank ? `#${empData.personalStats.rank}` : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500">All-time standings</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Games Played
                  </span>
                  <History className="h-4 w-4 text-slate-500" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {empData.personalStats.gamesPlayed}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {empData.personalStats.gamesWon} win{empData.personalStats.gamesWon === 1 ? '' : 's'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Correct Guesses
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {empData.personalStats.correctGuesses}
                </p>
                <p className="mt-1 text-xs text-slate-500">Lifetime accuracy score</p>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Upcoming Games</h2>
                  <Link
                    to="/schedules"
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    View all →
                  </Link>
                </div>
                {empData.upcomingScheduledGames.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-slate-500">
                    No scheduled games right now. Start an instant game in the Play Arena!
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {empData.upcomingScheduledGames.map((sg) => (
                      <li
                        key={sg.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{sg.title}</p>
                          <p className="text-xs text-slate-500">
                            {formatDateTime(sg.startsAt, sg.timezone)}
                          </p>
                        </div>
                        <Badge tone={sg.isRegistered ? 'green' : 'slate'}>
                          {sg.isRegistered ? 'Registered' : `${sg.registeredCount}/${sg.maxPlayers}`}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Active Tournaments</h2>
                  <Link
                    to="/tournaments"
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    View all →
                  </Link>
                </div>
                {empData.activeTournaments.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-slate-500">
                    No active tournaments right now.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {empData.activeTournaments.map((t) => (
                      <li key={t.id}>
                        <Link
                          to={`/tournaments/${t.id}`}
                          className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-3 text-sm hover:border-brand-200 hover:bg-brand-50/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{t.name}</p>
                            <p className="text-xs text-slate-500">
                              {t.participantCount}/{t.maxParticipants} players
                            </p>
                          </div>
                          <Badge tone={t.isRegistered ? 'brand' : 'green'}>
                            {t.isRegistered ? 'Joined' : 'Open'}
                          </Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
