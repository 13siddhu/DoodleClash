import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Loader2, Plus, Trophy, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Badge, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';

export interface TournamentSummary {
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
  registrationClosesAt: string | null;
}

export function tournamentStatusTone(status: string): 'green' | 'brand' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'REGISTRATION_OPEN':
      return 'green';
    case 'IN_PROGRESS':
      return 'brand';
    case 'COMPLETED':
      return 'amber';
    case 'CANCELLED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function formatTournamentStatus(status: string): string {
  switch (status) {
    case 'REGISTRATION_OPEN':
      return 'Open for Registration';
    case 'IN_PROGRESS':
      return 'Active';
    default:
      return status.charAt(0) + status.slice(1).toLowerCase();
  }
}

export function TournamentsPage() {
  const { activeCompanyId, activeMembership } = useAuth();
  const isAdmin = activeMembership?.role === 'COMPANY_ADMIN';

  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [maxParticipants, setMaxParticipants] = useState(24);
  const [startsAt, setStartsAt] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ tournaments: TournamentSummary[] }>('/tournaments');
      setTournaments(res.tournaments);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load tournaments.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await apiRequest('/tournaments', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description: description.trim() || null,
          maxParticipants,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          openRegistrationImmediately: true,
        }),
      });
      setName('');
      setDescription('');
      setStartsAt('');
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create tournament.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {activeMembership?.companyName ?? 'Company Competitions'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
              Tournaments
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Company-wide Doodle Clash competitions powered by live multiplayer rooms.
            </p>
          </div>
          {isAdmin && (
            <Button onClick={() => setShowCreate((s) => !s)}>
              <Plus className="h-4 w-4" />
              {showCreate ? 'Close Form' : 'New Tournament'}
            </Button>
          )}
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {isAdmin && showCreate && (
          <form
            onSubmit={handleCreate}
            className="space-y-4 rounded-2xl border border-brand-200 bg-white p-6 shadow-xs"
          >
            <h2 className="text-base font-bold text-slate-900">Create Company Tournament</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Tournament name"
                placeholder="Q1 Sketch Championship"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={3}
              />
              <TextField
                label="Max participants"
                type="number"
                min={3}
                max={64}
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="t-desc" className="block text-sm font-semibold text-slate-700">
                Description (optional)
              </label>
              <textarea
                id="t-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Qualification groups advance to the championship showdown!"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              />
            </div>
            <TextField
              label="Start date & time (optional)"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={creating}>
                Create & Open Registration
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            Loading tournaments…
          </div>
        ) : tournaments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Trophy className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-base font-bold text-slate-900">No tournaments yet</h2>
            <p className="mt-1 text-sm text-slate-500">
              {isAdmin
                ? 'Launch your first internal Doodle Clash tournament using the button above.'
                : 'Your company admin has not launched a tournament yet.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {tournaments.map((t) => (
              <Link
                key={t.id}
                to={`/tournaments/${t.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-brand-300 hover:shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tournamentStatusTone(t.status)}>
                      {formatTournamentStatus(t.status)}
                    </Badge>
                    {t.isRegistered && <Badge tone="brand">Registered</Badge>}
                  </div>
                  <h2 className="mt-3 font-display text-xl font-bold text-slate-900 group-hover:text-brand-700">
                    {t.name}
                  </h2>
                  {t.description && (
                    <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">{t.description}</p>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-brand-600" />
                      {t.participantCount}/{t.maxParticipants}
                    </span>
                    {t.startsAt && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(t.startsAt).toLocaleDateString()}
                      </span>
                    )}
                    {t.winnerName && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Trophy className="h-3.5 w-3.5" />
                        {t.winnerName}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 font-semibold text-brand-600">
                    View <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

