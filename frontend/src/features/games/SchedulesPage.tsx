import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Loader2, Plus, UserMinus, UserPlus, Users, XCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Badge, Button, COMMON_TIMEZONES, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';

interface ScheduledGame {
  id: string;
  title: string;
  description: string | null;
  scheduleType: string;
  timezone: string;
  startsAt: string;
  minPlayers: number;
  maxPlayers: number;
  registeredCount: number;
  isRegistered: boolean;
  roomCode: string | null;
  status: 'UPCOMING' | 'OPEN' | 'EXPIRED' | 'CANCELLED';
}

function formatDate(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function SchedulesPage() {
  const { activeCompanyId, activeMembership } = useAuth();
  const isAdmin = activeMembership?.role === 'COMPANY_ADMIN';

  const [schedules, setSchedules] = useState<ScheduledGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ schedules: ScheduledGame[] }>('/schedules');
      setSchedules(res.schedules);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load scheduled games.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/schedules', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description: description.trim() || null,
          startsAt: new Date(startsAt).toISOString(),
          timezone,
          minPlayers: 3,
          maxPlayers,
          scheduleType: 'ONE_TIME',
        }),
      });
      setTitle('');
      setDescription('');
      setStartsAt('');
      setShowForm(false);
      setNotice('Scheduled game created.');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to schedule game.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (id: string, path: string, method: string, successText: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(path, { method });
      setNotice(successText);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {activeMembership?.companyName ?? 'Team Events'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
              Scheduled Games
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Reserve your spot in upcoming company Doodle Clash sessions (displayed in local/Asia-Kolkata time).
            </p>
          </div>
          {isAdmin && (
            <Button onClick={() => setShowForm((s) => !s)}>
              <Plus className="h-4 w-4" />
              {showForm ? 'Close Form' : 'Schedule Game'}
            </Button>
          )}
        </div>

        {error && <Alert variant="error">{error}</Alert>}
        {notice && <Alert variant="success">{notice}</Alert>}

        {isAdmin && showForm && (
          <form
            onSubmit={handleCreate}
            className="space-y-4 rounded-2xl border border-brand-200 bg-white p-6 shadow-xs"
          >
            <h2 className="text-base font-bold text-slate-900">Schedule a Company Game</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Game title"
                placeholder="Friday Team Wind-Down"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                minLength={2}
              />
              <TextField
                label="Date & time"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="s-tz" className="block text-sm font-semibold text-slate-700">
                  Timezone
                </label>
                <select
                  id="s-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="s-max" className="block text-sm font-semibold text-slate-700">
                  Participant limit
                </label>
                <select
                  id="s-max"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  {[3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} players
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <TextField
              label="Description (optional)"
              placeholder="Quick 15-minute sketching session with the engineering squad!"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Create Schedule
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            Loading scheduled games…
          </div>
        ) : schedules.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Calendar className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-base font-bold text-slate-900">No scheduled games yet</h2>
            <p className="mt-1 text-sm text-slate-500">
              {isAdmin
                ? 'Schedule a session above so teammates can register ahead of time.'
                : 'Check back soon or start an instant game in the Play Arena.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {schedules.map((sg) => {
              const isBusy = busyId === sg.id;
              const isJoinable = sg.status === 'OPEN' || sg.status === 'UPCOMING';
              return (
                <div
                  key={sg.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          sg.status === 'OPEN'
                            ? 'green'
                            : sg.status === 'UPCOMING'
                              ? 'brand'
                              : sg.status === 'CANCELLED'
                                ? 'rose'
                                : 'slate'
                        }
                      >
                        {sg.status}
                      </Badge>
                      {sg.isRegistered && <Badge tone="green">Registered</Badge>}
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">{sg.title}</h2>
                    {sg.description && <p className="text-sm text-slate-600">{sg.description}</p>}
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDate(sg.startsAt, sg.timezone)} ({sg.timezone})
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-brand-600" />
                        {sg.registeredCount}/{sg.maxPlayers}
                      </span>
                      {sg.roomCode && (
                        <span className="font-mono font-semibold text-slate-700">
                          #{sg.roomCode}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isJoinable && !sg.isRegistered && (
                      <Button
                        size="sm"
                        loading={isBusy}
                        onClick={() =>
                          handleAction(
                            sg.id,
                            `/schedules/${sg.id}/register`,
                            'POST',
                            `Registered for "${sg.title}".`,
                          )
                        }
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Register
                      </Button>
                    )}
                    {isJoinable && sg.isRegistered && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={isBusy}
                        onClick={() =>
                          handleAction(
                            sg.id,
                            `/schedules/${sg.id}/register`,
                            'DELETE',
                            'Registration withdrawn.',
                          )
                        }
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Withdraw
                      </Button>
                    )}
                    {sg.roomCode && (sg.status === 'OPEN' || (sg.isRegistered && isJoinable)) && (
                      <Link
                        to={`/play/${sg.roomCode}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Join Room <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    {isAdmin && isJoinable && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={isBusy}
                        onClick={() =>
                          handleAction(
                            sg.id,
                            `/schedules/${sg.id}/cancel`,
                            'POST',
                            'Scheduled game cancelled.',
                          )
                        }
                      >
                        <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

